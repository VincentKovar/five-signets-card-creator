import { CardDefinition, DslEffect, PresetConfig, ValidationIssue } from '../types/cardDsl';
import { normalizeKeywordToken, normalizeRarityCode } from './normalize';

const FORBIDDEN_CODE_PATTERNS = /\b(eval|Function|new\s+Function|setTimeout|setInterval|__proto__|constructor\s*\(|import\s*\(|require\s*\(|window\.|document\.|process\.)\b/;

/**
 * Pure declarative RulesEngine legality check (safe for browser, Web Worker, or server).
 * Evaluates catalog keyword guards without executing any dynamic code strings.
 */
export function evaluateKeywordParityForCard(
  card: CardDefinition,
  preset: PresetConfig
): { ok: boolean; missingKeywords: string[]; unguardedKeywords: string[] } {
  const missingKeywords: string[] = [];
  const unguardedKeywords: string[] = [];

  for (const kw of card.keywords) {
    const kwToken = normalizeKeywordToken(kw);
    const catalogEntry = preset.keywords.find(
      (k) => normalizeKeywordToken(k.name) === kwToken
    );
    if (!catalogEntry) {
      // Custom keyword still requires a matching KEYWORD_GUARD modifier + action
      const hasCustomGuard = card.effects.some(
        (eff) =>
          eff.modifiers.some(
            (m) =>
              m.kind === 'KEYWORD_GUARD' &&
              normalizeKeywordToken(String(m.payload.keyword ?? '')) === kwToken
          ) &&
          eff.actions.some((a) => normalizeKeywordToken(String(a.keyword ?? '')) === kwToken)
      );
      if (!hasCustomGuard) {
        unguardedKeywords.push(kw);
      }
      continue;
    }

    const catalogToken = normalizeKeywordToken(catalogEntry.name);
    const hasGuard = card.effects.some(
      (eff) =>
        eff.modifiers.some(
          (m) =>
            m.kind === 'KEYWORD_GUARD' &&
            normalizeKeywordToken(String(m.payload.keyword ?? '')) === catalogToken &&
            Boolean(m.payload.guard || m.payload.active || m.payload.taxAmount !== undefined)
        ) &&
        eff.actions.some(
          (a) =>
            normalizeKeywordToken(String(a.keyword ?? '')) === catalogToken ||
            a.type.length > 0
        )
    );

    if (!hasGuard) {
      missingKeywords.push(catalogEntry.name);
    }
  }

  return {
    ok: missingKeywords.length === 0 && unguardedKeywords.length === 0,
    missingKeywords,
    unguardedKeywords,
  };
}

/**
 * Validates a single card against Nuts & Bolts NWO caps, DSL integrity,
 * keyword parity, and declarative execution safety.
 */
export function validateCard(
  card: CardDefinition,
  preset: PresetConfig,
  codeCounts?: Map<string, number>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!card.name.trim() || !card.cardCode.trim() || !card.houseOrColor || !card.rarity) {
    issues.push({
      cardId: card.id,
      cardCode: card.cardCode || 'UNSET',
      cardName: card.name || 'Untitled',
      rule: 'REQUIRED_FIELD',
      severity: 'ERROR',
      message: 'Missing required DSL identity field (name, cardCode, houseOrColor, or rarity).',
    });
  }

  if (card.statusCode === 'ACTIVE' && codeCounts && (codeCounts.get(card.cardCode) ?? 0) > 1) {
    issues.push({
      cardId: card.id,
      cardCode: card.cardCode,
      cardName: card.name,
      rule: 'DUPLICATE_CODE',
      severity: 'ERROR',
      message: `Duplicate active cardCode "${card.cardCode}". Each slot requires a unique [Rarity][Faction][Slot] code.`,
    });
  }

  // Empty effects array check for keyworded cards
  if (card.keywords.length > 0 && card.effects.length === 0) {
    issues.push({
      cardId: card.id,
      cardCode: card.cardCode,
      cardName: card.name,
      rule: 'EMPTY_EFFECTS',
      severity: 'ERROR',
      message: `Card lists keyword(s) [${card.keywords.join(', ')}] but effects[] is empty.`,
      fixable: true,
    });
  } else {
    const parity = evaluateKeywordParityForCard(card, preset);
    if (!parity.ok) {
      const missing = [...parity.missingKeywords, ...parity.unguardedKeywords];
      issues.push({
        cardId: card.id,
        cardCode: card.cardCode,
        cardName: card.name,
        rule: 'KEYWORD_PARITY',
        severity: 'ERROR',
        message: `Keyword parity failed for [${missing.join(', ')}]: missing executable KEYWORD_GUARD modifier + action.`,
        fixable: true,
      });
    }
  }

  // Declarative safety scan (zero eval / raw code strings)
  const serializedEffects = JSON.stringify(card.effects);
  if (FORBIDDEN_CODE_PATTERNS.test(serializedEffects)) {
    issues.push({
      cardId: card.id,
      cardCode: card.cardCode,
      cardName: card.name,
      rule: 'DECLARATIVE_SAFETY',
      severity: 'ERROR',
      message: 'Effects payload contains prohibited executable code tokens. Keep DSL strictly declarative.',
    });
  }

  // Validate required fields on each effect
  for (let i = 0; i < card.effects.length; i++) {
    const eff = card.effects[i];
    if (!eff.trigger || !eff.duration?.kind || !Array.isArray(eff.conditions) || !Array.isArray(eff.modifiers) || !Array.isArray(eff.actions)) {
      issues.push({
        cardId: card.id,
        cardCode: card.cardCode,
        cardName: card.name,
        rule: 'REQUIRED_FIELD',
        severity: 'ERROR',
        message: `Effect #${i + 1} is missing trigger, duration.kind, conditions, modifiers, or actions arrays.`,
      });
    }
  }

  // NWO Complexity Caps
  const normalizedRarity = normalizeRarityCode(card.rarity);
  const rarityDef = preset.rarities.find(
    (r) => normalizeRarityCode(r.code) === normalizedRarity || normalizeRarityCode(r.id) === normalizedRarity
  );
  if (rarityDef) {
    const total = card.nwoComplexity.comprehension + card.nwoComplexity.board + card.nwoComplexity.strategic;
    const peak = Math.max(card.nwoComplexity.comprehension, card.nwoComplexity.board, card.nwoComplexity.strategic);
    if (card.statusCode === 'ACTIVE' && (total > rarityDef.maxNwoTotal || peak > rarityDef.maxNwoSingle)) {
      issues.push({
        cardId: card.id,
        cardCode: card.cardCode,
        cardName: card.name,
        rule: 'NWO_CAP',
        severity: rarityDef.code === 'C' ? 'ERROR' : 'WARN',
        message: `${rarityDef.label} NWO complexity ${total} (peak ${peak}) exceeds cap ${rarityDef.maxNwoTotal} (peak ${rarityDef.maxNwoSingle}).`,
      });
    }
    if (card.statusCode === 'ACTIVE' && card.keywords.length > rarityDef.maxKeywords) {
      issues.push({
        cardId: card.id,
        cardCode: card.cardCode,
        cardName: card.name,
        rule: 'NWO_CAP',
        severity: rarityDef.code === 'C' ? 'ERROR' : 'WARN',
        message: `${rarityDef.label} carries ${card.keywords.length} keywords (max ${rarityDef.maxKeywords}).`,
      });
    }
    if (
      card.statusCode === 'ACTIVE' &&
      rarityDef.requiresTopTierHook &&
      (!card.topTierHooks || card.topTierHooks.length === 0)
    ) {
      issues.push({
        cardId: card.id,
        cardCode: card.cardCode,
        cardName: card.name,
        rule: 'TOP_TIER_HOOK',
        severity: 'WARN',
        message: `${rarityDef.label} lacks a Top-Tier Hook (Big, Efficient, Flavorful, or Unique).`,
      });
    }
  }

  return issues;
}

export function validateCatalog(cards: CardDefinition[], preset: PresetConfig): {
  issues: ValidationIssue[];
  errorCount: number;
  warnCount: number;
  byCardId: Map<string, ValidationIssue[]>;
  canExport: boolean;
} {
  const codeCounts = new Map<string, number>();
  for (const c of cards) {
    if (c.statusCode === 'ACTIVE') {
      codeCounts.set(c.cardCode, (codeCounts.get(c.cardCode) ?? 0) + 1);
    }
  }

  const issues: ValidationIssue[] = [];
  const byCardId = new Map<string, ValidationIssue[]>();

  for (const card of cards) {
    const cardIssues = validateCard(card, preset, codeCounts);
    if (cardIssues.length > 0) {
      byCardId.set(card.id, cardIssues);
      issues.push(...cardIssues);
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'ERROR').length;
  const warnCount = issues.filter((i) => i.severity === 'WARN').length;

  return {
    issues,
    errorCount,
    warnCount,
    byCardId,
    canExport: errorCount === 0,
  };
}

/**
 * Deterministically compiles missing KEYWORD_GUARD effects for any listed keyword
 * so designers can repair parity in one click.
 */
export function autoCompileKeywordEffects(card: CardDefinition, preset: PresetConfig): CardDefinition {
  const existingEffects: DslEffect[] = [...card.effects];
  const parity = evaluateKeywordParityForCard(card, preset);

  for (const missingKw of [...parity.missingKeywords, ...parity.unguardedKeywords]) {
    const missingToken = normalizeKeywordToken(missingKw);
    const entry = preset.keywords.find((k) => normalizeKeywordToken(k.name) === missingToken);
    if (entry) {
      existingEffects.push(structuredClone(entry.defaultEffect));
    } else {
      existingEffects.push({
        trigger: 'STATIC',
        conditions: [{ field: 'self.inPlay', op: 'eq', value: true }],
        duration: { kind: 'PERSISTENT' },
        modifiers: [{ kind: 'KEYWORD_GUARD', payload: { keyword: missingKw, guard: 'CUSTOM_HOOK' } }],
        actions: [{ type: 'RESOLVE_CUSTOM_KEYWORD', targetScope: 'SELF', keyword: missingKw }],
      });
    }
  }

  return { ...card, effects: existingEffects };
}

/**
 * Pure TypeScript declarative RulesEngine executor stub used by the simulator
 * and exported as the platform bridge contract.
 */
export function executeDeclarativeEffects(
  card: CardDefinition,
  trigger: DslEffect['trigger'],
  context: { turn: number; clues: number; deckSize: number; maxLoopSteps?: number }
): { appliedActions: string[]; statBonus: number; clueDelta: number; taxApplied: number } {
  let statBonus = 0;
  let clueDelta = 0;
  let taxApplied = 0;
  const appliedActions: string[] = [];
  const cap = context.maxLoopSteps ?? 12;
  let steps = 0;

  for (const eff of card.effects) {
    if (steps >= cap) break;
    if (eff.trigger !== trigger) continue;

    // Evaluate declarative conditions
    const pass = eff.conditions.every((cond) => {
      const actual =
        cond.field === 'controller.deckSize'
          ? context.deckSize
          : cond.field === 'turn'
            ? context.turn
            : cond.field === 'controller.clues'
              ? context.clues
              : cond.value; // abstract state match in headless sim
      if (cond.op === 'eq') return actual === cond.value;
      if (cond.op === 'neq') return actual !== cond.value || typeof actual === 'string';
      if (cond.op === 'gte') return Number(actual) >= Number(cond.value);
      if (cond.op === 'lte') return Number(actual) <= Number(cond.value);
      if (cond.op === 'in' && Array.isArray(cond.value)) return cond.value.includes(String(actual));
      return true;
    });

    if (!pass) continue;

    for (const mod of eff.modifiers) {
      if (mod.kind === 'STAT' && typeof mod.payload.delta === 'number') {
        statBonus += mod.payload.delta;
      }
      if (mod.kind === 'COST_SHIFT' && typeof mod.payload.delta === 'number') {
        taxApplied += mod.payload.delta;
      }
    }

    for (const act of eff.actions) {
      steps++;
      appliedActions.push(`${act.type}(${act.targetScope}${act.amount ? `:${act.amount}` : ''})`);
      if (act.type === 'GAIN_CLUES' || act.type === 'DRAW_CLUE') {
        clueDelta += act.amount ?? 1;
      }
    }
  }

  return { appliedActions, statBonus, clueDelta, taxApplied };
}
