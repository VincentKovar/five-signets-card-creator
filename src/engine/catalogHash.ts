import { CardDefinition } from '../types/cardDsl';

/**
 * Produces a canonical JSON string with deterministically sorted object keys
 * so SHA-256 hashes remain stable across engines, browsers, and workers.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`;
}

export function canonicalizeCardForHash(card: CardDefinition): Record<string, unknown> {
  return {
    cardCode: card.cardCode,
    cardType: card.cardType,
    clueValue: card.clueValue ?? 0,
    cost: card.cost,
    effects: card.effects,
    engineVersion: card.engineVersion,
    formats: [...card.formats].sort(),
    houseOrColor: card.houseOrColor,
    keywords: [...card.keywords].sort(),
    name: card.name,
    nwoComplexity: card.nwoComplexity,
    power: card.power ?? null,
    preset: card.preset,
    rarity: card.rarity,
    statusCode: card.statusCode,
    topTierHooks: card.topTierHooks ? [...card.topTierHooks].sort() : [],
    toughness: card.toughness ?? null,
  };
}

export function canonicalCatalogPayload(cards: CardDefinition[]): string {
  const sorted = [...cards]
    .filter((c) => c.statusCode === 'ACTIVE')
    .sort((a, b) => a.cardCode.localeCompare(b.cardCode) || a.name.localeCompare(b.name))
    .map(canonicalizeCardForHash);
  return stableStringify(sorted);
}

/**
 * Computes a real SHA-256 hex digest using the Web Crypto API.
 */
export async function computeCardCatalogHash(cards: CardDefinition[]): Promise<string> {
  const payload = canonicalCatalogPayload(cards);
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface CardDiffEntry {
  cardCode: string;
  cardName: string;
  kind: 'ADDED' | 'REMOVED' | 'MODIFIED';
  changedFields: string[];
  before?: CardDefinition;
  after?: CardDefinition;
}

export function computeCatalogDiff(
  priorCards: CardDefinition[],
  currentCards: CardDefinition[]
): CardDiffEntry[] {
  const priorActive = priorCards.filter((c) => c.statusCode === 'ACTIVE');
  const currentActive = currentCards.filter((c) => c.statusCode === 'ACTIVE');

  const priorMap = new Map<string, CardDefinition>();
  for (const c of priorActive) priorMap.set(c.cardCode, c);

  const currMap = new Map<string, CardDefinition>();
  for (const c of currentActive) currMap.set(c.cardCode, c);

  const diffs: CardDiffEntry[] = [];

  for (const [code, curr] of currMap.entries()) {
    const prev = priorMap.get(code);
    if (!prev) {
      diffs.push({ cardCode: code, cardName: curr.name, kind: 'ADDED', changedFields: ['new'], after: curr });
      continue;
    }
    const prevCanon = canonicalizeCardForHash(prev);
    const currCanon = canonicalizeCardForHash(curr);
    const changedFields: string[] = [];
    const keys = new Set([...Object.keys(prevCanon), ...Object.keys(currCanon)]);
    for (const k of keys) {
      if (stableStringify(prevCanon[k]) !== stableStringify(currCanon[k])) {
        changedFields.push(k);
      }
    }
    if (changedFields.length > 0) {
      diffs.push({ cardCode: code, cardName: curr.name, kind: 'MODIFIED', changedFields, before: prev, after: curr });
    }
  }

  for (const [code, prev] of priorMap.entries()) {
    if (!currMap.has(code)) {
      diffs.push({ cardCode: code, cardName: prev.name, kind: 'REMOVED', changedFields: ['removed'], before: prev });
    }
  }

  return diffs.sort((a, b) => a.cardCode.localeCompare(b.cardCode));
}
