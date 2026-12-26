/**
 * Pure normalization helpers shared across validators, power auditing,
 * simulation, and UI components so short codes ('C', 'U', 'R', 'M') and
 * full names ('COMMON', 'UNCOMMON', 'RARE', 'MYTHIC') as well as display
 * keywords ('Clue-Lock', 'Cipher-Shift') and canonical tokens ('CLUE_LOCK',
 * 'CIPHER_SHIFT') always resolve consistently.
 */

export function normalizeKeywordToken(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
}

const RARITY_TO_CODE: Record<string, string> = {
  C: 'C',
  COMMON: 'C',
  U: 'U',
  UNCOMMON: 'U',
  R: 'R',
  RARE: 'R',
  M: 'M',
  MYTHIC: 'M',
  L: 'L',
  LEGENDARY: 'L',
};

export function normalizeRarityCode(raw: string): string {
  const key = raw.trim().toUpperCase();
  return RARITY_TO_CODE[key] ?? key;
}

export function isCommonRarity(raw: string): boolean {
  return normalizeRarityCode(raw) === 'C';
}
