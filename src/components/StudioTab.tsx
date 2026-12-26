import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FlaskConical, Loader2, Plus, Sparkles, Trash2, Wrench, X } from 'lucide-react';
import { CardDefinition, DevStatusCode, MechanicDef, PresetConfig, TriggerKind, ValidationIssue } from '../types/cardDsl';
import { autoCompileKeywordEffects, validateCard } from '../engine/dslValidator';
import { normalizeRarityCode } from '../engine/normalize';
import { HouseMark } from './HouseMark';

interface TestGenResult {
  card: CardDefinition;
  issues: ValidationIssue[];
  attempts: number;
  retried: boolean;
  valid: boolean;
}

const TEST_HOUSES = ['SOLIS', 'LANTERN', 'VERDANT', 'CAIRN', 'ANVIL'] as const;
const TEST_RARITIES = ['COMMON', 'UNCOMMON', 'RARE'] as const;

interface StudioTabProps {
  cards: CardDefinition[];
  preset: PresetConfig;
  mechanics: MechanicDef[];
  onAddCards: (newCards: CardDefinition[], sourceLabel: string) => void;
  onAddMechanic: (mech: MechanicDef) => void;
  onDeleteMechanic: (id: string) => void;
}

export function StudioTab({
  cards,
  preset,
  mechanics,
  onAddCards,
  onAddMechanic,
  onDeleteMechanic,
}: StudioTabProps) {
  const [subMode, setSubMode] = useState<'FORGE' | 'MECHANICS'>('FORGE');

  // Gemini generation state
  const [prompt, setPrompt] = useState('A 3-cost House Lantern Evasive scout that shifts a card beneath a Seal and rewards clever sequencing.');
  const [batchCount, setBatchCount] = useState(2);
  const [genHouse, setGenHouse] = useState<string>('ANY');
  const [genRarity, setGenRarity] = useState<string>('ANY');
  const [genType, setGenType] = useState<string>('ANY');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [stagedCards, setStagedCards] = useState<CardDefinition[]>([]);

  // Manual builder state
  const [manualName, setManualName] = useState('');
  const [manualHouse, setManualHouse] = useState(preset.factions[0].id);
  const [manualRarity, setManualRarity] = useState(preset.rarities[0].code);
  const [manualType, setManualType] = useState<CardDefinition['cardType']>('UNIT');
  const [manualCost, setManualCost] = useState(3);
  const [manualPower, setManualPower] = useState(2);
  const [manualToughness, setManualToughness] = useState(3);
  const [manualClues, setManualClues] = useState(1);
  const [manualKeywords, setManualKeywords] = useState<string[]>([]);
  const [manualNwo, setManualNwo] = useState<[1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3]>([1, 1, 1]);
  const [manualHooks, setManualHooks] = useState<Array<'BIG' | 'EFFICIENT' | 'FLAVORFUL' | 'UNIQUE'>>([]);

  // Mechanic Lab state
  const [mechPrompt, setMechPrompt] = useState('A defensive keyword that turns spent Wax Seals into intercept value without stalling games.');
  const [mechGenerating, setMechGenerating] = useState(false);
  const [mechError, setMechError] = useState<string | null>(null);
  const [manualMechName, setManualMechName] = useState('');
  const [manualMechSummary, setManualMechSummary] = useState('');
  const [manualMechTrigger, setManualMechTrigger] = useState<TriggerKind>('ON_CRACK');
  const [manualMechTestNote, setManualMechTestNote] = useState('');

  // Test Generate Card bar state (backed by generateValidatedCard on server)
  const [testHouse, setTestHouse] = useState<string>('SOLIS');
  const [testRarity, setTestRarity] = useState<string>('COMMON');
  const [testBrief, setTestBrief] = useState('A 2-cost Solis Ward agent that protects early clues.');
  const [testRunning, setTestRunning] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<TestGenResult | null>(null);

  useEffect(() => {
    setManualHouse(preset.factions[0].id);
    setManualRarity(preset.rarities[0].code);
    setManualKeywords([]);
    setGenHouse('ANY');
    setGenRarity('ANY');
    setStagedCards([]);
  }, [preset.id, preset.factions, preset.rarities]);

  const handleTestGenerateCard = async () => {
    setTestRunning(true);
    setTestError(null);
    setTestResult(null);
    try {
      const response = await fetch('/api/test-generate-card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: testBrief,
          engineVersion: preset.engineVersion,
          houseOrColor: testHouse,
          rarity: testRarity,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setTestError(data?.error || `Request failed (${response.status}).`);
        return;
      }
      if (!data || !data.card) {
        setTestError('Generator returned an unexpected payload without a card object.');
        return;
      }
      setTestResult(data as TestGenResult);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Unexpected runtime error calling generator.');
    } finally {
      setTestRunning(false);
    }
  };

  const handleCommitTestCard = (targetStatus: DevStatusCode) => {
    if (!testResult) return;
    if (targetStatus === 'ACTIVE' && !testResult.valid) return;
    const existingIds = new Set(cards.map((c) => c.id));
    const uniqueId = existingIds.has(testResult.card.id)
      ? `${testResult.card.id}-${Date.now().toString(36)}`
      : testResult.card.id;

    // Prevent DUPLICATE_CODE errors when generated cards reuse a starter slot code (e.g. CS01)
    const existingCodes = new Set(cards.map((c) => c.cardCode.toUpperCase()));
    let nextCode = (testResult.card.cardCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!nextCode || existingCodes.has(nextCode)) {
      const rarityCode = normalizeRarityCode(testResult.card.rarity || 'C').slice(0, 1) || 'C';
      const factionMeta = preset.factions.find((f) => f.id === testResult.card.houseOrColor) ?? preset.factions[0];
      let slot = Math.max(1, cards.length + 1);
      nextCode = `${rarityCode}${factionMeta.code}${String(slot).padStart(2, '0')}`;
      while (existingCodes.has(nextCode)) {
        slot++;
        nextCode = `${rarityCode}${factionMeta.code}${String(slot).padStart(2, '0')}`;
      }
    }

    const codeChanged = nextCode !== testResult.card.cardCode;
    const cardToAdd: CardDefinition = {
      ...testResult.card,
      id: uniqueId,
      cardCode: nextCode,
      statusCode: targetStatus,
    };
    const label =
      targetStatus === 'ACTIVE'
        ? `Add tested card ${cardToAdd.cardCode}${codeChanged ? ` (reassigned from ${testResult.card.cardCode})` : ''}`
        : `Send ${cardToAdd.cardCode} to ${targetStatus}`;
    onAddCards([cardToAdd], label);
    setTestResult(null);
  };

  const handleGenerateCards = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const response = await fetch('/api/generate-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preset: preset.id,
          prompt,
          count: batchCount,
          houseOrColor: genHouse === 'ANY' ? undefined : genHouse,
          rarity: genRarity === 'ANY' ? undefined : genRarity,
          cardType: genType === 'ANY' ? undefined : genType,
          existingCodes: cards.map((c) => c.cardCode),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setGenError(data.error || 'Failed to generate cards.');
        return;
      }
      setStagedCards(data.cards ?? []);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Network error calling generation endpoint.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCommitStaged = (subset?: CardDefinition[]) => {
    const toAdd = subset ?? stagedCards;
    if (toAdd.length === 0) return;
    onAddCards(toAdd, `Add ${toAdd.length} generated card${toAdd.length === 1 ? '' : 's'}`);
    if (!subset) {
      setStagedCards([]);
    } else {
      const ids = new Set(subset.map((s) => s.id));
      setStagedCards((prev) => prev.filter((c) => !ids.has(c.id)));
    }
  };

  const handleCompileStagedCard = (id: string) => {
    setStagedCards((prev) => prev.map((c) => (c.id === id ? autoCompileKeywordEffects(c, preset) : c)));
  };

  const handleManualAdd = () => {
    const faction = preset.factions.find((f) => f.id === manualHouse) ?? preset.factions[0];
    const used = new Set(cards.map((c) => c.cardCode));
    let slot = cards.length + 1;
    let code = `${manualRarity}${faction.code}${String(slot).padStart(2, '0')}`;
    while (used.has(code)) {
      slot++;
      code = `${manualRarity}${faction.code}${String(slot).padStart(2, '0')}`;
    }

    const baseCard: CardDefinition = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cardCode: code,
      statusCode: 'ACTIVE',
      preset: preset.id,
      houseOrColor: faction.id,
      rarity: manualRarity,
      name: manualName.trim() || `${faction.label} Draft Unit`,
      cost: manualCost,
      cardType: manualType,
      power: manualType === 'UNIT' ? manualPower : undefined,
      toughness: manualType === 'UNIT' ? manualToughness : undefined,
      clueValue: manualClues > 0 ? manualClues : undefined,
      formats: [preset.formats[0], preset.formats[1] ?? preset.formats[0]],
      engineVersion: preset.engineVersion,
      cardCatalogHash: 'pending-hash',
      keywords: manualKeywords,
      effects: [],
      nwoComplexity: { comprehension: manualNwo[0], board: manualNwo[1], strategic: manualNwo[2] },
      topTierHooks: manualHooks.length > 0 ? manualHooks : undefined,
      rulesText: manualKeywords.length > 0 ? `${manualKeywords.join(', ')}. Built in Card Forge.` : 'Vanilla baseline slot.',
    };

    const compiled = autoCompileKeywordEffects(baseCard, preset);
    if (compiled.effects.length === 0 && manualType !== 'UNIT') {
      compiled.effects.push({
        trigger: 'ON_PLAY',
        conditions: [{ field: 'controller.deckSize', op: 'gte', value: 1 }],
        duration: { kind: 'INSTANT' },
        modifiers: [],
        actions: [{ type: 'GAIN_CLUES', targetScope: 'SELF', amount: Math.max(1, manualClues) }],
      });
    }

    onAddCards([compiled], `Forge ${compiled.cardCode}`);
    setManualName('');
    setManualKeywords([]);
  };

  const handleGenerateMechanic = async () => {
    setMechGenerating(true);
    setMechError(null);
    try {
      const response = await fetch('/api/generate-mechanic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preset: preset.id, prompt: mechPrompt }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMechError(data.error || 'Failed to synthesize mechanic.');
        return;
      }
      if (data.mechanic) onAddMechanic(data.mechanic);
    } catch (err) {
      setMechError(err instanceof Error ? err.message : 'Network error calling mechanic endpoint.');
    } finally {
      setMechGenerating(false);
    }
  };

  const handleAddManualMechanic = () => {
    if (!manualMechName.trim()) return;
    onAddMechanic({
      id: `mech-${Date.now()}`,
      preset: preset.id,
      name: manualMechName.trim(),
      summary: manualMechSummary.trim() || 'Custom keyword hook for set testing.',
      rarityTier: 'U',
      complexity: { comprehension: 2, board: 2, strategic: 2 },
      knobbinessNote: 'Tunable across cost, trigger frequency, and target scope.',
      testHookNotes: manualMechTestNote.trim() || 'Verify deterministic cap prevents trigger loops.',
      dslTemplate: {
        trigger: manualMechTrigger,
        conditions: [{ field: 'self.inPlay', op: 'eq', value: true }],
        duration: { kind: 'INSTANT' },
        modifiers: [{ kind: 'KEYWORD_GUARD', payload: { keyword: manualMechName.trim(), guard: 'CUSTOM_MECHANIC' } }],
        actions: [{ type: 'APPLY_CUSTOM', targetScope: 'SELF', amount: 1, keyword: manualMechName.trim() }],
      },
      createdAt: new Date().toISOString(),
    });
    setManualMechName('');
    setManualMechSummary('');
    setManualMechTestNote('');
  };

  const manualPreviewIssues = validateCard(
    autoCompileKeywordEffects(
      {
        id: 'preview',
        cardCode: 'PRV00',
        statusCode: 'ACTIVE',
        preset: preset.id,
        houseOrColor: manualHouse,
        rarity: manualRarity,
        name: manualName || 'Preview',
        cost: manualCost,
        cardType: manualType,
        power: manualPower,
        toughness: manualToughness,
        formats: [preset.formats[0]],
        engineVersion: preset.engineVersion,
        cardCatalogHash: 'preview',
        keywords: manualKeywords,
        effects: [],
        nwoComplexity: { comprehension: manualNwo[0], board: manualNwo[1], strategic: manualNwo[2] },
        topTierHooks: manualHooks,
      },
      preset
    ),
    preset
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Card &amp; Mechanic Studio
          </h1>
          <p className="mt-1 text-sm text-[#8B98AC]">
            Draft strictly declarative cards with live keyword parity checks, NWO validation, and structured AI synthesis.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-[#232B3A] bg-[#11161F] p-1">
          <button
            type="button"
            onClick={() => setSubMode('FORGE')}
            className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'FORGE' ? 'bg-[#D4A14A] text-[#0B0E14]' : 'text-[#8B98AC] hover:text-[#F1F5F9]'
            }`}
          >
            Card Forge
          </button>
          <button
            type="button"
            onClick={() => setSubMode('MECHANICS')}
            className={`rounded px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'MECHANICS' ? 'bg-[#D4A14A] text-[#0B0E14]' : 'text-[#8B98AC] hover:text-[#F1F5F9]'
            }`}
          >
            Mechanic Lab ({mechanics.filter((m) => m.preset === preset.id).length})
          </button>
        </div>
      </div>

      {/* Compact Test Generate Card Bar (wired to generateValidatedCard via /api/test-generate-card) */}
      <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#CBD5E1] shrink-0">
            <FlaskConical className="h-3.5 w-3.5 text-[#D4A14A]" />
            <span>Validator Test Harness</span>
          </div>

          <select
            aria-label="Test card house"
            value={testHouse}
            onChange={(e) => setTestHouse(e.target.value)}
            disabled={testRunning}
            className="rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none disabled:opacity-50"
          >
            {TEST_HOUSES.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>

          <select
            aria-label="Test card rarity"
            value={testRarity}
            onChange={(e) => setTestRarity(e.target.value)}
            disabled={testRunning}
            className="rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none disabled:opacity-50"
          >
            {TEST_RARITIES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Test card design brief"
            value={testBrief}
            onChange={(e) => setTestBrief(e.target.value)}
            disabled={testRunning}
            placeholder="Brief (e.g. Solis Ward agent)..."
            className="min-w-[220px] flex-1 rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none disabled:opacity-50"
          />

          <button
            type="button"
            onClick={handleTestGenerateCard}
            disabled={testRunning || !testBrief.trim()}
            className="flex items-center gap-1.5 rounded-md bg-[#D4A14A] px-3.5 py-1.5 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {testRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
            {testRunning ? 'Testing...' : 'Test Generate Card'}
          </button>

          {testResult && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium whitespace-nowrap shrink-0 ${
                testResult.valid
                  ? 'border-[#224432] bg-[#0E1E17] text-[#86EFAC]'
                  : 'border-[#7F1D1D] bg-[#241315] text-[#FCA5A5]'
              }`}
            >
              {testResult.valid ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              <span>
                {testResult.valid ? 'VALID' : 'INVALID'}
                {' · '}
                {testResult.retried ? 'retried' : 'first pass'}
                {' · '}
                {testResult.attempts} attempt{testResult.attempts === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        {testError && (
          <div className="mt-3 flex items-start justify-between gap-3 rounded-md border border-[#7F1D1D] bg-[#241315] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{testError}</span>
            </div>
            <button
              type="button"
              onClick={() => setTestError(null)}
              className="text-[#FCA5A5]/70 hover:text-[#FCA5A5]"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {testResult && (
          <div className="mt-4 space-y-4 border-t border-[#1A2230] pt-4">
            {/* Validation Issues */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-medium text-[#CBD5E1]">
                  Validation Issues ({testResult.issues.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setTestResult(null)}
                  className="text-xs text-[#64748B] hover:text-[#CBD5E1]"
                >
                  Clear Result
                </button>
              </div>
              {testResult.issues.length === 0 ? (
                <div className="flex items-center gap-2 rounded-md border border-[#224432] bg-[#0B0E14] px-3 py-2 text-xs text-[#86EFAC]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>No NWO, required field, or keyword parity issues detected.</span>
                </div>
              ) : (
                <ul className="space-y-1.5 rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 text-xs">
                  {testResult.issues.map((iss, idx) => (
                    <li key={`${iss.rule}-${idx}`} className="flex items-start gap-2.5">
                      <span
                        className={`shrink-0 font-mono text-[11px] font-semibold ${
                          iss.severity === 'ERROR' ? 'text-[#F87171]' : 'text-[#FBBF24]'
                        }`}
                      >
                        {iss.severity}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#D4A14A]">
                        {iss.rule}
                      </span>
                      <span className="text-[#CBD5E1]">{iss.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Pretty-printed JSON Preview */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  CardDefinition JSON Preview · {testResult.card.name} ({testResult.card.cardCode})
                </span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  engineVersion {testResult.card.engineVersion}
                </span>
              </div>
              <pre className="max-h-72 overflow-auto rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
                {JSON.stringify(testResult.card, null, 2)}
              </pre>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!testResult.valid && (
                <>
                  <button
                    type="button"
                    onClick={() => handleCommitTestCard('CANDIDATE_88')}
                    className="rounded-md border border-[#232B3A] bg-[#171D28] px-3 py-1.5 text-xs font-medium text-[#FBBF24] transition-colors hover:border-[#FBBF24]/60 whitespace-nowrap shrink-0"
                  >
                    Send to CANDIDATE_88
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCommitTestCard('CUT_99')}
                    className="rounded-md border border-[#232B3A] bg-[#171D28] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#475569] whitespace-nowrap shrink-0"
                  >
                    Send to CUT_99
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={!testResult.valid}
                onClick={() => handleCommitTestCard('ACTIVE')}
                className="flex items-center gap-1.5 rounded-md bg-[#D4A14A] px-3.5 py-1.5 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                title={testResult.valid ? 'Append validated card to active catalog' : 'Resolve blocking validation errors or send to CANDIDATE_88 / CUT_99'}
              >
                <Plus className="h-3.5 w-3.5" />
                Add to Catalog
              </button>
            </div>
          </div>
        )}
      </section>

      {subMode === 'FORGE' ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Gemini Structured JSON Synthesizer */}
          <div className="space-y-6 lg:col-span-7">
            <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
                  Structured Card Generator
                </h2>
                <span className="font-mono text-xs text-[#64748B]">application/json schema</span>
              </div>
              <p className="mt-1 text-xs text-[#8B98AC]">
                Synthesizes 1–6 cards matching {preset.label} rules, NWO caps, and executable KEYWORD_GUARD DSL arrays.
              </p>

              <div className="mt-4 space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-[#8B98AC]">Design Brief</span>
                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe the card role, synergy, curve slot, or House flavor..."
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="block">
                    <span className="text-xs text-[#8B98AC]">Batch Size</span>
                    <select
                      value={batchCount}
                      onChange={(e) => setBatchCount(Number(e.target.value))}
                      className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 font-mono text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>{n} card{n === 1 ? '' : 's'}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#8B98AC]">Faction</span>
                    <select
                      value={genHouse}
                      onChange={(e) => setGenHouse(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                    >
                      <option value="ANY">Balanced Mix</option>
                      {preset.factions.map((f) => (
                        <option key={f.id} value={f.id}>{f.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#8B98AC]">Rarity</span>
                    <select
                      value={genRarity}
                      onChange={(e) => setGenRarity(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                    >
                      <option value="ANY">Any</option>
                      {preset.rarities.map((r) => (
                        <option key={r.code} value={r.code}>{r.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs text-[#8B98AC]">Card Type</span>
                    <select
                      value={genType}
                      onChange={(e) => setGenType(e.target.value)}
                      className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                    >
                      <option value="ANY">Any</option>
                      <option value="UNIT">UNIT</option>
                      <option value="ACTION">ACTION</option>
                      <option value="IMPRINT">IMPRINT</option>
                      <option value="RELIC">RELIC</option>
                    </select>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-4 pt-1">
                  <button
                    type="button"
                    onClick={handleGenerateCards}
                    disabled={generating || !prompt.trim()}
                    className="flex items-center gap-2 rounded-md bg-[#D4A14A] px-4 py-2 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {generating ? 'Synthesizing...' : 'Generate Cards'}
                  </button>
                  {stagedCards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCommitStaged()}
                      className="rounded-md border border-[#6FB58A]/60 px-3.5 py-2 text-xs font-medium text-[#86EFAC] transition-colors hover:bg-[#6FB58A]/15 whitespace-nowrap shrink-0"
                    >
                      Add All Staged ({stagedCards.length})
                    </button>
                  )}
                </div>

                {genError && (
                  <div className="rounded-md border border-[#7F1D1D] bg-[#2A1215] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                    {genError}
                  </div>
                )}
              </div>
            </section>

            {/* Staged Generated Cards */}
            {stagedCards.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-medium text-[#CBD5E1]">Staged Preview ({stagedCards.length})</h3>
                {stagedCards.map((sc) => {
                  const faction = preset.factions.find((f) => f.id === sc.houseOrColor);
                  const issues = validateCard(sc, preset);
                  const hasErr = issues.some((i) => i.severity === 'ERROR');
                  return (
                    <div key={sc.id} className="rounded-lg border border-[#232B3A] bg-[#11161F] p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-[#8B98AC]">
                            <HouseMark factionId={sc.houseOrColor} color={faction?.color ?? '#94A3B8'} />
                            <span className="font-mono text-[#D4A14A]">{sc.cardCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sc.cardType}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{sc.cost} {preset.resourceName}</span>
                            {sc.cardType === 'UNIT' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{sc.power}/{sc.toughness}</span>
                              </>
                            )}
                          </div>
                          <div className="mt-1 font-display text-base font-semibold text-[#F1F5F9]">{sc.name}</div>
                          <p className="mt-1 text-xs text-[#CBD5E1]">{sc.rulesText}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#8B98AC]">
                            <span>Keywords: {sc.keywords.length ? sc.keywords.join(', ') : 'None'}</span>
                            <span aria-hidden="true">·</span>
                            <span>Effects: {sc.effects.length}</span>
                            <span aria-hidden="true">·</span>
                            <span className={hasErr ? 'text-[#F87171]' : 'text-[#4ADE80]'}>
                              {hasErr ? `${issues.length} issue(s)` : 'Parity OK'}
                            </span>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCommitStaged([sc])}
                            className="rounded bg-[#D4A14A] px-3 py-1.5 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] whitespace-nowrap"
                          >
                            Add to Set
                          </button>
                          {hasErr && (
                            <button
                              type="button"
                              onClick={() => handleCompileStagedCard(sc.id)}
                              className="flex items-center justify-center gap-1 rounded border border-[#232B3A] px-2.5 py-1 text-xs text-[#E0B262] hover:bg-[#171D28]"
                            >
                              <Wrench className="h-3 w-3" />
                              Fix
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Deterministic Manual Card Forge */}
          <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-6 lg:col-span-5">
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
              Manual Slot Forge
            </h2>
            <p className="mt-1 text-xs text-[#8B98AC]">
              Add a validated card slot directly with auto-compiled keyword guards.
            </p>

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="text-xs font-medium text-[#8B98AC]">Card Name</span>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Sunward Sentinel"
                  className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Faction</span>
                  <select
                    value={manualHouse}
                    onChange={(e) => setManualHouse(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                  >
                    {preset.factions.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Rarity</span>
                  <select
                    value={manualRarity}
                    onChange={(e) => setManualRarity(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                  >
                    {preset.rarities.map((r) => (
                      <option key={r.code} value={r.code}>{r.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Type</span>
                  <select
                    value={manualType}
                    onChange={(e) => setManualType(e.target.value as CardDefinition['cardType'])}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                  >
                    <option value="UNIT">UNIT</option>
                    <option value="ACTION">ACTION</option>
                    <option value="IMPRINT">IMPRINT</option>
                    <option value="RELIC">RELIC</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">{preset.resourceName} Cost</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={manualCost}
                    onChange={(e) => setManualCost(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 font-mono text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Power</span>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    disabled={manualType !== 'UNIT'}
                    value={manualPower}
                    onChange={(e) => setManualPower(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 font-mono text-xs text-[#F1F5F9] disabled:opacity-40 focus:border-[#D4A14A] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Toughness</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    disabled={manualType !== 'UNIT'}
                    value={manualToughness}
                    onChange={(e) => setManualToughness(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 font-mono text-xs text-[#F1F5F9] disabled:opacity-40 focus:border-[#D4A14A] focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs text-[#8B98AC]">Clues</span>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    value={manualClues}
                    onChange={(e) => setManualClues(Number(e.target.value))}
                    className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-2.5 py-2 font-mono text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                  />
                </label>
              </div>

              <div>
                <span className="text-xs text-[#8B98AC]">Catalog Keywords</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {preset.keywords.map((kw) => {
                    const active = manualKeywords.includes(kw.name);
                    return (
                      <button
                        key={kw.name}
                        type="button"
                        onClick={() =>
                          setManualKeywords((prev) =>
                            prev.includes(kw.name) ? prev.filter((k) => k !== kw.name) : [...prev, kw.name]
                          )
                        }
                        className={`rounded border px-2 py-1 text-xs transition-colors ${
                          active
                            ? 'border-[#D4A14A] bg-[#D4A14A]/15 text-[#E0B262]'
                            : 'border-[#232B3A] bg-[#0B0E14] text-[#8B98AC] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {kw.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['Comp', 'Board', 'Strat'] as const).map((label, i) => (
                  <label key={label} className="block">
                    <span className="text-[11px] text-[#8B98AC]">NWO {label}</span>
                    <select
                      value={manualNwo[i]}
                      onChange={(e) => {
                        const next = [...manualNwo] as [1 | 2 | 3, 1 | 2 | 3, 1 | 2 | 3];
                        next[i] = Number(e.target.value) as 1 | 2 | 3;
                        setManualNwo(next);
                      }}
                      className="mt-1 w-full rounded border border-[#232B3A] bg-[#0B0E14] px-2 py-1.5 font-mono text-xs text-[#F1F5F9]"
                    >
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                    </select>
                  </label>
                ))}
              </div>

              <div>
                <span className="text-xs text-[#8B98AC]">Top-Tier Hooks</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(['BIG', 'EFFICIENT', 'FLAVORFUL', 'UNIQUE'] as const).map((hook) => {
                    const active = manualHooks.includes(hook);
                    return (
                      <button
                        key={hook}
                        type="button"
                        onClick={() =>
                          setManualHooks((prev) =>
                            prev.includes(hook) ? prev.filter((h) => h !== hook) : [...prev, hook]
                          )
                        }
                        className={`rounded border px-2 py-1 text-xs transition-colors ${
                          active
                            ? 'border-[#6FB58A] bg-[#6FB58A]/15 text-[#86EFAC]'
                            : 'border-[#232B3A] bg-[#0B0E14] text-[#8B98AC] hover:text-[#F1F5F9]'
                        }`}
                      >
                        {hook}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 text-xs">
                {manualPreviewIssues.length === 0 ? (
                  <div className="flex items-center gap-2 text-[#4ADE80]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Passes NWO cap &amp; keyword parity validation</span>
                  </div>
                ) : (
                  <div className="space-y-1 text-[#FBBF24]">
                    {manualPreviewIssues.map((iss, idx) => (
                      <div key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{iss.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleManualAdd}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#D4A14A] px-4 py-2 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262]"
              >
                <Plus className="h-4 w-4" />
                Add Card to Skeleton
              </button>
            </div>
          </section>
        </div>
      ) : (
        /* Mechanic Lab */
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-6">
              <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Synthesize Knobby Mechanic</h2>
              <p className="mt-1 text-xs text-[#8B98AC]">
                Generate tunable mechanics with rarity tier, NWO complexity, DSL trigger template, and test-hook notes.
              </p>
              <textarea
                rows={3}
                value={mechPrompt}
                onChange={(e) => setMechPrompt(e.target.value)}
                className="mt-4 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              />
              {mechError && (
                <div className="mt-3 rounded-md border border-[#7F1D1D] bg-[#2A1215] px-3 py-2 text-xs text-[#FCA5A5]">
                  {mechError}
                </div>
              )}
              <button
                type="button"
                onClick={handleGenerateMechanic}
                disabled={mechGenerating || !mechPrompt.trim()}
                className="mt-3 flex items-center gap-2 rounded-md bg-[#D4A14A] px-4 py-2 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:opacity-50"
              >
                {mechGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {mechGenerating ? 'Synthesizing...' : 'Generate Mechanic'}
              </button>
            </section>

            <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-6">
              <h3 className="font-display text-base font-semibold text-[#F1F5F9]">Add Manual Mechanic</h3>
              <div className="mt-3 space-y-3">
                <input
                  type="text"
                  value={manualMechName}
                  onChange={(e) => setManualMechName(e.target.value)}
                  placeholder="Mechanic name (e.g. Emboss)"
                  className="w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                />
                <input
                  type="text"
                  value={manualMechSummary}
                  onChange={(e) => setManualMechSummary(e.target.value)}
                  placeholder="One-line rules summary"
                  className="w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                />
                <select
                  value={manualMechTrigger}
                  onChange={(e) => setManualMechTrigger(e.target.value as TriggerKind)}
                  className="w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-xs text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                >
                  {preset.triggers.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={manualMechTestNote}
                  onChange={(e) => setManualMechTestNote(e.target.value)}
                  placeholder="Test-hook / edge case note"
                  className="w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddManualMechanic}
                  disabled={!manualMechName.trim()}
                  className="rounded-md border border-[#232B3A] bg-[#171D28] px-4 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#D4A14A] disabled:opacity-40"
                >
                  Save Mechanic Spec
                </button>
              </div>
            </section>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Mechanic Notebook</h2>
            {mechanics.filter((m) => m.preset === preset.id).map((mech) => (
              <article key={mech.id} className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#8B98AC]">
                      <span>Rarity {mech.rarityTier}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Trigger {mech.dslTemplate.trigger}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        NWO {mech.complexity.comprehension}/{mech.complexity.board}/{mech.complexity.strategic}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-lg font-semibold text-[#F1F5F9]">{mech.name}</h3>
                    <p className="mt-1 text-sm text-[#CBD5E1]">{mech.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMechanic(mech.id)}
                    className="rounded p-1.5 text-[#64748B] transition-colors hover:bg-[#2A1719] hover:text-[#F87171]"
                    aria-label={`Delete ${mech.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#1A2230] pt-3 text-xs sm:grid-cols-2">
                  <div>
                    <div className="font-medium text-[#8B98AC]">Knobs &amp; Tuning</div>
                    <p className="mt-1 text-[#CBD5E1]">{mech.knobbinessNote}</p>
                  </div>
                  <div>
                    <div className="font-medium text-[#8B98AC]">RulesEngine Test Hooks</div>
                    <p className="mt-1 text-[#CBD5E1]">{mech.testHookNotes}</p>
                  </div>
                </div>
              </article>
            ))}
            {mechanics.filter((m) => m.preset === preset.id).length === 0 && (
              <div className="rounded-lg border border-dashed border-[#232B3A] p-8 text-center text-sm text-[#64748B]">
                No custom mechanics saved for {preset.label} yet.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
