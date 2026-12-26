import { CardDefinition, DslEffect, MechanicDef, PresetConfig, SystemPreset } from '../types/cardDsl';
import { getPresetConfig } from './presets';

function kwEffect(preset: PresetConfig, kwName: string): DslEffect {
  const entry = preset.keywords.find((k) => k.name.toLowerCase() === kwName.toLowerCase());
  if (!entry) {
    return {
      trigger: 'STATIC',
      conditions: [{ field: 'self.inPlay', op: 'eq', value: true }],
      duration: { kind: 'PERSISTENT' },
      modifiers: [{ kind: 'KEYWORD_GUARD', payload: { keyword: kwName, guard: 'CUSTOM' } }],
      actions: [{ type: 'RESOLVE_KEYWORD', targetScope: 'SELF', keyword: kwName }],
    };
  }
  return structuredClone(entry.defaultEffect);
}

const CUSTOM_EFFECTS: Record<string, DslEffect> = {
  drawClue: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'controller.deckSize', op: 'gte', value: 1 }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'GAIN_CLUES', targetScope: 'SELF', amount: 1 }],
  },
  drawTwoClues: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'controller.deckSize', op: 'gte', value: 1 }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'GAIN_CLUES', targetScope: 'SELF', amount: 2 }],
  },
  sealCrackDraw: {
    trigger: 'ON_CRACK',
    conditions: [{ field: 'controller.deckSize', op: 'gte', value: 1 }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'DRAW_CARD', targetScope: 'SELF', amount: 1 }],
  },
  removeUnit: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'target.cardType', op: 'eq', value: 'UNIT' }],
    duration: { kind: 'INSTANT' },
    modifiers: [{ kind: 'TARGET_FILTER', payload: { cardType: 'UNIT', maxCost: 4 } }],
    actions: [{ type: 'REMOVE_AGENT', targetScope: 'OPPONENT_AGENT', amount: 1 }],
  },
  exhaustOpp: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'target.status', op: 'eq', value: 'READY' }],
    duration: { kind: 'UNTIL_END_OF_TURN' },
    modifiers: [],
    actions: [{ type: 'EXHAUST_AGENT', targetScope: 'OPPONENT_AGENT', amount: 1 }],
  },
  buffAlly: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'target.controller', op: 'eq', value: 'self.controller' }],
    duration: { kind: 'UNTIL_END_OF_TURN' },
    modifiers: [{ kind: 'STAT', payload: { stat: 'power', delta: 2 } }],
    actions: [{ type: 'BUFF_STAT', targetScope: 'ALLY', amount: 2 }],
  },
  waxRamp: {
    trigger: 'ON_TURN_START',
    conditions: [{ field: 'turn', op: 'gte', value: 1 }],
    duration: { kind: 'UNTIL_END_OF_TURN' },
    modifiers: [{ kind: 'COST_SHIFT', payload: { scope: 'NEXT_PLAY', delta: -1 } }],
    actions: [{ type: 'GAIN_WAX', targetScope: 'SELF', amount: 1 }],
  },
  damageOpp: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'target.cardType', op: 'eq', value: 'UNIT' }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'DEAL_DAMAGE', targetScope: 'OPPONENT_AGENT', amount: 3 }],
  },
  interceptPing: {
    trigger: 'ON_INTERCEPT',
    conditions: [{ field: 'self.status', op: 'eq', value: 'READY' }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'DEAL_DAMAGE', targetScope: 'OPPONENT_AGENT', amount: 1 }],
  },
  bounceRelic: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'target.controller', op: 'neq', value: 'self.controller' }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'BOUNCE_PERMANENT', targetScope: 'OPPONENT_AGENT', amount: 1 }],
  },
  boardSweep: {
    trigger: 'ON_PLAY',
    conditions: [{ field: 'board.agentCount', op: 'gte', value: 2 }],
    duration: { kind: 'INSTANT' },
    modifiers: [],
    actions: [{ type: 'DEAL_DAMAGE', targetScope: 'BOARD', amount: 2 }],
  },
  staticClueTax: {
    trigger: 'STATIC',
    conditions: [{ field: 'phase', op: 'eq', value: 'MAIN' }],
    duration: { kind: 'WHILE_SEALED' },
    modifiers: [{ kind: 'COST_SHIFT', payload: { scope: 'OPPONENT_ACTION', delta: 1 } }],
    actions: [{ type: 'TAX_OPPONENT_ACTION', targetScope: 'BOARD', amount: 1 }],
  },
};

export function createStarterSkeleton(): CardDefinition[] {
  const p = getPresetConfig('FIVE_SIGNETS');
  const v = p.engineVersion;
  const h = 'pending-hash';

  const make = (
    cardCode: string,
    houseOrColor: string,
    rarity: string,
    name: string,
    cost: number,
    cardType: CardDefinition['cardType'],
    opts: {
      power?: number;
      toughness?: number;
      clueValue?: number;
      keywords?: string[];
      extraEffects?: DslEffect[];
      formats?: string[];
      nwo?: [1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3];
      hooks?: CardDefinition['topTierHooks'];
      statusCode?: CardDefinition['statusCode'];
      rulesText?: string;
    }
  ): CardDefinition => {
    const kws = opts.keywords ?? [];
    const effects = [...kws.map((k) => kwEffect(p, k)), ...(opts.extraEffects ?? [])];
    return {
      id: `card-${cardCode.toLowerCase()}`,
      cardCode,
      statusCode: opts.statusCode ?? 'ACTIVE',
      preset: 'FIVE_SIGNETS',
      houseOrColor,
      rarity,
      name,
      cost,
      cardType,
      power: opts.power,
      toughness: opts.toughness,
      clueValue: opts.clueValue,
      formats: opts.formats ?? ['STARTER', 'ARENA_STANDARD', 'SEALED_DRAFT'],
      engineVersion: v,
      cardCatalogHash: h,
      keywords: kws,
      effects,
      nwoComplexity: {
        comprehension: opts.nwo?.[0] ?? 1,
        board: opts.nwo?.[1] ?? 1,
        strategic: opts.nwo?.[2] ?? 1,
      },
      topTierHooks: opts.hooks,
      rulesText: opts.rulesText,
    };
  };

  // 32 ACTIVE cards: 16 Units (50%) / 16 Non-Units (50%)
  // Staggered Houses around mean (6.4): SOLIS 7, LANTERN 7, VERDANT 6, CAIRN 6, ANVIL 6
  const activeCards: CardDefinition[] = [
    // SOLIS (7 cards: 4 Units, 3 Non-Units)
    make('CS01', 'SOLIS', 'C', 'Sunlit Notary', 1, 'UNIT', { power: 1, toughness: 2, clueValue: 1, nwo: [1, 1, 1], rulesText: 'Cracks steady Clues on curve.' }),
    make('CS02', 'SOLIS', 'C', 'Brass Bell-Bearer', 2, 'UNIT', { power: 2, toughness: 2, clueValue: 1, keywords: ['Ward'], nwo: [1, 1, 1], rulesText: 'Ward. Protects early Wax tempo.' }),
    make('CS03', 'SOLIS', 'C', 'Gilded Writ', 2, 'ACTION', { clueValue: 1, extraEffects: [structuredClone(CUSTOM_EFFECTS.buffAlly)], nwo: [1, 1, 1], rulesText: 'Target ally gains +2 Power this turn. Gain 1 Clue.' }),
    make('CS04', 'SOLIS', 'C', 'Civic Seal-Press', 3, 'IMPRINT', { extraEffects: [structuredClone(CUSTOM_EFFECTS.drawClue)], nwo: [1, 2, 1], rulesText: 'On play, gain 1 Clue and stamp a Seal.' }),
    make('US05', 'SOLIS', 'U', 'Charter Adjudicator', 3, 'UNIT', { power: 2, toughness: 4, clueValue: 1, keywords: ['Sentinel'], nwo: [2, 2, 1], hooks: ['EFFICIENT'], rulesText: 'Sentinel. Anchors midgame Seal defense.' }),
    make('US06', 'SOLIS', 'U', 'Dawn Archivist', 4, 'RELIC', { extraEffects: [structuredClone(CUSTOM_EFFECTS.staticClueTax)], nwo: [2, 2, 2], hooks: ['UNIQUE'], rulesText: 'Opponents pay +1 Wax for Actions while sealed.' }),
    make('RS07', 'SOLIS', 'R', 'Magistrate of the Fifth Ring', 5, 'UNIT', { power: 4, toughness: 4, clueValue: 2, keywords: ['Ward', 'Sentinel'], extraEffects: [structuredClone(CUSTOM_EFFECTS.drawClue)], nwo: [2, 2, 3], hooks: ['BIG', 'FLAVORFUL'], formats: ['STARTER', 'ARENA_STANDARD'], rulesText: 'Ward, Sentinel. On play, gain 1 Clue.' }),

    // LANTERN (7 cards: 3 Units, 4 Non-Units)
    make('CL01', 'LANTERN', 'C', 'Rooftop Lampman', 2, 'UNIT', { power: 1, toughness: 2, clueValue: 1, keywords: ['Evasive'], nwo: [1, 1, 1], rulesText: 'Evasive. Slips past heavy ground Agents.' }),
    make('CL02', 'LANTERN', 'C', 'Glass Lens Inquiry', 2, 'ACTION', { clueValue: 1, extraEffects: [structuredClone(CUSTOM_EFFECTS.exhaustOpp)], nwo: [1, 1, 1], rulesText: 'Exhaust an opposing Agent. Gain 1 Clue.' }),
    make('CL03', 'LANTERN', 'C', 'Whispering Shutter', 3, 'IMPRINT', { extraEffects: [structuredClone(CUSTOM_EFFECTS.sealCrackDraw)], nwo: [2, 1, 1], rulesText: 'Whenever you crack a Seal, draw a card.' }),
    make('CL04', 'LANTERN', 'C', 'Night Courier', 4, 'UNIT', { power: 3, toughness: 2, clueValue: 1, keywords: ['Evasive'], nwo: [1, 1, 1], rulesText: 'Evasive. Mid-cost pressure threat.' }),
    make('UL05', 'LANTERN', 'U', 'Cipher Prism', 3, 'RELIC', { extraEffects: [structuredClone(CUSTOM_EFFECTS.bounceRelic)], nwo: [2, 2, 2], hooks: ['UNIQUE'], rulesText: 'On play, return target opposing Agent to hand.' }),
    make('UL06', 'LANTERN', 'U', 'Refraction Decree', 4, 'ACTION', { extraEffects: [structuredClone(CUSTOM_EFFECTS.drawTwoClues)], nwo: [2, 1, 2], hooks: ['EFFICIENT'], rulesText: 'Gain 2 Clues instantly.' }),
    make('RL07', 'LANTERN', 'R', 'Sovereign of Mirrors', 5, 'UNIT', { power: 3, toughness: 3, clueValue: 2, keywords: ['Evasive', 'Cipher-Shift'], nwo: [2, 2, 3], hooks: ['UNIQUE', 'FLAVORFUL'], rulesText: 'Evasive, Cipher-Shift. Curves into decisive Clue swings.' }),

    // VERDANT (6 cards: 3 Units, 3 Non-Units)
    make('CV01', 'VERDANT', 'C', 'Tallow Sprout', 1, 'UNIT', { power: 1, toughness: 3, nwo: [1, 1, 1], rulesText: 'Durable early blocker with low threat.' }),
    make('CV02', 'VERDANT', 'C', 'Honeycomb Crucible', 2, 'RELIC', { extraEffects: [structuredClone(CUSTOM_EFFECTS.waxRamp)], nwo: [1, 1, 2], rulesText: 'Turn start: gain +1 Wax discount for your next play.' }),
    make('CV03', 'VERDANT', 'C', 'Briar Snare', 3, 'ACTION', { extraEffects: [structuredClone(CUSTOM_EFFECTS.exhaustOpp), structuredClone(CUSTOM_EFFECTS.drawClue)], nwo: [1, 1, 1], rulesText: 'Exhaust an opposing Agent. Gain 1 Clue.' }),
    make('UV04', 'VERDANT', 'U', 'Canopy Weaver', 3, 'UNIT', { power: 2, toughness: 3, clueValue: 1, keywords: ['Resonance'], nwo: [2, 2, 1], hooks: ['EFFICIENT'], rulesText: 'Resonance. Scales alongside Seal cracks.' }),
    make('UV05', 'VERDANT', 'U', 'Mycelial Archive', 4, 'IMPRINT', { extraEffects: [structuredClone(CUSTOM_EFFECTS.waxRamp)], nwo: [2, 2, 2], hooks: ['FLAVORFUL'], rulesText: 'Sustained late-game Wax engine.' }),
    make('RV06', 'VERDANT', 'R', 'Heartwood Sovereign', 6, 'UNIT', { power: 5, toughness: 6, clueValue: 2, keywords: ['Resonance', 'Ward'], nwo: [2, 2, 2], hooks: ['BIG'], formats: ['STARTER', 'ARENA_STANDARD', 'LEGACY_ARCHIVE'], rulesText: 'Resonance, Ward. Top-end finisher.' }),

    // CAIRN (6 cards: 3 Units, 3 Non-Units)
    make('CC01', 'CAIRN', 'C', 'Graveyard Clerk', 2, 'UNIT', { power: 2, toughness: 3, nwo: [1, 1, 1], rulesText: 'Reliable body that stalls early aggression.' }),
    make('CC02', 'CAIRN', 'C', 'Slate Requisition', 3, 'ACTION', { extraEffects: [structuredClone(CUSTOM_EFFECTS.removeUnit)], nwo: [1, 1, 2], rulesText: 'Remove an opposing Agent costing 4 Wax or less.' }),
    make('CC03', 'CAIRN', 'C', 'Ashen Tablet', 3, 'IMPRINT', { extraEffects: [structuredClone(CUSTOM_EFFECTS.interceptPing)], nwo: [2, 2, 1], rulesText: 'On intercept, deal 1 damage to the opposing Agent.' }),
    make('UC04', 'CAIRN', 'U', 'Marrow Scribe', 3, 'UNIT', { power: 2, toughness: 2, clueValue: 1, keywords: ['Cipher-Shift'], nwo: [2, 2, 2], hooks: ['FLAVORFUL'], rulesText: 'Cipher-Shift. Manipulates Seal order.' }),
    make('UC05', 'CAIRN', 'U', 'Mausoleum Decree', 5, 'ACTION', { extraEffects: [structuredClone(CUSTOM_EFFECTS.boardSweep)], nwo: [2, 2, 2], hooks: ['EFFICIENT'], rulesText: 'Deal 2 damage to all Agents on the board.' }),
    make('MC06', 'CAIRN', 'M', 'Warden of the Pale Seal', 6, 'UNIT', { power: 4, toughness: 5, clueValue: 2, keywords: ['Clue-Lock', 'Ward'], nwo: [2, 3, 3], hooks: ['UNIQUE', 'BIG'], formats: ['ARENA_STANDARD', 'LEGACY_ARCHIVE'], rulesText: 'Clue-Lock, Ward. Caps opposing Clue gain at 2 per turn.' }),

    // ANVIL (6 cards: 3 Units, 3 Non-Units)
    make('CA01', 'ANVIL', 'C', 'Foundry Runner', 1, 'UNIT', { power: 2, toughness: 1, keywords: ['Rush'], nwo: [1, 1, 1], rulesText: 'Rush. Fast challenge answer on turn one.' }),
    make('CA02', 'ANVIL', 'C', 'Slag Bolt', 2, 'ACTION', { extraEffects: [structuredClone(CUSTOM_EFFECTS.damageOpp)], nwo: [1, 1, 1], rulesText: 'Deal 3 damage to target opposing Agent.' }),
    make('CA03', 'ANVIL', 'C', 'Iron Signet Ring', 2, 'RELIC', { extraEffects: [structuredClone(CUSTOM_EFFECTS.buffAlly)], nwo: [1, 1, 1], rulesText: 'On play, grant an ally +2 Power until end of turn.' }),
    make('UA04', 'ANVIL', 'U', 'Crucible Vanguard', 3, 'UNIT', { power: 3, toughness: 2, keywords: ['Rush'], nwo: [1, 1, 2], hooks: ['EFFICIENT'], rulesText: 'Rush. Trades upward against midrange Agents.' }),
    make('UA05', 'ANVIL', 'U', 'Quench-Plate Imprint', 4, 'IMPRINT', { extraEffects: [structuredClone(CUSTOM_EFFECTS.interceptPing)], nwo: [2, 2, 2], hooks: ['FLAVORFUL'], rulesText: 'Punishes wide boards on every intercept.' }),
    make('RA06', 'ANVIL', 'R', 'Furnace Colossus', 5, 'UNIT', { power: 5, toughness: 4, clueValue: 1, keywords: ['Sentinel', 'Rush'], nwo: [2, 2, 2], hooks: ['BIG', 'EFFICIENT'], rulesText: 'Sentinel, Rush. Sweeps tempo back immediately.' }),
  ];

  // Reserve development codes (00 notes, 88 candidates, 99 cut cards)
  const reserveCards: CardDefinition[] = [
    make('00S01', 'SOLIS', 'C', 'House Solis Design Notes', 0, 'IMPRINT', {
      statusCode: 'NOTE_00',
      rulesText: 'Section 00 note: Solis favors +1 slot above the mean for onboarding starter decks.',
    }),
    make('88L01', 'LANTERN', 'U', 'Prism Courier (Candidate)', 3, 'UNIT', {
      statusCode: 'CANDIDATE_88',
      power: 2,
      toughness: 3,
      clueValue: 1,
      keywords: ['Evasive'],
      rulesText: 'Candidate awaiting a midgame Lantern slot if Night Courier feels slow.',
    }),
    make('99A01', 'ANVIL', 'U', 'Overheated Hammer', 4, 'ACTION', {
      statusCode: 'CUT_99',
      extraEffects: [structuredClone(CUSTOM_EFFECTS.boardSweep)],
      rulesText: 'Cut during balance pass: crowded Anvil 4-drop slot and overlapped Mausoleum Decree.',
    }),
  ];

  return [...activeCards, ...reserveCards];
}

export function createStarterMechanics(): MechanicDef[] {
  const p = getPresetConfig('FIVE_SIGNETS');
  return [
    {
      id: 'mech-seal-tribute',
      preset: 'FIVE_SIGNETS',
      name: 'Seal Tribute',
      summary: 'Crack one of your own unspent Wax Seals as an alternate cost to trigger a bonus effect.',
      rarityTier: 'U',
      complexity: { comprehension: 2, board: 2, strategic: 3 },
      knobbinessNote: 'Knobs: number of Seals cracked, Clue payoff, or cost reduction delta.',
      testHookNotes: 'Verify player cannot pay Seal Tribute when uncracked Seals === 0; check replacement guard ordering.',
      dslTemplate: kwEffect(p, 'Cipher-Shift'),
      createdAt: new Date().toISOString(),
    },
    {
      id: 'mech-ward-echo',
      preset: 'FIVE_SIGNETS',
      name: 'Ward Echo',
      summary: 'First time each turn an opposing player pays a Ward tax, gain 1 Clue.',
      rarityTier: 'R',
      complexity: { comprehension: 2, board: 2, strategic: 2 },
      knobbinessNote: 'Knobs: tax threshold, Clue amount, max triggers per turn.',
      testHookNotes: 'Confirm trigger fires once per turn and ignores zero-cost taxes.',
      dslTemplate: kwEffect(p, 'Ward'),
      createdAt: new Date().toISOString(),
    },
  ];
}

const EXPANSION_NOUNS = [
  'Watcher', 'Marshal', 'Scribe', 'Lantern', 'Chisel', 'Compass', 'Covenant', 'Bailiff',
  'Oathkeeper', 'Furnace', 'Spindle', 'Relay', 'Archon', 'Warden', 'Ledger', 'Signal',
  'Gavel', 'Vesper', 'Quarry', 'Aegis', 'Cipher', 'Beacon', 'Masonry', 'Tally',
];

const EXPANSION_ADJECTIVES = [
  'Brass', 'Amber', 'Hollow', 'Sunward', 'Cinder', 'Quiet', 'Gilded', 'Iron',
  'Ashen', 'Verdant', 'Polished', 'Ancient', 'Vaulted', 'Vigilant', 'Steadfast', 'Glass',
];

/**
 * Expands the active skeleton deterministically to 100 or 500 format-tagged cards
 * with guaranteed keyword parity, balanced ratios, and valid unique cardCodes.
 */
export function expandCatalogPool(
  existingCards: CardDefinition[],
  targetActiveCount: 100 | 500,
  preset: PresetConfig
): CardDefinition[] {
  const active = existingCards.filter((c) => c.statusCode === 'ACTIVE');
  const reserve = existingCards.filter((c) => c.statusCode !== 'ACTIVE');
  if (active.length >= targetActiveCount) return existingCards;

  const existingCodes = new Set(existingCards.map((c) => c.cardCode));
  const newCards: CardDefinition[] = [...active];
  const types: CardDefinition['cardType'][] = ['UNIT', 'UNIT', 'ACTION', 'IMPRINT', 'RELIC'];
  const needed = targetActiveCount - active.length;

  for (let i = 0; i < needed; i++) {
    const faction = preset.factions[i % preset.factions.length];
    const roll = i % 20;
    const rarity =
      roll < 11 ? preset.rarities[0] :
      roll < 17 ? preset.rarities[1] :
      roll < 19 ? preset.rarities[2] :
      preset.rarities[preset.rarities.length - 1];

    let slotNum = active.length + i + 1;
    let cardCode = `${rarity.code}${faction.code}${String(slotNum).padStart(2, '0')}`;
    while (existingCodes.has(cardCode)) {
      slotNum++;
      cardCode = `${rarity.code}${faction.code}${String(slotNum).padStart(2, '0')}`;
    }
    existingCodes.add(cardCode);

    const cardType = types[i % types.length];
    const cost = 1 + (i % 6);
    const adj = EXPANSION_ADJECTIVES[(i * 7 + slotNum) % EXPANSION_ADJECTIVES.length];
    const noun = EXPANSION_NOUNS[(i * 5 + faction.label.length) % EXPANSION_NOUNS.length];
    const name = `${adj} ${noun} ${slotNum > 99 ? slotNum % 99 : ''}`.trim();

    const keywords: string[] = [];
    if (cardType === 'UNIT' && preset.keywords.length > 0 && i % 2 === 0) {
      keywords.push(preset.keywords[i % preset.keywords.length].name);
    }
    if (rarity.maxKeywords >= 2 && cardType === 'UNIT' && i % 9 === 0 && preset.keywords.length > 1) {
      const second = preset.keywords[(i + 1) % preset.keywords.length].name;
      if (!keywords.includes(second)) keywords.push(second);
    }

    const effects: DslEffect[] = keywords.map((k) => kwEffect(preset, k));
    if (cardType !== 'UNIT') {
      effects.push(
        i % 3 === 0
          ? structuredClone(CUSTOM_EFFECTS.drawClue)
          : i % 3 === 1
            ? structuredClone(CUSTOM_EFFECTS.damageOpp)
            : structuredClone(CUSTOM_EFFECTS.waxRamp)
      );
    } else if (effects.length === 0 && rarity.code !== 'C') {
      effects.push(structuredClone(CUSTOM_EFFECTS.sealCrackDraw));
    }

    const formats =
      targetActiveCount >= 500
        ? i % 4 === 0
          ? ['ARENA_STANDARD', 'LEGACY_ARCHIVE']
          : i % 4 === 1
            ? ['SEALED_DRAFT', 'ARENA_STANDARD']
            : i % 4 === 2
              ? ['LEGACY_ARCHIVE']
              : ['STARTER', 'ARENA_STANDARD', 'SEALED_DRAFT']
        : i % 2 === 0
          ? ['STARTER', 'ARENA_STANDARD', 'SEALED_DRAFT']
          : ['ARENA_STANDARD', 'SEALED_DRAFT'];

    const power = cardType === 'UNIT' ? Math.max(1, Math.min(7, cost)) : undefined;
    const toughness = cardType === 'UNIT' ? Math.max(1, Math.min(7, cost + (i % 2 === 0 ? 1 : 0))) : undefined;
    const clueValue = cardType === 'UNIT' && cost >= 2 && i % 2 === 0 ? (cost >= 5 ? 2 : 1) : cardType === 'ACTION' && i % 3 === 0 ? 1 : undefined;

    newCards.push({
      id: `exp-${preset.id.toLowerCase()}-${cardCode.toLowerCase()}`,
      cardCode,
      statusCode: 'ACTIVE',
      preset: preset.id,
      houseOrColor: faction.id,
      rarity: rarity.code,
      name,
      cost,
      cardType,
      power,
      toughness,
      clueValue,
      formats: formats.filter((f) => preset.formats.includes(f)).length > 0
        ? formats.filter((f) => preset.formats.includes(f))
        : [preset.formats[0]],
      engineVersion: preset.engineVersion,
      cardCatalogHash: 'pending-hash',
      keywords,
      effects,
      nwoComplexity: {
        comprehension: rarity.code === 'C' ? 1 : 2,
        board: rarity.code === 'C' ? 1 : Math.min(rarity.maxNwoSingle, 2) as 1 | 2 | 3,
        strategic: rarity.code === 'C' ? 1 : rarity.code === 'U' ? 2 : 3,
      },
      topTierHooks: rarity.requiresTopTierHook ? [cost >= 5 ? 'BIG' : 'EFFICIENT'] : undefined,
      rulesText: `${cardType} generated for ${faction.label} pool slot ${cardCode}.`,
    });
  }

  return [...newCards, ...reserve];
}

/**
 * Generates a starter skeleton adapted for non-Five Signets presets (MTG, Lorcana, Custom).
 */
export function createPresetStarterSkeleton(presetId: SystemPreset): CardDefinition[] {
  if (presetId === 'FIVE_SIGNETS') return createStarterSkeleton();
  const preset = getPresetConfig(presetId);
  const cards: CardDefinition[] = [];
  const total = 24;

  for (let i = 0; i < total; i++) {
    const faction = preset.factions[i % preset.factions.length];
    const rarity = i % 6 === 5 ? preset.rarities[2] : i % 3 === 2 ? preset.rarities[1] : preset.rarities[0];
    const slot = String(i + 1).padStart(2, '0');
    const cardCode = `${rarity.code}${faction.code}${slot}`;
    const cardType: CardDefinition['cardType'] = i % 2 === 0 ? 'UNIT' : i % 4 === 1 ? 'ACTION' : 'RELIC';
    const cost = 1 + (i % 5);
    const kw = cardType === 'UNIT' && preset.keywords.length > 0 ? [preset.keywords[i % preset.keywords.length].name] : [];
    const effects = kw.map((k) => kwEffect(preset, k));
    if (cardType !== 'UNIT') effects.push(structuredClone(CUSTOM_EFFECTS.drawClue));

    cards.push({
      id: `preset-${presetId.toLowerCase()}-${cardCode.toLowerCase()}`,
      cardCode,
      statusCode: 'ACTIVE',
      preset: presetId,
      houseOrColor: faction.id,
      rarity: rarity.code,
      name: `${faction.label} ${EXPANSION_NOUNS[i % EXPANSION_NOUNS.length]}`,
      cost,
      cardType,
      power: cardType === 'UNIT' ? cost : undefined,
      toughness: cardType === 'UNIT' ? cost + 1 : undefined,
      clueValue: cardType === 'UNIT' && cost >= 2 ? 1 : undefined,
      formats: [preset.formats[0], preset.formats[1] ?? preset.formats[0]],
      engineVersion: preset.engineVersion,
      cardCatalogHash: 'pending-hash',
      keywords: kw,
      effects,
      nwoComplexity: { comprehension: 1, board: 1, strategic: rarity.code === 'C' ? 1 : 2 },
      topTierHooks: rarity.requiresTopTierHook ? ['EFFICIENT'] : undefined,
      rulesText: `${preset.label} starter slot for ${faction.label}.`,
    });
  }
  return cards;
}
