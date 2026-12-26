import { Type, type Schema } from '@google/genai';

/**
 * Gemini structured output responseSchema matching CardDefinition in src/types/cardDsl.ts.
 * Pass this under `config: { responseMimeType: 'application/json', responseSchema: CARD_DEFINITION_RESPONSE_SCHEMA }`.
 */
export const CARD_DEFINITION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    'id',
    'cardCode',
    'statusCode',
    'preset',
    'houseOrColor',
    'rarity',
    'name',
    'cost',
    'cardType',
    'formats',
    'engineVersion',
    'cardCatalogHash',
    'keywords',
    'effects',
    'nwoComplexity',
  ],
  properties: {
    id: { type: Type.STRING },
    cardCode: { type: Type.STRING },
    statusCode: {
      type: Type.STRING,
      enum: ['ACTIVE', 'NOTE_00', 'CANDIDATE_88', 'CUT_99'],
    },
    preset: {
      type: Type.STRING,
      enum: ['FIVE_SIGNETS', 'MTG', 'LORCANA', 'CUSTOM'],
    },
    houseOrColor: { type: Type.STRING },
    rarity: { type: Type.STRING },
    name: { type: Type.STRING },
    cost: { type: Type.NUMBER },
    cardType: {
      type: Type.STRING,
      enum: ['UNIT', 'ACTION', 'IMPRINT', 'RELIC'],
    },
    power: { type: Type.NUMBER },
    toughness: { type: Type.NUMBER },
    clueValue: { type: Type.NUMBER },
    formats: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    engineVersion: { type: Type.STRING },
    cardCatalogHash: { type: Type.STRING },
    keywords: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
        enum: [
          'WARD',
          'EVASIVE',
          'RUSH',
          'SENTINEL',
          'CIPHER_SHIFT',
          'RESONANCE',
          'CLUE_LOCK',
        ],
      },
    },
    effects: {
      type: Type.ARRAY,
      minItems: '1',
      items: {
        type: Type.OBJECT,
        required: ['trigger', 'conditions', 'duration', 'modifiers', 'actions'],
        properties: {
          trigger: {
            type: Type.STRING,
            enum: [
              'ON_PLAY',
              'ON_CRACK',
              'ON_INTERCEPT',
              'ON_TURN_START',
              'REPLACEMENT',
              'STATIC',
            ],
          },
          conditions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['field', 'op', 'value'],
              properties: {
                field: { type: Type.STRING },
                op: {
                  type: Type.STRING,
                  enum: ['eq', 'neq', 'gte', 'lte', 'in'],
                },
                value: {
                  type: Type.STRING,
                  description:
                    'JSON-encoded scalar or string[] value (e.g., "true", "2", "[\\"SOLIS\\"]").',
                },
              },
            },
          },
          duration: {
            type: Type.OBJECT,
            required: ['kind'],
            properties: {
              kind: {
                type: Type.STRING,
                enum: [
                  'INSTANT',
                  'UNTIL_END_OF_TURN',
                  'WHILE_SEALED',
                  'PERSISTENT',
                ],
              },
            },
          },
          modifiers: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['kind', 'payload'],
              properties: {
                kind: {
                  type: Type.STRING,
                  enum: [
                    'STAT',
                    'KEYWORD_GUARD',
                    'COST_SHIFT',
                    'TARGET_FILTER',
                  ],
                },
                payload: {
                  type: Type.OBJECT,
                  properties: {
                    keyword: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    stat: { type: Type.STRING },
                  },
                },
              },
            },
          },
          actions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['type', 'targetScope'],
              properties: {
                type: { type: Type.STRING },
                targetScope: {
                  type: Type.STRING,
                  enum: ['SELF', 'ALLY', 'OPPONENT_AGENT', 'SEAL', 'BOARD'],
                },
                amount: { type: Type.NUMBER },
                keyword: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
    nwoComplexity: {
      type: Type.OBJECT,
      required: ['comprehension', 'board', 'strategic'],
      properties: {
        comprehension: { type: Type.INTEGER },
        board: { type: Type.INTEGER },
        strategic: { type: Type.INTEGER },
      },
    },
    topTierHooks: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
        enum: ['BIG', 'EFFICIENT', 'FLAVORFUL', 'UNIQUE'],
      },
    },
  },
};

export const CARD_BATCH_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ['cards'],
  properties: {
    cards: {
      type: Type.ARRAY,
      items: CARD_DEFINITION_RESPONSE_SCHEMA,
    },
  },
};
