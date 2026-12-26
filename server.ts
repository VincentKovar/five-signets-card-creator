import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { getPresetConfig } from './src/data/presets';
import { CardDefinition, SystemPreset } from './src/types/cardDsl';
import { autoCompileKeywordEffects } from './src/engine/dslValidator';
import { generateValidatedCard } from './src/generators/cardGenerator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return {
      status: 403,
      message: 'API key was rejected. Please verify your Gemini API key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your billing tier in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: `Card synthesis failed: ${raw.slice(0, 240)}`,
  };
}

const VALID_PRESETS = new Set<SystemPreset>(['FIVE_SIGNETS', 'MTG', 'LORCANA', 'CUSTOM']);

const CARD_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          cardCode: { type: 'string', description: 'Code formatted [Rarity][Faction][Slot], e.g. CS08 or UL09' },
          houseOrColor: { type: 'string' },
          rarity: { type: 'string' },
          name: { type: 'string' },
          cost: { type: 'integer' },
          cardType: { type: 'string', enum: ['UNIT', 'ACTION', 'IMPRINT', 'RELIC'] },
          power: { type: 'integer' },
          toughness: { type: 'integer' },
          clueValue: { type: 'integer' },
          formats: { type: 'array', items: { type: 'string' } },
          keywords: { type: 'array', items: { type: 'string' } },
          rulesText: { type: 'string' },
          nwoComplexity: {
            type: 'object',
            properties: {
              comprehension: { type: 'integer' },
              board: { type: 'integer' },
              strategic: { type: 'integer' },
            },
            required: ['comprehension', 'board', 'strategic'],
          },
          topTierHooks: {
            type: 'array',
            items: { type: 'string', enum: ['BIG', 'EFFICIENT', 'FLAVORFUL', 'UNIQUE'] },
          },
          effects: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                trigger: {
                  type: 'string',
                  enum: ['ON_PLAY', 'ON_CRACK', 'ON_INTERCEPT', 'ON_TURN_START', 'REPLACEMENT', 'STATIC'],
                },
                conditions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      field: { type: 'string' },
                      op: { type: 'string', enum: ['eq', 'neq', 'gte', 'lte', 'in'] },
                      value: { type: 'string' },
                    },
                    required: ['field', 'op', 'value'],
                  },
                },
                duration: {
                  type: 'object',
                  properties: {
                    kind: {
                      type: 'string',
                      enum: ['INSTANT', 'UNTIL_END_OF_TURN', 'WHILE_SEALED', 'PERSISTENT'],
                    },
                  },
                  required: ['kind'],
                },
                modifiers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      kind: {
                        type: 'string',
                        enum: ['STAT', 'KEYWORD_GUARD', 'COST_SHIFT', 'TARGET_FILTER'],
                      },
                      keyword: { type: 'string' },
                      guard: { type: 'string' },
                      delta: { type: 'number' },
                    },
                    required: ['kind'],
                  },
                },
                actions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      type: { type: 'string' },
                      targetScope: {
                        type: 'string',
                        enum: ['SELF', 'ALLY', 'OPPONENT_AGENT', 'SEAL', 'BOARD'],
                      },
                      amount: { type: 'integer' },
                      keyword: { type: 'string' },
                    },
                    required: ['type', 'targetScope'],
                  },
                },
              },
              required: ['trigger', 'conditions', 'duration', 'modifiers', 'actions'],
            },
          },
        },
        required: [
          'cardCode',
          'houseOrColor',
          'rarity',
          'name',
          'cost',
          'cardType',
          'formats',
          'keywords',
          'effects',
          'nwoComplexity',
          'rulesText',
        ],
      },
    },
  },
  required: ['cards'],
};

const MECHANIC_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    summary: { type: 'string' },
    rarityTier: { type: 'string' },
    complexity: {
      type: 'object',
      properties: {
        comprehension: { type: 'integer' },
        board: { type: 'integer' },
        strategic: { type: 'integer' },
      },
      required: ['comprehension', 'board', 'strategic'],
    },
    knobbinessNote: { type: 'string' },
    testHookNotes: { type: 'string' },
    trigger: {
      type: 'string',
      enum: ['ON_PLAY', 'ON_CRACK', 'ON_INTERCEPT', 'ON_TURN_START', 'REPLACEMENT', 'STATIC'],
    },
    guardName: { type: 'string' },
    actionType: { type: 'string' },
    targetScope: { type: 'string', enum: ['SELF', 'ALLY', 'OPPONENT_AGENT', 'SEAL', 'BOARD'] },
    durationKind: {
      type: 'string',
      enum: ['INSTANT', 'UNTIL_END_OF_TURN', 'WHILE_SEALED', 'PERSISTENT'],
    },
    amount: { type: 'integer' },
  },
  required: [
    'name',
    'summary',
    'rarityTier',
    'complexity',
    'knobbinessNote',
    'testHookNotes',
    'trigger',
    'guardName',
    'actionType',
    'targetScope',
    'durationKind',
  ],
};

function clampComplexity(v: unknown): 1 | 2 | 3 {
  const n = Number(v);
  if (n <= 1) return 1;
  if (n >= 3) return 3;
  return 2;
}

app.post('/api/generate-cards', async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = req.body as {
      preset?: string;
      prompt?: string;
      count?: number;
      houseOrColor?: string;
      rarity?: string;
      cardType?: string;
      existingCodes?: string[];
    };

    const presetId: SystemPreset = VALID_PRESETS.has(body.preset as SystemPreset)
      ? (body.preset as SystemPreset)
      : 'FIVE_SIGNETS';
    const preset = getPresetConfig(presetId);
    const count = Math.min(6, Math.max(1, Number(body.count) || 1));
    const userPrompt = String(body.prompt || '').trim().slice(0, 600);
    if (!userPrompt) {
      res.status(400).json({ error: 'Please provide a card design prompt.' });
      return;
    }

    const existingCodes = Array.isArray(body.existingCodes) ? body.existingCodes.slice(0, 60) : [];
    const factionHint = body.houseOrColor ? `Preferred faction/house: ${body.houseOrColor}.` : `Balance across: ${preset.factions.map((f) => f.id).join(', ')}.`;
    const rarityHint = body.rarity ? `Preferred rarity code: ${body.rarity}.` : `Valid rarity codes: ${preset.rarities.map((r) => r.code).join(', ')}.`;
    const typeHint = body.cardType && body.cardType !== 'ANY' ? `Preferred cardType: ${body.cardType}.` : 'Use a mix of UNIT, ACTION, IMPRINT, RELIC.';

    const systemInstruction = `You are a senior TCG set designer following Mark Rosewater's Nuts & Bolts framework and New World Order (NWO) guidelines.
Game system: ${preset.label} (Resource: ${preset.resourceName}, Win Condition: ${preset.winConditionLabel} ${preset.winTarget}).
Valid catalog keywords: ${preset.keywords.map((k) => `${k.name} (${k.description})`).join('; ')}.
Valid formats: ${preset.formats.join(', ')}.
Rules:
1. Return strictly declarative JSON conforming to the schema. Never include JavaScript code, eval, or function strings.
2. Card codes must follow [Rarity][FactionInitial][SlotNumber] (e.g. CS09, UL12) and avoid colliding with existing codes: ${existingCodes.join(', ') || 'none'}.
3. Every keyword listed in keywords[] MUST have a corresponding entry in effects[] containing a KEYWORD_GUARD modifier (with keyword and guard strings) and a matching action. Never return empty effects[] if keywords[] is non-empty.
4. Keep Commons low complexity (comprehension+board+strategic <= 5, peak <= 2, max 1 keyword).
5. Give Rares/Mythics at least one topTierHooks entry (BIG, EFFICIENT, FLAVORFUL, or UNIQUE).
6. Balance cost and stats fairly (${preset.powerWeights.baseAtCost0} + cost * ${preset.powerWeights.budgetPerCost}).`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Generate exactly ${count} card(s) for ${preset.label}. ${factionHint} ${rarityHint} ${typeHint}\nDesign brief: ${userPrompt}`,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CARD_BATCH_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response received from Gemini API.' });
      return;
    }

    const parsed = JSON.parse(rawText) as { cards?: Array<Record<string, unknown>> };
    const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];

    const usedCodes = new Set(existingCodes);
    const normalized: CardDefinition[] = rawCards.map((rc, idx) => {
      const rarityCode = String(rc.rarity || preset.rarities[0].code).toUpperCase().slice(0, 1);
      const faction =
        preset.factions.find((f) => f.id === String(rc.houseOrColor || '').toUpperCase()) ??
        preset.factions[0];

      let code = String(rc.cardCode || `${rarityCode}${faction.code}${90 + idx}`).toUpperCase().replace(/[^A-Z0-9]/g, '');
      let bump = 1;
      while (usedCodes.has(code)) {
        code = `${rarityCode}${faction.code}${String(50 + idx + bump).padStart(2, '0')}`;
        bump++;
      }
      usedCodes.add(code);

      const cardType = (['UNIT', 'ACTION', 'IMPRINT', 'RELIC'].includes(String(rc.cardType))
        ? String(rc.cardType)
        : 'UNIT') as CardDefinition['cardType'];

      const rawEffects = Array.isArray(rc.effects) ? (rc.effects as Array<Record<string, unknown>>) : [];
      const mappedEffects: CardDefinition['effects'] = rawEffects.map((ef) => {
        const mods = Array.isArray(ef.modifiers) ? (ef.modifiers as Array<Record<string, unknown>>) : [];
        return {
          trigger: (preset.triggers.includes(ef.trigger as CardDefinition['effects'][0]['trigger'])
            ? ef.trigger
            : 'ON_PLAY') as CardDefinition['effects'][0]['trigger'],
          conditions: Array.isArray(ef.conditions)
            ? (ef.conditions as Array<Record<string, unknown>>).map((c) => ({
                field: String(c.field || 'self.inPlay'),
                op: (['eq', 'neq', 'gte', 'lte', 'in'].includes(String(c.op)) ? String(c.op) : 'eq') as 'eq' | 'neq' | 'gte' | 'lte' | 'in',
                value: c.value === 'true' ? true : c.value === 'false' ? false : Number.isFinite(Number(c.value)) && String(c.value).trim() !== '' ? Number(c.value) : String(c.value ?? 'true'),
              }))
            : [],
          duration: {
            kind: (['INSTANT', 'UNTIL_END_OF_TURN', 'WHILE_SEALED', 'PERSISTENT'].includes(
              String((ef.duration as Record<string, unknown>)?.kind)
            )
              ? String((ef.duration as Record<string, unknown>).kind)
              : 'INSTANT') as 'INSTANT' | 'UNTIL_END_OF_TURN' | 'WHILE_SEALED' | 'PERSISTENT',
          },
          modifiers: mods.map((m) => {
            const payload: Record<string, string | number | boolean> = {};
            if (typeof m.keyword === 'string' && m.keyword) payload.keyword = m.keyword;
            if (typeof m.guard === 'string' && m.guard) payload.guard = m.guard;
            if (typeof m.delta === 'number') payload.delta = m.delta;
            return {
              kind: (['STAT', 'KEYWORD_GUARD', 'COST_SHIFT', 'TARGET_FILTER'].includes(String(m.kind))
                ? String(m.kind)
                : 'KEYWORD_GUARD') as 'STAT' | 'KEYWORD_GUARD' | 'COST_SHIFT' | 'TARGET_FILTER',
              payload,
            };
          }),
          actions: Array.isArray(ef.actions)
            ? (ef.actions as Array<Record<string, unknown>>).map((a) => ({
                type: String(a.type || 'GAIN_CLUES'),
                targetScope: (['SELF', 'ALLY', 'OPPONENT_AGENT', 'SEAL', 'BOARD'].includes(String(a.targetScope))
                  ? String(a.targetScope)
                  : 'SELF') as 'SELF' | 'ALLY' | 'OPPONENT_AGENT' | 'SEAL' | 'BOARD',
                amount: typeof a.amount === 'number' ? a.amount : undefined,
                keyword: typeof a.keyword === 'string' && a.keyword ? a.keyword : undefined,
              }))
            : [],
        };
      });

      const nwoRaw = (rc.nwoComplexity as Record<string, unknown>) || {};
      const card: CardDefinition = {
        id: `ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        cardCode: code,
        statusCode: 'ACTIVE',
        preset: presetId,
        houseOrColor: faction.id,
        rarity: rarityCode,
        name: String(rc.name || `Draft Card ${idx + 1}`).slice(0, 64),
        cost: Math.max(0, Math.min(10, Number(rc.cost) || 2)),
        cardType,
        power: cardType === 'UNIT' ? Math.max(0, Math.min(12, Number(rc.power) || 2)) : undefined,
        toughness: cardType === 'UNIT' ? Math.max(1, Math.min(12, Number(rc.toughness) || 2)) : undefined,
        clueValue: typeof rc.clueValue === 'number' && rc.clueValue > 0 ? Math.min(4, rc.clueValue) : undefined,
        formats:
          Array.isArray(rc.formats) && rc.formats.length > 0
            ? (rc.formats as string[]).filter((f) => preset.formats.includes(f)).slice(0, 4)
            : [preset.formats[0]],
        engineVersion: preset.engineVersion,
        cardCatalogHash: 'pending-hash',
        keywords: Array.isArray(rc.keywords) ? (rc.keywords as string[]).slice(0, 4) : [],
        effects: mappedEffects,
        nwoComplexity: {
          comprehension: clampComplexity(nwoRaw.comprehension),
          board: clampComplexity(nwoRaw.board),
          strategic: clampComplexity(nwoRaw.strategic),
        },
        topTierHooks: Array.isArray(rc.topTierHooks)
          ? (rc.topTierHooks as CardDefinition['topTierHooks'])
          : undefined,
        rulesText: String(rc.rulesText || '').slice(0, 280),
      };

      if (card.formats.length === 0) card.formats = [preset.formats[0]];
      // Ensure keyword parity compiles cleanly
      return autoCompileKeywordEffects(card, preset);
    });

    res.json({ cards: normalized });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/generate-mechanic', async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = req.body as { preset?: string; prompt?: string };
    const presetId: SystemPreset = VALID_PRESETS.has(body.preset as SystemPreset)
      ? (body.preset as SystemPreset)
      : 'FIVE_SIGNETS';
    const preset = getPresetConfig(presetId);
    const userPrompt = String(body.prompt || '').trim().slice(0, 500);
    if (!userPrompt) {
      res.status(400).json({ error: 'Please describe the mechanic theme or design goal.' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Design one "knobby" (tunable across costs, rarities, and factions) mechanic for ${preset.label} (Resource: ${preset.resourceName}, Win Condition: ${preset.winConditionLabel}).
Design brief: ${userPrompt}`,
      system_instruction:
        'You are a lead TCG systems designer following Mark Rosewater\'s Nuts & Bolts framework. Invent mechanics with clear knobs, NWO complexity ratings (1-3), rarity band, deterministic DSL trigger/guard/action names, and concrete edge-case test hook notes.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MECHANIC_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Empty response received from Gemini API.' });
      return;
    }

    const data = JSON.parse(rawText) as Record<string, unknown>;
    const comp = (data.complexity as Record<string, unknown>) || {};
    const mechanic = {
      id: `mech-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      preset: presetId,
      name: String(data.name || 'Unnamed Mechanic').slice(0, 48),
      summary: String(data.summary || ''),
      rarityTier: String(data.rarityTier || 'U').toUpperCase().slice(0, 1),
      complexity: {
        comprehension: clampComplexity(comp.comprehension),
        board: clampComplexity(comp.board),
        strategic: clampComplexity(comp.strategic),
      },
      knobbinessNote: String(data.knobbinessNote || ''),
      testHookNotes: String(data.testHookNotes || ''),
      dslTemplate: {
        trigger: String(data.trigger || 'ON_PLAY'),
        conditions: [{ field: 'self.inPlay', op: 'eq', value: true }],
        duration: { kind: String(data.durationKind || 'INSTANT') },
        modifiers: [
          {
            kind: 'KEYWORD_GUARD',
            payload: {
              keyword: String(data.name || 'Mechanic'),
              guard: String(data.guardName || 'MECHANIC_HOOK'),
            },
          },
        ],
        actions: [
          {
            type: String(data.actionType || 'APPLY_MECHANIC'),
            targetScope: String(data.targetScope || 'SELF'),
            amount: typeof data.amount === 'number' ? data.amount : 1,
            keyword: String(data.name || 'Mechanic'),
          },
        ],
      },
      createdAt: new Date().toISOString(),
    };

    res.json({ mechanic });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/test-generate-card', async (req: Request, res: Response) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const body = req.body as {
      brief?: string;
      engineVersion?: string;
      houseOrColor?: string;
      rarity?: string;
    };

    const brief = String(body.brief || '').trim().slice(0, 600);
    if (!brief) {
      res.status(400).json({ error: 'Please provide a brief for the test card.' });
      return;
    }

    const engineVersion = String(body.engineVersion || '2.4.0').trim().slice(0, 32);
    const houseOrColor = body.houseOrColor ? String(body.houseOrColor).trim().toUpperCase().slice(0, 32) : undefined;
    const rarity = body.rarity ? String(body.rarity).trim().toUpperCase().slice(0, 32) : undefined;

    const result = await generateValidatedCard({
      apiKey,
      brief,
      engineVersion,
      houseOrColor,
      rarity,
    });

    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'signets-and-bolts-studio' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Signets & Bolts Studio listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
