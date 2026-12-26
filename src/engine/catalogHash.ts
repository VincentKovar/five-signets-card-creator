import { CardDefinition } from '../types/cardDsl';
import {
  computeCardCatalogHash as computeCanonicalCardCatalogHash,
  serializeCanonicalCatalog,
} from '../validators/cardValidator';

/**
 * Produces a canonical JSON string with deterministically sorted object keys
 * matching src/validators/cardValidator.ts so diffs match hash changes exactly.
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
  const { cardCatalogHash: _ignored, ...rest } = card;
  return rest as Record<string, unknown>;
}

export function canonicalCatalogPayload(cards: CardDefinition[]): string {
  const active = cards.filter((c) => c.statusCode === 'ACTIVE');
  return serializeCanonicalCatalog(active);
}

/**
 * Single canonical SHA-256 catalog digest ('sha256:<64-hex>') over ACTIVE cards,
 * delegating directly to src/validators/cardValidator.ts so Studio manifests,
 * Five Signets runtime boot verification, and edgeCases.test.ts always agree.
 */
export async function computeCardCatalogHash(cards: CardDefinition[]): Promise<string> {
  const active = cards.filter((c) => c.statusCode === 'ACTIVE');
  return computeCanonicalCardCatalogHash(active);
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
