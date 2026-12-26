import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Scissors, Trash2, Wrench, X } from 'lucide-react';
import { CardDefinition, DevStatusCode, PresetConfig, ValidationIssue } from '../types/cardDsl';
import { autoCompileKeywordEffects } from '../engine/dslValidator';
import { normalizeKeywordToken, normalizeRarityCode } from '../engine/normalize';
import { computePowerAudit } from '../engine/powerAndSim';
import { HouseMark } from './HouseMark';

interface CardDetailDrawerProps {
  card: CardDefinition | null;
  preset: PresetConfig;
  issues: ValidationIssue[];
  onClose: () => void;
  onSave: (updated: CardDefinition, label: string) => void;
  onDelete: (cardId: string) => void;
}

const HOOKS: Array<'BIG' | 'EFFICIENT' | 'FLAVORFUL' | 'UNIQUE'> = ['BIG', 'EFFICIENT', 'FLAVORFUL', 'UNIQUE'];

export function CardDetailDrawer({
  card,
  preset,
  issues,
  onClose,
  onSave,
  onDelete,
}: CardDetailDrawerProps) {
  const [draft, setDraft] = useState<CardDefinition | null>(card);
  const [effectsJson, setEffectsJson] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(card);
    setEffectsJson(card ? JSON.stringify(card.effects, null, 2) : '[]');
    setJsonError(null);
  }, [card]);

  useEffect(() => {
    if (draft) {
      setEffectsJson(JSON.stringify(draft.effects, null, 2));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.effects.length]);

  if (!card || !draft) return null;

  const faction = preset.factions.find((f) => f.id === draft.houseOrColor);
  const audit = computePowerAudit(draft, preset);

  const toggleKeyword = (kw: string) => {
    const targetToken = normalizeKeywordToken(kw);
    setDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.keywords.some((k) => normalizeKeywordToken(k) === targetToken);
      const nextKws = exists
        ? prev.keywords.filter((k) => normalizeKeywordToken(k) !== targetToken)
        : [...prev.keywords, kw];
      const nextCard = { ...prev, keywords: nextKws };
      return exists ? nextCard : autoCompileKeywordEffects(nextCard, preset);
    });
  };

  const toggleHook = (hook: 'BIG' | 'EFFICIENT' | 'FLAVORFUL' | 'UNIQUE') => {
    setDraft((prev) => {
      if (!prev) return prev;
      const current = prev.topTierHooks ?? [];
      const next = current.includes(hook) ? current.filter((h) => h !== hook) : [...current, hook];
      return { ...prev, topTierHooks: next };
    });
  };

  const applySave = () => {
    try {
      const parsedEffects = JSON.parse(effectsJson);
      if (!Array.isArray(parsedEffects)) {
        setJsonError('effects[] must be a JSON array.');
        return;
      }
      setJsonError(null);
      onSave({ ...draft, effects: parsedEffects }, `Edit ${draft.cardCode}`);
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : 'Invalid JSON syntax in effects[].');
    }
  };

  const handleAutoCompile = () => {
    const fixed = autoCompileKeywordEffects(draft, preset);
    setDraft(fixed);
    setEffectsJson(JSON.stringify(fixed.effects, null, 2));
    setJsonError(null);
  };

  const statusChange = (statusCode: DevStatusCode) => {
    const label = statusCode === 'CUT_99' ? `Cut ${draft.cardCode} to 99` : `Restore ${draft.cardCode} to ${statusCode}`;
    onSave({ ...draft, statusCode }, label);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60" role="dialog" aria-modal="true" aria-label="Card Inspector">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[#232B3A] bg-[#11161F] text-[#F1F5F9]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#232B3A] px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#8B98AC]">
              <HouseMark factionId={draft.houseOrColor} color={faction?.color ?? '#94A3B8'} />
              <span className="font-mono text-[#D4A14A]">{draft.cardCode}</span>
              <span aria-hidden="true">·</span>
              <span>{faction?.label ?? draft.houseOrColor}</span>
              <span aria-hidden="true">·</span>
              <span>{draft.statusCode}</span>
            </div>
            <h2 className="mt-1 truncate font-display text-xl font-semibold">{draft.name}</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-[#8B98AC] transition-colors hover:bg-[#171D28] hover:text-[#F1F5F9]"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Validation status */}
          <div className="rounded-md border border-[#232B3A] bg-[#0B0E14] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                {issues.length === 0 ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" />
                    <span className="text-[#CBD5E1]">Keyword parity &amp; NWO checks passed</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-4 w-4 text-[#FBBF24]" />
                    <span className="text-[#FDE68A]">{issues.length} validation issue{issues.length === 1 ? '' : 's'}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={handleAutoCompile}
                className="flex items-center gap-1.5 rounded border border-[#232B3A] px-2.5 py-1 text-xs font-medium text-[#D4A14A] transition-colors hover:bg-[#171D28] whitespace-nowrap shrink-0"
              >
                <Wrench className="h-3.5 w-3.5" />
                Compile Guards
              </button>
            </div>
            {issues.length > 0 && (
              <ul className="mt-2.5 space-y-1 text-xs text-[#CBD5E1]">
                {issues.map((iss, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className={iss.severity === 'ERROR' ? 'font-mono text-[#F87171]' : 'font-mono text-[#FBBF24]'}>
                      {iss.severity}
                    </span>
                    <span>{iss.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Core Identity Fields */}
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Card Name</span>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Card Code</span>
              <input
                type="text"
                value={draft.cardCode}
                onChange={(e) => setDraft({ ...draft, cardCode: e.target.value.toUpperCase() })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#D4A14A] focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">House / Color</span>
              <select
                value={draft.houseOrColor}
                onChange={(e) => setDraft({ ...draft, houseOrColor: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              >
                {preset.factions.map((f) => (
                  <option key={f.id} value={f.id}>{f.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Rarity</span>
              <select
                value={normalizeRarityCode(draft.rarity)}
                onChange={(e) => setDraft({ ...draft, rarity: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              >
                {preset.rarities.map((r) => (
                  <option key={r.code} value={r.code}>{r.label} ({r.code})</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Card Type</span>
              <select
                value={draft.cardType}
                onChange={(e) => setDraft({ ...draft, cardType: e.target.value as CardDefinition['cardType'] })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              >
                <option value="UNIT">UNIT</option>
                <option value="ACTION">ACTION</option>
                <option value="IMPRINT">IMPRINT</option>
                <option value="RELIC">RELIC</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">{preset.resourceName} Cost</span>
              <input
                type="number"
                min={0}
                max={12}
                value={draft.cost}
                onChange={(e) => setDraft({ ...draft, cost: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Power</span>
              <input
                type="number"
                min={0}
                max={20}
                disabled={draft.cardType !== 'UNIT'}
                value={draft.power ?? 0}
                onChange={(e) => setDraft({ ...draft, power: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#F1F5F9] disabled:opacity-40 focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Toughness</span>
              <input
                type="number"
                min={0}
                max={20}
                disabled={draft.cardType !== 'UNIT'}
                value={draft.toughness ?? 0}
                onChange={(e) => setDraft({ ...draft, toughness: Number(e.target.value) })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#F1F5F9] disabled:opacity-40 focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#8B98AC]">Clue Value</span>
              <input
                type="number"
                min={0}
                max={5}
                value={draft.clueValue ?? 0}
                onChange={(e) => setDraft({ ...draft, clueValue: Number(e.target.value) || undefined })}
                className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              />
            </label>
          </div>

          {/* Power Budget Summary */}
          <div className="flex items-center justify-between border-y border-[#232B3A] py-3 text-xs">
            <span className="text-[#8B98AC]">Power Budget Audit: {audit.breakdown}</span>
            <span className="font-mono text-[#F1F5F9]">
              {audit.actual} / {audit.expected}{' '}
              <span
                className={
                  audit.verdict === 'BROKEN'
                    ? 'text-[#F87171]'
                    : audit.verdict === 'PUSHED'
                      ? 'text-[#FBBF24]'
                      : audit.verdict === 'UNDERPOWERED'
                        ? 'text-[#78A6D8]'
                        : 'text-[#4ADE80]'
                }
              >
                {audit.verdict}
              </span>
            </span>
          </div>

          {/* Keywords */}
          <div>
            <span className="text-xs font-medium text-[#8B98AC]">Catalog Keywords (auto-compiles KEYWORD_GUARD)</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {preset.keywords.map((kw) => {
                const active = draft.keywords.some(
                  (k) => normalizeKeywordToken(k) === normalizeKeywordToken(kw.name)
                );
                return (
                  <button
                    key={kw.name}
                    type="button"
                    onClick={() => toggleKeyword(kw.name)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

          {/* NWO & Top-Tier Hooks */}
          <div className="grid grid-cols-3 gap-4">
            {(['comprehension', 'board', 'strategic'] as const).map((axis) => (
              <label key={axis} className="block">
                <span className="text-xs font-medium capitalize text-[#8B98AC]">NWO {axis}</span>
                <select
                  value={draft.nwoComplexity[axis]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      nwoComplexity: { ...draft.nwoComplexity, [axis]: Number(e.target.value) as 1 | 2 | 3 },
                    })
                  }
                  className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 font-mono text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
                >
                  <option value={1}>1 · Low</option>
                  <option value={2}>2 · Medium</option>
                  <option value={3}>3 · High</option>
                </select>
              </label>
            ))}
          </div>

          <div>
            <span className="text-xs font-medium text-[#8B98AC]">Top-Tier Hooks (Big / Efficient / Flavorful / Unique)</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HOOKS.map((hook) => {
                const active = (draft.topTierHooks ?? []).includes(hook);
                return (
                  <button
                    key={hook}
                    type="button"
                    onClick={() => toggleHook(hook)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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

          {/* Rules Text */}
          <label className="block">
            <span className="text-xs font-medium text-[#8B98AC]">Design Notes / Rules Text</span>
            <textarea
              rows={2}
              value={draft.rulesText ?? ''}
              onChange={(e) => setDraft({ ...draft, rulesText: e.target.value })}
              className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-2 text-sm text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
            />
          </label>

          {/* Declarative DSL JSON */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#8B98AC]">Declarative DSL effects[] JSON</span>
              <span className="font-mono text-[11px] text-[#64748B]">v{draft.engineVersion}</span>
            </div>
            <textarea
              rows={10}
              value={effectsJson}
              onChange={(e) => setEffectsJson(e.target.value)}
              spellCheck={false}
              className="mt-1 w-full rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-xs leading-relaxed text-[#CBD5E1] focus:border-[#D4A14A] focus:outline-none"
            />
            {jsonError && <p className="mt-1 text-xs text-[#F87171]">{jsonError}</p>}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-[#232B3A] px-6 py-4">
          <div className="flex items-center gap-2">
            {draft.statusCode === 'ACTIVE' ? (
              <button
                type="button"
                onClick={() => statusChange('CUT_99')}
                className="flex items-center gap-1.5 rounded-md border border-[#232B3A] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-[#171D28] whitespace-nowrap shrink-0"
              >
                <Scissors className="h-3.5 w-3.5" />
                Cut to 99
              </button>
            ) : (
              <button
                type="button"
                onClick={() => statusChange('ACTIVE')}
                className="flex items-center gap-1.5 rounded-md border border-[#232B3A] px-3 py-2 text-xs font-medium text-[#86EFAC] transition-colors hover:bg-[#171D28] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Active
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(draft.id)}
              className="rounded-md p-2 text-[#8B98AC] transition-colors hover:bg-[#2A1719] hover:text-[#F87171]"
              aria-label="Delete card permanently"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#232B3A] px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-[#171D28] whitespace-nowrap shrink-0"
            >
              Close
            </button>
            <button
              type="button"
              onClick={applySave}
              className="rounded-md bg-[#D4A14A] px-4 py-2 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] whitespace-nowrap shrink-0"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
