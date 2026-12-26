import type {
  CardDefinition,
  DslEffect,
  FiveSignetsKeyword,
  ValidationIssue,
  ValidationSeverity,
} from '../types/cardDsl';
import { isCommonRarity } from '../engine/normalize';

export interface CatalogValidationReport {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  cardCatalogHash: string;
}

const FIVE_SIGNETS_KEYWORDS = new Set<FiveSignetsKeyword>([
  'WARD',
  'EVASIVE',
  'RUSH',
  'SENTINEL',
  'CIPHER_SHIFT',
  'RESONANCE',
  'CLUE_LOCK',
]);

const CARD_CODE_REGEX = /^[A-Z]{1,3}[0-9]{2,3}$/;

function normalizeKeyword(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

function effectSatisfiesKeyword(effect: DslEffect, keyword: string): boolean {
  const matchesModifier = effect.modifiers.some((mod) => {
    if (mod.kind !== 'KEYWORD_GUARD' && mod.kind !== 'STAT') return false;
    const payloadKw = mod.payload.keyword;
    return typeof payloadKw === 'string' && normalizeKeyword(payloadKw) === keyword;
  });

  const matchesAction = effect.actions.some((act) => {
    if (!act.keyword) return false;
    return normalizeKeyword(act.keyword) === keyword;
  });

  return matchesModifier || matchesAction;
}

function hasAnyExecutablePayload(card: CardDefinition): boolean {
  return card.effects.some(
    (eff) => eff.actions.length > 0 || eff.modifiers.length > 0
  );
}

function makeIssue(
  card: CardDefinition,
  rule: ValidationIssue['rule'],
  severity: ValidationSeverity,
  message: string,
  fixable = false
): ValidationIssue {
  return {
    cardId: card.id,
    cardCode: card.cardCode || card.id,
    cardName: card.name || card.cardCode || card.id,
    rule,
    severity,
    message,
    fixable,
  };
}

/**
 * Validates a single card against Five Signets / Rosewater NWO rules.
 * Pure function: does not mutate input or perform I/O.
 */
export function validateCard(card: CardDefinition): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!card.engineVersion || card.engineVersion.trim() === '') {
    issues.push(
      makeIssue(
        card,
        'REQUIRED_FIELD',
        'ERROR',
        'Card is missing engineVersion for deterministic replay pinning.'
      )
    );
  }

  if (!CARD_CODE_REGEX.test(card.cardCode)) {
    issues.push(
      makeIssue(
        card,
        'REQUIRED_FIELD',
        'WARN',
        `Card code "${card.cardCode}" does not match [PREFIX][NN] (e.g., CS01, UL04).`
      )
    );
  }

  if (!Number.isFinite(card.cost) || card.cost < 0) {
    issues.push(
      makeIssue(
        card,
        'REQUIRED_FIELD',
        'ERROR',
        `Invalid cost (${card.cost}); must be a non-negative finite number.`
      )
    );
  }

  if (card.formats.length === 0) {
    issues.push(
      makeIssue(
        card,
        'REQUIRED_FIELD',
        'WARN',
        'Card declares no format tags (e.g., STARTER, ARENA_STANDARD).'
      )
    );
  }

  if (
    card.cardType === 'UNIT' &&
    card.statusCode === 'ACTIVE' &&
    (card.power === undefined || card.toughness === undefined)
  ) {
    issues.push(
      makeIssue(
        card,
        'REQUIRED_FIELD',
        'ERROR',
        'Active UNIT card must define both power and toughness.'
      )
    );
  }

  const normalizedKeywords = card.keywords.map(normalizeKeyword).filter(Boolean);
  if (normalizedKeywords.length > 0 && !hasAnyExecutablePayload(card)) {
    issues.push(
      makeIssue(
        card,
        'EMPTY_EFFECTS',
        'ERROR',
        `Keywords [${normalizedKeywords.join(', ')}] present, but effects contain no executable actions or modifiers.`,
        true
      )
    );
  } else {
    for (const kw of normalizedKeywords) {
      const covered = card.effects.some((eff) => effectSatisfiesKeyword(eff, kw));
      if (!covered) {
        const isCatalog = FIVE_SIGNETS_KEYWORDS.has(kw as FiveSignetsKeyword);
        issues.push(
          makeIssue(
            card,
            'KEYWORD_PARITY',
            isCatalog ? 'ERROR' : 'WARN',
            `Keyword "${kw}" has no matching modifier or action binding in effects[].`,
            true
          )
        );
      }
    }
  }

  const isCommon = isCommonRarity(card.rarity);
  if (isCommon && card.statusCode === 'ACTIVE') {
    const { comprehension, board, strategic } = card.nwoComplexity;
    if (comprehension > 1 || board > 1 || strategic > 2) {
      issues.push(
        makeIssue(
          card,
          'NWO_CAP',
          'ERROR',
          `Common exceeds NWO caps (got comp=${comprehension}, board=${board}, strat=${strategic}; max 1/1/2).`
        )
      );
    }
  }

  return issues;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) {
        sorted[key] = canonicalize(record[key]);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Produces canonical JSON excluding volatile cardCatalogHash so diffs reflect
 * rules/metadata changes rather than self-referential hash churn.
 */
export function serializeCanonicalCatalog(cards: readonly CardDefinition[]): string {
  const sorted = [...cards]
    .sort((a, b) => a.cardCode.localeCompare(b.cardCode) || a.id.localeCompare(b.id))
    .map((card) => {
      const { cardCatalogHash: _ignored, ...rest } = card;
      return canonicalize(rest);
    });
  return JSON.stringify(sorted);
}

async function sha256Hex(canonicalJson: string): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson);

  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  const nodeCrypto = await import('node:crypto');
  return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
}

export async function computeCardCatalogHash(
  cards: readonly CardDefinition[]
): Promise<string> {
  const canonical = serializeCanonicalCatalog(cards);
  const hex = await sha256Hex(canonical);
  return `sha256:${hex}`;
}

export async function validateCatalog(
  cards: readonly CardDefinition[]
): Promise<CatalogValidationReport> {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  for (const card of cards) {
    for (const issue of validateCard(card)) {
      if (issue.severity === 'ERROR') errors.push(issue);
      else warnings.push(issue);
    }
  }

  const cardCatalogHash = await computeCardCatalogHash(cards);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    cardCatalogHash,
  };
}
