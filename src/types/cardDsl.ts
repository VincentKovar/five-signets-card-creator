export type FiveSignetsKeyword =
  | 'WARD'
  | 'EVASIVE'
  | 'RUSH'
  | 'SENTINEL'
  | 'CIPHER_SHIFT'
  | 'RESONANCE'
  | 'CLUE_LOCK';

export type DslCondition = DslEffect['conditions'][number];

export type SystemPreset = 'FIVE_SIGNETS' | 'MTG' | 'LORCANA' | 'CUSTOM';
export type DevStatusCode = 'ACTIVE' | 'NOTE_00' | 'CANDIDATE_88' | 'CUT_99';
export type TriggerKind = 'ON_PLAY' | 'ON_CRACK' | 'ON_INTERCEPT' | 'ON_TURN_START' | 'REPLACEMENT' | 'STATIC';

export interface DslEffect {
  trigger: TriggerKind;
  conditions: Array<{ field: string; op: 'eq' | 'neq' | 'gte' | 'lte' | 'in'; value: string | number | boolean | string[] }>;
  duration: { kind: 'INSTANT' | 'UNTIL_END_OF_TURN' | 'WHILE_SEALED' | 'PERSISTENT' };
  modifiers: Array<{ kind: 'STAT' | 'KEYWORD_GUARD' | 'COST_SHIFT' | 'TARGET_FILTER'; payload: Record<string, string | number | boolean> }>;
  actions: Array<{ type: string; targetScope: 'SELF' | 'ALLY' | 'OPPONENT_AGENT' | 'SEAL' | 'BOARD'; amount?: number; keyword?: string }>;
}

export interface CardDefinition {
  id: string;
  cardCode: string;
  statusCode: DevStatusCode;
  preset: SystemPreset;
  houseOrColor: string;
  rarity: string;
  name: string;
  cost: number;
  cardType: 'UNIT' | 'ACTION' | 'IMPRINT' | 'RELIC';
  power?: number;
  toughness?: number;
  clueValue?: number;
  formats: string[];
  engineVersion: string;
  cardCatalogHash: string;
  keywords: string[];
  effects: DslEffect[];
  nwoComplexity: { comprehension: 1 | 2 | 3; board: 1 | 2 | 3; strategic: 1 | 2 | 3 };
  topTierHooks?: Array<'BIG' | 'EFFICIENT' | 'FLAVORFUL' | 'UNIQUE'>;
  // Optional metadata for designer notes & generated cards
  rulesText?: string;
  flavorNote?: string;
}

export interface FactionDef {
  id: string;
  code: string;
  label: string;
  color: string;
  identity: string;
  targetDelta: number; // Staggered slot delta around the mean
}

export interface RarityDef {
  id: string;
  code: string;
  label: string;
  maxNwoTotal: number;
  maxNwoSingle: 1 | 2 | 3;
  maxKeywords: number;
  requiresTopTierHook: boolean;
}

export interface KeywordCatalogEntry {
  name: string;
  description: string;
  powerWeight: number;
  nwoBoardWeight: 1 | 2 | 3;
  defaultEffect: DslEffect;
  guardKey: string;
  legalityRule: string;
}

export interface PowerWeights {
  baseAtCost0: number;
  budgetPerCost: number;
  powerStat: number;
  toughnessStat: number;
  cluePoint: number;
  actionBaseBonus: number;
  imprintBonus: number;
  relicBonus: number;
  effectStepWeight: number;
  underpoweredDelta: number;
  pushedDelta: number;
  brokenDelta: number;
}

export interface PresetConfig {
  id: SystemPreset;
  label: string;
  shortLabel: string;
  resourceName: string;
  winConditionLabel: string;
  winTarget: number;
  unitLabel: string;
  nonUnitLabel: string;
  engineVersion: string;
  factions: FactionDef[];
  rarities: RarityDef[];
  formats: string[];
  triggers: TriggerKind[];
  keywords: KeywordCatalogEntry[];
  powerWeights: PowerWeights;
}

export interface MechanicDef {
  id: string;
  preset: SystemPreset;
  name: string;
  summary: string;
  rarityTier: string;
  complexity: { comprehension: 1 | 2 | 3; board: 1 | 2 | 3; strategic: 1 | 2 | 3 };
  knobbinessNote: string;
  testHookNotes: string;
  dslTemplate: DslEffect;
  createdAt: string;
}

export type ValidationSeverity = 'ERROR' | 'WARN';

export interface ValidationIssue {
  cardId: string;
  cardCode: string;
  cardName: string;
  rule: 'KEYWORD_PARITY' | 'EMPTY_EFFECTS' | 'NWO_CAP' | 'REQUIRED_FIELD' | 'DECLARATIVE_SAFETY' | 'DUPLICATE_CODE' | 'TOP_TIER_HOOK';
  severity: ValidationSeverity;
  message: string;
  fixable?: boolean;
}

export type PowerVerdict = 'UNDERPOWERED' | 'BALANCED' | 'PUSHED' | 'BROKEN';

export interface PowerAudit {
  cardId: string;
  cardCode: string;
  expected: number;
  actual: number;
  delta: number;
  ratio: number;
  verdict: PowerVerdict;
  breakdown: string;
}

export interface CatalogSnapshot {
  id: string;
  label: string;
  preset: SystemPreset;
  engineVersion: string;
  cardCatalogHash: string;
  createdAt: string;
  cardCount: number;
  cards: CardDefinition[];
}

export interface SimFactionResult {
  house: string;
  gamesPlayed: number;
  wins: number;
  winRate: number;
  avgTurns: number;
  outlier: boolean;
}

export interface SimCardResult {
  cardCode: string;
  name: string;
  house: string;
  drawn: number;
  played: number;
  winsWhenPlayed: number;
  winRate: number;
  outlier: boolean;
}

export interface SimResult {
  gamesSimulated: number;
  loopGuardsTriggered: number;
  avgGameLength: number;
  elapsedMs: number;
  factions: SimFactionResult[];
  topCards: SimCardResult[];
  flaggedCards: SimCardResult[];
  sampleReplay: MatchReplayFixture;
}

export interface MatchReplayStep {
  turn: number;
  actor: string;
  phase: 'TURN_START' | 'PLAY' | 'CRACK' | 'INTERCEPT' | 'END';
  cardCode?: string;
  cardName?: string;
  effectSummary: string;
  cluesAfter: Record<string, number>;
}

export interface MatchReplayFixture {
  fixtureId: string;
  engineVersion: string;
  cardCatalogHash: string;
  preset: SystemPreset;
  matchup: [string, string];
  winner: string;
  winReason: 'CLUE_THRESHOLD' | 'BOARD_CONCEDE' | 'LOOP_GUARD_DRAW';
  totalTurns: number;
  seed: number;
  steps: MatchReplayStep[];
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  label: string;
  cards: CardDefinition[];
}
