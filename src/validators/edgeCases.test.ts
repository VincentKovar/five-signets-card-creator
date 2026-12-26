import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CardDefinition } from '../types/cardDsl';
import {
  computeCardCatalogHash,
  validateCard,
  validateCatalog,
} from './cardValidator';

function makeBaseCard(overrides: Partial<CardDefinition> = {}): CardDefinition {
  return {
    id: 'card-solis-01',
    cardCode: 'CS01',
    statusCode: 'ACTIVE',
    preset: 'FIVE_SIGNETS',
    houseOrColor: 'SOLIS',
    rarity: 'COMMON',
    name: 'Sunlit Warden',
    cost: 2,
    cardType: 'UNIT',
    power: 2,
    toughness: 2,
    clueValue: 1,
    formats: ['STARTER', 'ARENA_STANDARD'],
    engineVersion: '0.3.0',
    cardCatalogHash: 'sha256:pending',
    keywords: [],
    effects: [
      {
        trigger: 'ON_PLAY',
        conditions: [],
        duration: { kind: 'INSTANT' },
        modifiers: [],
        actions: [{ type: 'GAIN_CLUE', targetScope: 'SELF', amount: 1 }],
      },
    ],
    nwoComplexity: { comprehension: 1, board: 1, strategic: 1 },
    ...overrides,
  };
}

describe('Five Signets cardValidator edge cases', () => {
  it('blocks empty keyword effects when keywords are declared', () => {
    const card = makeBaseCard({
      keywords: ['WARD', 'RUSH'],
      effects: [
        {
          trigger: 'ON_PLAY',
          conditions: [],
          duration: { kind: 'INSTANT' },
          modifiers: [],
          actions: [],
        },
      ],
    });

    const issues = validateCard(card);
    assert.ok(
      issues.some((i) => i.code === 'EMPTY_KEYWORD_EFFECTS' && i.severity === 'ERROR'),
      'Expected EMPTY_KEYWORD_EFFECTS error'
    );
  });

  it('flags missing keyword parity for catalog keywords without matching modifiers or actions', () => {
    const card = makeBaseCard({
      keywords: ['CLUE_LOCK'],
      effects: [
        {
          trigger: 'ON_TURN_START',
          conditions: [],
          duration: { kind: 'PERSISTENT' },
          modifiers: [],
          actions: [{ type: 'DRAW_CARD', targetScope: 'SELF', amount: 1 }],
        },
      ],
    });

    const issues = validateCard(card);
    assert.ok(
      issues.some((i) => i.code === 'MISSING_KEYWORD_PARITY' && i.severity === 'ERROR'),
      'Expected MISSING_KEYWORD_PARITY error for CLUE_LOCK'
    );
  });

  it('passes keyword parity when effect binds keyword in modifiers or actions', () => {
    const card = makeBaseCard({
      keywords: ['WARD'],
      effects: [
        {
          trigger: 'STATIC',
          conditions: [],
          duration: { kind: 'PERSISTENT' },
          modifiers: [
            { kind: 'KEYWORD_GUARD', payload: { keyword: 'WARD', active: true } },
          ],
          actions: [],
        },
      ],
    });

    const issues = validateCard(card);
    assert.equal(
      issues.filter((i) => i.severity === 'ERROR').length,
      0,
      'Expected zero blocking errors when WARD is bound'
    );
  });

  it('enforces NWO complexity limits on ACTIVE Common cards', () => {
    const overComplexCommon = makeBaseCard({
      rarity: 'COMMON',
      statusCode: 'ACTIVE',
      nwoComplexity: { comprehension: 2, board: 2, strategic: 3 },
    });

    const issues = validateCard(overComplexCommon);
    assert.ok(
      issues.some((i) => i.code === 'NWO_COMMON_EXCEEDED' && i.severity === 'ERROR'),
      'Expected NWO_COMMON_EXCEEDED error for over-complex Common'
    );

    const cutReserveCard = makeBaseCard({
      cardCode: 'CS99',
      rarity: 'COMMON',
      statusCode: 'CUT_99',
      nwoComplexity: { comprehension: 3, board: 3, strategic: 3 },
    });

    const cutIssues = validateCard(cutReserveCard);
    assert.equal(
      cutIssues.some((i) => i.code === 'NWO_COMMON_EXCEEDED'),
      false,
      'CUT_99 reserve cards should not trigger ACTIVE Common NWO error'
    );
  });

  it('computes deterministic cardCatalogHash regardless of order or prior hash values', async () => {
    const cardA = makeBaseCard({
      id: 'a',
      cardCode: 'CS01',
      cardCatalogHash: 'sha256:stale-1',
    });
    const cardB = makeBaseCard({
      id: 'b',
      cardCode: 'UL02',
      houseOrColor: 'LANTERN',
      rarity: 'UNCOMMON',
      nwoComplexity: { comprehension: 2, board: 1, strategic: 2 },
      cardCatalogHash: 'sha256:stale-2',
    });

    const hashOrder1 = await computeCardCatalogHash([cardA, cardB]);
    const hashOrder2 = await computeCardCatalogHash([cardB, cardA]);

    assert.match(hashOrder1, /^sha256:[0-9a-f]{64}$/);
    assert.equal(hashOrder1, hashOrder2, 'Catalog hash must be order-independent');

    const report = await validateCatalog([cardA, cardB]);
    assert.equal(report.cardCatalogHash, hashOrder1);
    assert.equal(report.valid, true);

    const mutatedCardB: CardDefinition = { ...cardB, cost: cardB.cost + 1 };
    const hashMutated = await computeCardCatalogHash([cardA, mutatedCardB]);
    assert.notEqual(hashMutated, hashOrder1, 'Changing cost must change catalog hash');
  });
});
