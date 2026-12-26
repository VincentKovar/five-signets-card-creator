import {
  CardDefinition,
  MatchReplayFixture,
  MatchReplayStep,
  PowerAudit,
  PowerVerdict,
  PresetConfig,
  SimCardResult,
  SimFactionResult,
  SimResult,
} from '../types/cardDsl';
import { executeDeclarativeEffects } from './dslValidator';

export function computePowerAudit(card: CardDefinition, preset: PresetConfig): PowerAudit {
  const w = preset.powerWeights;
  const expected = Number((w.baseAtCost0 + card.cost * w.budgetPerCost).toFixed(2));

  let actual = 0;
  const parts: string[] = [];

  if (card.cardType === 'UNIT') {
    const pwr = (card.power ?? 0) * w.powerStat;
    const tgh = (card.toughness ?? 0) * w.toughnessStat;
    actual += pwr + tgh;
    parts.push(`Stats ${card.power ?? 0}/${card.toughness ?? 0} (${(pwr + tgh).toFixed(1)})`);
  } else if (card.cardType === 'ACTION') {
    actual += w.actionBaseBonus;
    parts.push(`Action (${w.actionBaseBonus.toFixed(1)})`);
  } else if (card.cardType === 'IMPRINT') {
    actual += w.imprintBonus;
    parts.push(`Imprint (${w.imprintBonus.toFixed(1)})`);
  } else {
    actual += w.relicBonus;
    parts.push(`Relic (${w.relicBonus.toFixed(1)})`);
  }

  if (card.clueValue && card.clueValue > 0) {
    const clueScore = card.clueValue * w.cluePoint;
    actual += clueScore;
    parts.push(`Clue ${card.clueValue} (${clueScore.toFixed(1)})`);
  }

  let kwScore = 0;
  for (const kw of card.keywords) {
    const entry = preset.keywords.find((k) => k.name.toLowerCase() === kw.toLowerCase());
    kwScore += entry ? entry.powerWeight : 1.0;
  }
  if (kwScore > 0) {
    actual += kwScore;
    parts.push(`Keywords (${kwScore.toFixed(1)})`);
  }

  const nonGuardActions = card.effects.reduce(
    (sum, eff) => sum + eff.actions.filter((a) => !a.keyword).length,
    0
  );
  if (nonGuardActions > 0) {
    const effScore = nonGuardActions * w.effectStepWeight;
    actual += effScore;
    parts.push(`Effects x${nonGuardActions} (${effScore.toFixed(1)})`);
  }

  actual = Number(actual.toFixed(2));
  const delta = Number((actual - expected).toFixed(2));
  const ratio = expected > 0 ? Number((actual / expected).toFixed(2)) : 1;

  let verdict: PowerVerdict = 'BALANCED';
  if (delta >= w.brokenDelta) {
    verdict = 'BROKEN';
  } else if (delta >= w.pushedDelta) {
    verdict = 'PUSHED';
  } else if (delta <= w.underpoweredDelta) {
    verdict = 'UNDERPOWERED';
  }

  return {
    cardId: card.id,
    cardCode: card.cardCode,
    expected,
    actual,
    delta,
    ratio,
    verdict,
    breakdown: parts.join(' + '),
  };
}

export interface SetAudits {
  activeCount: number;
  unitCount: number;
  nonUnitCount: number;
  unitRatioPct: number;
  curve: Array<{ costLabel: string; cost: number; units: number; nonUnits: number; total: number }>;
  evasionCount: number;
  evasionPct: number;
  answerCount: number;
  answerPct: number;
  lateSinkCount: number;
  lateSinkPct: number;
  avgCost: number;
  verdictCounts: Record<PowerVerdict, number>;
}

export function computeSetAudits(cards: CardDefinition[], preset: PresetConfig): SetAudits {
  const active = cards.filter((c) => c.statusCode === 'ACTIVE');
  const units = active.filter((c) => c.cardType === 'UNIT');
  const nonUnits = active.filter((c) => c.cardType !== 'UNIT');

  const curveBuckets = [0, 1, 2, 3, 4, 5, 6].map((c) => ({
    costLabel: c === 6 ? '6+' : String(c),
    cost: c,
    units: 0,
    nonUnits: 0,
    total: 0,
  }));

  let costSum = 0;
  let evasionCount = 0;
  let answerCount = 0;
  let lateSinkCount = 0;
  const verdictCounts: Record<PowerVerdict, number> = {
    UNDERPOWERED: 0,
    BALANCED: 0,
    PUSHED: 0,
    BROKEN: 0,
  };

  for (const card of active) {
    costSum += card.cost;
    const idx = Math.min(6, Math.max(0, Math.floor(card.cost)));
    curveBuckets[idx].total++;
    if (card.cardType === 'UNIT') curveBuckets[idx].units++;
    else curveBuckets[idx].nonUnits++;

    if (card.keywords.some((k) => ['Evasive', 'Flying', 'Rush', 'Haste'].includes(k))) {
      evasionCount++;
    }
    const hasAnswer = card.effects.some((e) =>
      e.actions.some((a) =>
        /REMOVE|BANISH|DAMAGE|EXILE|DISPEL|EXHAUST|SEAL_LOCK|BOUNCE|COUNTER|CAP_CLUE/i.test(a.type)
      )
    );
    if (hasAnswer || card.cardType === 'ACTION') {
      answerCount++;
    }
    if (card.cost >= 5 || card.cardType === 'RELIC' || card.cardType === 'IMPRINT') {
      lateSinkCount++;
    }

    const audit = computePowerAudit(card, preset);
    verdictCounts[audit.verdict]++;
  }

  const denom = Math.max(1, active.length);
  return {
    activeCount: active.length,
    unitCount: units.length,
    nonUnitCount: nonUnits.length,
    unitRatioPct: Math.round((units.length / denom) * 100),
    curve: curveBuckets,
    evasionCount,
    evasionPct: Math.round((evasionCount / denom) * 100),
    answerCount,
    answerPct: Math.round((answerCount / denom) * 100),
    lateSinkCount,
    lateSinkPct: Math.round((lateSinkCount / denom) * 100),
    avgCost: Number((costSum / denom).toFixed(2)),
    verdictCounts,
  };
}

/** Deterministic PRNG (Mulberry32) for reproducible MatchReplay fixtures */
function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Headless worker-friendly bot-vs-bot simulator evaluating win rates,
 * loop guards, and generating a deterministic Golden MatchReplay fixture.
 */
export function runBotSimulation(
  cards: CardDefinition[],
  preset: PresetConfig,
  catalogHash: string,
  options: { games: number; maxTurns: number; seed: number }
): SimResult {
  const start = performance.now();
  const active = cards.filter((c) => c.statusCode === 'ACTIVE');
  const rng = createSeededRng(options.seed);

  const byHouse = new Map<string, CardDefinition[]>();
  for (const f of preset.factions) {
    const pool = active.filter((c) => c.houseOrColor === f.id);
    if (pool.length > 0) byHouse.set(f.id, pool);
  }
  const houses = Array.from(byHouse.keys());

  if (houses.length < 2) {
    return {
      gamesSimulated: 0,
      loopGuardsTriggered: 0,
      avgGameLength: 0,
      elapsedMs: 0,
      factions: [],
      topCards: [],
      flaggedCards: [],
      sampleReplay: {
        fixtureId: `replay-${options.seed}`,
        engineVersion: preset.engineVersion,
        cardCatalogHash: catalogHash,
        preset: preset.id,
        matchup: [houses[0] ?? 'N/A', 'NONE'],
        winner: 'NONE',
        winReason: 'LOOP_GUARD_DRAW',
        totalTurns: 0,
        seed: options.seed,
        steps: [],
      },
    };
  }

  const factionStats = new Map<string, { games: number; wins: number; turns: number }>();
  const cardStats = new Map<string, { card: CardDefinition; drawn: number; played: number; winsWhenPlayed: number }>();
  for (const h of houses) factionStats.set(h, { games: 0, wins: 0, turns: 0 });
  for (const c of active) cardStats.set(c.cardCode, { card: c, drawn: 0, played: 0, winsWhenPlayed: 0 });

  let loopGuardsTriggered = 0;
  let totalTurnsAll = 0;
  let sampleReplay: MatchReplayFixture | null = null;

  for (let g = 0; g < options.games; g++) {
    const hA = houses[Math.floor(rng() * houses.length)];
    let hB = houses[Math.floor(rng() * houses.length)];
    if (hB === hA) hB = houses[(houses.indexOf(hA) + 1) % houses.length];

    const poolA = byHouse.get(hA) ?? active;
    const poolB = byHouse.get(hB) ?? active;
    const powerCache = new Map<string, number>();
    const cardScore = (c: CardDefinition) => {
      let s = powerCache.get(c.cardCode);
      if (s === undefined) {
        s = computePowerAudit(c, preset).actual;
        powerCache.set(c.cardCode, s);
      }
      return s;
    };

    let cluesA = 0;
    let cluesB = 0;
    let boardA = 0;
    let boardB = 0;
    const playedA = new Set<string>();
    const playedB = new Set<string>();
    let clueLockOnA = false;
    let clueLockOnB = false;

    const recordReplay = g === 0;
    const steps: MatchReplayStep[] = [];
    let winner: string | null = null;
    let winReason: MatchReplayFixture['winReason'] = 'CLUE_THRESHOLD';
    let turn = 0;

    for (turn = 1; turn <= options.maxTurns; turn++) {
      const waxCap = Math.min(8, turn + 1);
      const pickCard = (pool: CardDefinition[]) => {
        const playable = pool.filter((c) => c.cost <= waxCap);
        const list = playable.length > 0 ? playable : pool;
        return list[Math.floor(rng() * list.length)];
      };

      // Actor A
      const cardA = pickCard(poolA);
      cardStats.get(cardA.cardCode)!.drawn++;
      if (cardA.cost <= waxCap) {
        cardStats.get(cardA.cardCode)!.played++;
        playedA.add(cardA.cardCode);
        const effRes = executeDeclarativeEffects(cardA, 'ON_PLAY', { turn, clues: cluesA, deckSize: 30 - turn });
        const score = cardScore(cardA) + effRes.statBonus;
        boardA = Math.max(0, boardA + (cardA.cardType === 'UNIT' ? score * 0.65 : score * 0.35));
        if (cardA.cardType === 'ACTION') boardB = Math.max(0, boardB - score * 0.45);
        if (cardA.keywords.includes('Clue-Lock')) clueLockOnB = true;

        let gainedA = (cardA.clueValue ?? 0) + effRes.clueDelta + (cardA.keywords.includes('Evasive') ? 0.9 : 0) + (boardA > boardB ? 1.4 : 0.6);
        if (clueLockOnA) gainedA = Math.min(2, gainedA);
        cluesA = Math.min(preset.winTarget, Number((cluesA + gainedA).toFixed(1)));

        if (recordReplay) {
          steps.push({
            turn,
            actor: hA,
            phase: 'PLAY',
            cardCode: cardA.cardCode,
            cardName: cardA.name,
            effectSummary: effRes.appliedActions.length > 0 ? effRes.appliedActions.join(', ') : `Board +${(score * 0.5).toFixed(1)}, Clues +${gainedA.toFixed(1)}`,
            cluesAfter: { [hA]: cluesA, [hB]: cluesB },
          });
        }
      }

      if (cluesA >= preset.winTarget) {
        winner = hA;
        winReason = 'CLUE_THRESHOLD';
        break;
      }

      // Actor B
      const cardB = pickCard(poolB);
      cardStats.get(cardB.cardCode)!.drawn++;
      if (cardB.cost <= waxCap) {
        cardStats.get(cardB.cardCode)!.played++;
        playedB.add(cardB.cardCode);
        const effRes = executeDeclarativeEffects(cardB, 'ON_PLAY', { turn, clues: cluesB, deckSize: 30 - turn });
        const score = cardScore(cardB) + effRes.statBonus;
        boardB = Math.max(0, boardB + (cardB.cardType === 'UNIT' ? score * 0.65 : score * 0.35));
        if (cardB.cardType === 'ACTION') boardA = Math.max(0, boardA - score * 0.45);
        if (cardB.keywords.includes('Clue-Lock')) clueLockOnA = true;

        let gainedB = (cardB.clueValue ?? 0) + effRes.clueDelta + (cardB.keywords.includes('Evasive') ? 0.9 : 0) + (boardB > boardA ? 1.4 : 0.6);
        if (clueLockOnB) gainedB = Math.min(2, gainedB);
        cluesB = Math.min(preset.winTarget, Number((cluesB + gainedB).toFixed(1)));

        if (recordReplay) {
          steps.push({
            turn,
            actor: hB,
            phase: 'PLAY',
            cardCode: cardB.cardCode,
            cardName: cardB.name,
            effectSummary: effRes.appliedActions.length > 0 ? effRes.appliedActions.join(', ') : `Board +${(score * 0.5).toFixed(1)}, Clues +${gainedB.toFixed(1)}`,
            cluesAfter: { [hA]: cluesA, [hB]: cluesB },
          });
        }
      }

      if (cluesB >= preset.winTarget) {
        winner = hB;
        winReason = 'CLUE_THRESHOLD';
        break;
      }
    }

    if (!winner) {
      loopGuardsTriggered++;
      winner = cluesA >= cluesB ? hA : hB;
      winReason = 'LOOP_GUARD_DRAW';
      turn = options.maxTurns;
    }

    totalTurnsAll += turn;
    const fA = factionStats.get(hA)!;
    const fB = factionStats.get(hB)!;
    fA.games++;
    fB.games++;
    fA.turns += turn;
    fB.turns += turn;
    if (winner === hA) {
      fA.wins++;
      for (const code of playedA) cardStats.get(code)!.winsWhenPlayed++;
    } else {
      fB.wins++;
      for (const code of playedB) cardStats.get(code)!.winsWhenPlayed++;
    }

    if (recordReplay) {
      sampleReplay = {
        fixtureId: `golden-${preset.id.toLowerCase()}-${options.seed}`,
        engineVersion: preset.engineVersion,
        cardCatalogHash: catalogHash,
        preset: preset.id,
        matchup: [hA, hB],
        winner,
        winReason,
        totalTurns: turn,
        seed: options.seed,
        steps: steps.slice(0, 24),
      };
    }
  }

  const factions: SimFactionResult[] = Array.from(factionStats.entries())
    .map(([house, st]) => {
      const winRate = st.games > 0 ? Number(((st.wins / st.games) * 100).toFixed(1)) : 0;
      return {
        house,
        gamesPlayed: st.games,
        wins: st.wins,
        winRate,
        avgTurns: st.games > 0 ? Number((st.turns / st.games).toFixed(1)) : 0,
        outlier: winRate > 58,
      };
    })
    .sort((a, b) => b.winRate - a.winRate);

  const allCardResults: SimCardResult[] = Array.from(cardStats.values())
    .filter((cs) => cs.played >= Math.max(3, Math.floor(options.games * 0.03)))
    .map((cs) => {
      const winRate = cs.played > 0 ? Number(((cs.winsWhenPlayed / cs.played) * 100).toFixed(1)) : 0;
      return {
        cardCode: cs.card.cardCode,
        name: cs.card.name,
        house: cs.card.houseOrColor,
        drawn: cs.drawn,
        played: cs.played,
        winsWhenPlayed: cs.winsWhenPlayed,
        winRate,
        outlier: winRate > 58,
      };
    })
    .sort((a, b) => b.winRate - a.winRate);

  return {
    gamesSimulated: options.games,
    loopGuardsTriggered,
    avgGameLength: Number((totalTurnsAll / Math.max(1, options.games)).toFixed(1)),
    elapsedMs: Number((performance.now() - start).toFixed(1)),
    factions,
    topCards: allCardResults.slice(0, 12),
    flaggedCards: allCardResults.filter((c) => c.outlier),
    sampleReplay: sampleReplay!,
  };
}

export function generateEdgeCasesTestSnippet(
  cards: CardDefinition[],
  preset: PresetConfig,
  catalogHash: string
): string {
  const active = cards.filter((c) => c.statusCode === 'ACTIVE');
  const keyworded = active.filter((c) => c.keywords.length > 0).slice(0, 4);
  const replacementCards = active.filter((c) => c.effects.some((e) => e.trigger === 'REPLACEMENT'));
  const costShiftCards = active.filter((c) => c.effects.some((e) => e.modifiers.some((m) => m.kind === 'COST_SHIFT')));

  return `import { describe, it, expect } from 'vitest';
import { validateCatalog, executeDeclarativeEffects } from '../engine/dslValidator';
import { computeCardCatalogHash } from '../engine/catalogHash';
import { getPresetConfig } from '../data/presets';
import manifest from './manifest.json';

describe('${preset.label} Catalog Edge Cases (${preset.engineVersion})', () => {
  const preset = getPresetConfig('${preset.id}');
  const cards = manifest.cards;

  it('matches pinned canonical SHA-256 cardCatalogHash', async () => {
    const hash = await computeCardCatalogHash(cards);
    expect(manifest.engineVersion).toBe('${preset.engineVersion}');
    expect(hash).toBe('${catalogHash}');
  });

  it('passes strict keyword parity and zero empty effects[] arrays', () => {
    const result = validateCatalog(cards, preset);
    expect(result.errorCount).toBe(0);
    for (const card of cards) {
      if (card.keywords.length > 0) {
        expect(card.effects.length).toBeGreaterThan(0);
      }
    }
  });

${keyworded
  .map(
    (c) => `  it('${c.cardCode} (${c.name}) enforces executable guard for [${c.keywords.join(', ')}]', () => {
    const card = cards.find((item) => item.cardCode === '${c.cardCode}');
    expect(card).toBeDefined();
    const guards = card!.effects.flatMap((e) => e.modifiers.filter((m) => m.kind === 'KEYWORD_GUARD'));
    expect(guards.length).toBeGreaterThanOrEqual(${c.keywords.length});
  });`
  )
  .join('\n\n')}

  it('guards replacement triggers against infinite loops (${replacementCards.length} cards)', () => {
    const replacements = cards.filter((c) => c.effects.some((e) => e.trigger === 'REPLACEMENT'));
    for (const card of replacements) {
      const res = executeDeclarativeEffects(card, 'REPLACEMENT', { turn: 4, clues: 18, deckSize: 20, maxLoopSteps: 12 });
      expect(res.appliedActions.length).toBeLessThanOrEqual(12);
    }
  });

  it('applies declarative cost-shift taxes (${costShiftCards.length} cards)', () => {
    const taxed = cards.filter((c) => c.effects.some((e) => e.modifiers.some((m) => m.kind === 'COST_SHIFT')));
    for (const card of taxed) {
      const res = executeDeclarativeEffects(card, 'STATIC', { turn: 3, clues: 6, deckSize: 25 });
      expect(res.taxApplied).toBeGreaterThan(0);
    }
  });
});
`;
}
