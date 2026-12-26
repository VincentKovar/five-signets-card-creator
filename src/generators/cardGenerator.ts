import { GoogleGenAI } from '@google/genai';
import { CARD_DEFINITION_RESPONSE_SCHEMA } from '../schemas/cardResponseSchema';
import type {
  CardDefinition,
  DslCondition,
  DslEffect,
  ValidationIssue,
} from '../types/cardDsl';
import { validateCard } from '../validators/cardValidator';

export interface GenerateCardOptions {
  apiKey?: string;
  model?: string;
  brief: string;
  engineVersion: string;
  cardCatalogHash?: string;
  houseOrColor?: string;
  rarity?: string;
}

export interface GenerateCardResult {
  card: CardDefinition;
  issues: ValidationIssue[];
  attempts: number;
  retried: boolean;
  valid: boolean;
}

function parseConditionValue(raw: unknown): DslCondition['value'] {
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  if (typeof raw === 'boolean' || typeof raw === 'number') {
    return raw;
  }
  if (typeof raw !== 'string') {
    return String(raw ?? '');
  }

  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;

  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(String);
      }
      if (
        typeof parsed === 'string' ||
        typeof parsed === 'number' ||
        typeof parsed === 'boolean'
      ) {
        return parsed;
      }
    } catch {
      // Fall back to raw string if the model emitted non-JSON text
    }
  }

  const numeric = Number(trimmed);
  if (trimmed !== '' && Number.isFinite(numeric)) {
    return numeric;
  }

  return trimmed;
}

function normalizeGeneratedCard(
  rawCard: CardDefinition,
  defaults: Pick<GenerateCardOptions, 'engineVersion' | 'cardCatalogHash' | 'houseOrColor' | 'rarity'>
): CardDefinition {
  const effects: DslEffect[] = (rawCard.effects ?? []).map((effect) => ({
    ...effect,
    conditions: (effect.conditions ?? []).map((cond) => ({
      ...cond,
      value: parseConditionValue(cond.value),
    })),
    modifiers: effect.modifiers ?? [],
    actions: effect.actions ?? [],
  }));

  return {
    ...rawCard,
    houseOrColor: rawCard.houseOrColor || defaults.houseOrColor || 'SOLIS',
    rarity: rawCard.rarity || defaults.rarity || 'COMMON',
    engineVersion: rawCard.engineVersion || defaults.engineVersion,
    cardCatalogHash:
      rawCard.cardCatalogHash || defaults.cardCatalogHash || 'sha256:pending',
    keywords: rawCard.keywords ?? [],
    formats: rawCard.formats ?? [],
    effects,
  };
}

function formatErrorFeedback(issues: ValidationIssue[]): string {
  return issues
    .filter((i) => i.severity === 'ERROR')
    .map((i) => `- [${i.rule}] ${i.message}`)
    .join('\n');
}

/**
 * Generates a CardDefinition via Gemini structured output, validates it with
 * validateCard(), and performs at most one retry with error feedback if blocking
 * errors are present.
 */
export async function generateValidatedCard(
  options: GenerateCardOptions
): Promise<GenerateCardResult> {
  const ai = new GoogleGenAI({
    ...(options.apiKey ? { apiKey: options.apiKey } : {}),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const model = options.model ?? 'gemini-2.5-flash';

  const systemInstruction = [
    'You are a Five Signets card architect using Mark Rosewater Nuts & Bolts rules.',
    'Return ONLY valid JSON matching the schema.',
    'Never emit empty effects or unbacked keywords: every keyword in keywords[] must have a matching modifier or action inside effects[].',
    'For ACTIVE COMMON cards, keep nwoComplexity within comprehension <= 1, board <= 1, strategic <= 2.',
    'Always populate engineVersion and formats.',
  ].join(' ');

  const basePrompt = [
    `Design brief: ${options.brief}`,
    `Required engineVersion: ${options.engineVersion}`,
    options.houseOrColor ? `Target House/Color: ${options.houseOrColor}` : '',
    options.rarity ? `Target Rarity: ${options.rarity}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let prompt = basePrompt;
  let attempts = 0;
  let lastCard!: CardDefinition;
  let lastIssues: ValidationIssue[] = [];

  const maxAttempts = 2; // Initial attempt + 1 retry

  while (attempts < maxAttempts) {
    attempts += 1;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: CARD_DEFINITION_RESPONSE_SCHEMA,
        temperature: attempts === 1 ? 0.6 : 0.3,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('Gemini returned an empty response body for CardDefinition.');
    }

    const parsed = JSON.parse(text) as CardDefinition;
    const card = normalizeGeneratedCard(parsed, options);
    const issues = validateCard(card);

    lastCard = card;
    lastIssues = issues;

    const hasBlockingError = issues.some((i) => i.severity === 'ERROR');
    if (!hasBlockingError) {
      break;
    }

    if (attempts < maxAttempts) {
      prompt = [
        basePrompt,
        '',
        'Your previous JSON failed validateCard() with these blocking errors:',
        formatErrorFeedback(issues),
        'Regenerate the complete CardDefinition JSON fixing every error above while preserving keyword parity and NWO limits.',
      ].join('\n');
    }
  }

  return {
    card: lastCard,
    issues: lastIssues,
    attempts,
    retried: attempts > 1,
    valid: !lastIssues.some((i) => i.severity === 'ERROR'),
  };
}
