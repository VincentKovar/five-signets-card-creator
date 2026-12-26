import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ChevronUp, Copy, Download, Play, RotateCw, Wrench } from 'lucide-react';
import { CardDefinition, PresetConfig, SimResult } from '../types/cardDsl';
import {
  computePowerAudit,
  computeSetAudits,
  FixSuggestion,
  generateEdgeCasesTestSnippet,
  generateUnderpoweredFixSuggestions,
  runBotSimulation,
} from '../engine/powerAndSim';
import { HouseMark } from './HouseMark';

interface BalanceLabTabProps {
  cards: CardDefinition[];
  preset: PresetConfig;
  catalogHash: string;
  onSelectCard: (card: CardDefinition) => void;
  onApplyFix: (updatedCard: CardDefinition, label: string) => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function BalanceLabTab({ cards, preset, catalogHash, onSelectCard, onApplyFix }: BalanceLabTabProps) {
  const [simGames, setSimGames] = useState(400);
  const [maxTurns, setMaxTurns] = useState(18);
  const [simSeed, setSimSeed] = useState(2026);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [running, setRunning] = useState(false);
  const [verdictFilter, setVerdictFilter] = useState<'ALL' | 'OUTLIERS' | 'BROKEN' | 'PUSHED' | 'UNDERPOWERED'>('OUTLIERS');
  const [copiedTest, setCopiedTest] = useState(false);
  const [copiedReplay, setCopiedReplay] = useState(false);
  const [expandedFixCardId, setExpandedFixCardId] = useState<string | null>(null);

  const audits = useMemo(() => computeSetAudits(cards, preset), [cards, preset]);

  const powerRows = useMemo(() => {
    return cards
      .filter((c) => c.statusCode === 'ACTIVE')
      .map((card) => {
        const audit = computePowerAudit(card, preset);
        const fixes: FixSuggestion[] =
          audit.verdict === 'UNDERPOWERED'
            ? generateUnderpoweredFixSuggestions(card, preset)
            : [];
        return { card, audit, fixes };
      })
      .sort((a, b) => Math.abs(b.audit.delta) - Math.abs(a.audit.delta));
  }, [cards, preset]);

  const filteredPowerRows = useMemo(() => {
    return powerRows.filter(({ audit }) => {
      if (verdictFilter === 'ALL') return true;
      if (verdictFilter === 'OUTLIERS') return audit.verdict !== 'BALANCED';
      return audit.verdict === verdictFilter;
    });
  }, [powerRows, verdictFilter]);

  const maxCurveTotal = Math.max(1, ...audits.curve.map((b) => b.total));

  const edgeTestSnippet = useMemo(
    () => generateEdgeCasesTestSnippet(cards, preset, catalogHash),
    [cards, preset, catalogHash]
  );

  const handleRunSim = () => {
    setRunning(true);
    // Yield to browser paint before running synchronous deterministic loop
    setTimeout(() => {
      const result = runBotSimulation(cards, preset, catalogHash, {
        games: simGames,
        maxTurns,
        seed: simSeed,
      });
      setSimResult(result);
      setRunning(false);
    }, 30);
  };

  const handleCopy = async (text: string, which: 'test' | 'replay') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'test') {
        setCopiedTest(true);
        setTimeout(() => setCopiedTest(false), 1800);
      } else {
        setCopiedReplay(true);
        setTimeout(() => setCopiedReplay(false), 1800);
      }
    } catch {
      // Clipboard blocked in sandbox iframe; ignore silently
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Balance &amp; Simulation Lab
          </h1>
          <p className="mt-1 text-sm text-[#8B98AC]">
            Audit power budgets, curve density, evasion/answer ratios, bot-vs-bot win rates, and pinned test fixtures.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunSim}
          disabled={running || audits.activeCount < 4}
          className="flex items-center gap-2 rounded-md bg-[#D4A14A] px-4 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {running ? <RotateCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          {running ? 'Running Sim...' : `Run ${simGames}-Game Simulation`}
        </button>
      </div>

      {/* Set Audit Strip */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#232B3A] py-5 lg:grid-cols-5">
        <div>
          <div className="text-xs text-[#8B98AC]">Average Cost</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">{audits.avgCost}</div>
          <div className="mt-0.5 text-xs text-[#64748B]">{preset.resourceName} per active card</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Evasion / Tempo Share</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">{audits.evasionPct}%</div>
          <div className="mt-0.5 text-xs text-[#64748B]">{audits.evasionCount} cards break board stalls</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Answer / Interaction</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">{audits.answerPct}%</div>
          <div className="mt-0.5 text-xs text-[#64748B]">{audits.answerCount} removal or tax effects</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Late-Game {preset.resourceName} Sinks</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">{audits.lateSinkPct}%</div>
          <div className="mt-0.5 text-xs text-[#64748B]">{audits.lateSinkCount} 5+ cost / Relic / Imprint</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Budget Outliers</div>
          <div className={`mt-1 font-mono text-2xl font-semibold ${audits.verdictCounts.BROKEN > 0 ? 'text-[#F87171]' : audits.verdictCounts.PUSHED > 0 ? 'text-[#FBBF24]' : 'text-[#4ADE80]'}`}>
            {audits.verdictCounts.BROKEN + audits.verdictCounts.PUSHED + audits.verdictCounts.UNDERPOWERED}
          </div>
          <div className="mt-0.5 text-xs text-[#64748B]">
            {audits.verdictCounts.BROKEN} broken · {audits.verdictCounts.PUSHED} pushed · {audits.verdictCounts.UNDERPOWERED} low
          </div>
        </div>
      </div>

      {/* Curve Chart & Bot Simulator Controls */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">{preset.resourceName} Curve</h2>
            <span className="text-xs text-[#8B98AC]">Units vs Non-Units</span>
          </div>
          <div className="mt-6 flex h-44 items-end gap-3">
            {audits.curve.map((bucket) => {
              const totalH = Math.round((bucket.total / maxCurveTotal) * 100);
              const unitH = bucket.total > 0 ? Math.round((bucket.units / bucket.total) * totalH) : 0;
              const nonUnitH = Math.max(0, totalH - unitH);
              return (
                <div key={bucket.costLabel} className="flex flex-1 flex-col items-center gap-2">
                  <span className="font-mono text-[11px] text-[#8B98AC]">{bucket.total}</span>
                  <div className="flex h-32 w-full max-w-[38px] flex-col justify-end overflow-hidden rounded-t bg-[#0B0E14]">
                    {nonUnitH > 0 && (
                      <div style={{ height: `${nonUnitH}%` }} className="w-full bg-[#475569]" title={`${bucket.nonUnits} non-units`} />
                    )}
                    {unitH > 0 && (
                      <div style={{ height: `${unitH}%` }} className="w-full bg-[#D4A14A]" title={`${bucket.units} units`} />
                    )}
                  </div>
                  <span className="font-mono text-xs text-[#CBD5E1]">{bucket.costLabel}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex items-center gap-4 text-xs text-[#8B98AC]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#D4A14A]" />
              {preset.unitLabel}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#475569]" />
              Non-Units
            </span>
          </div>
        </section>

        {/* Headless Bot-vs-Bot Simulator */}
        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">Headless Bot-vs-Bot Simulator</h2>
              <p className="text-xs text-[#8B98AC]">Flags factions or cards exceeding 58% win rate and tracks infinite-loop guards.</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-[#8B98AC]">
                Games
                <input
                  type="number"
                  min={50}
                  max={2000}
                  step={50}
                  value={simGames}
                  onChange={(e) => setSimGames(Math.max(50, Math.min(2000, Number(e.target.value) || 200)))}
                  className="w-16 rounded border border-[#232B3A] bg-[#0B0E14] px-2 py-1 font-mono text-[#F1F5F9]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[#8B98AC]">
                Loop Cap
                <input
                  type="number"
                  min={8}
                  max={40}
                  value={maxTurns}
                  onChange={(e) => setMaxTurns(Math.max(8, Math.min(40, Number(e.target.value) || 18)))}
                  className="w-14 rounded border border-[#232B3A] bg-[#0B0E14] px-2 py-1 font-mono text-[#F1F5F9]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[#8B98AC]">
                Seed
                <input
                  type="number"
                  value={simSeed}
                  onChange={(e) => setSimSeed(Number(e.target.value) || 1)}
                  className="w-16 rounded border border-[#232B3A] bg-[#0B0E14] px-2 py-1 font-mono text-[#F1F5F9]"
                />
              </label>
            </div>
          </div>

          {!simResult ? (
            <div className="mt-6 flex h-36 flex-col items-center justify-center rounded-md border border-dashed border-[#232B3A] text-center text-sm text-[#64748B]">
              <span>Run a simulation to inspect win rates, outliers, and a Golden MatchReplay fixture.</span>
              <button
                type="button"
                onClick={handleRunSim}
                className="mt-3 rounded border border-[#232B3A] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#D4A14A] hover:text-[#E0B262]"
              >
                Start {simGames} Games
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#8B98AC]">
                <span>Simulated: <strong className="font-mono text-[#F1F5F9]">{simResult.gamesSimulated}</strong></span>
                <span>Avg Length: <strong className="font-mono text-[#F1F5F9]">{simResult.avgGameLength} turns</strong></span>
                <span>Loop Guards Tripped: <strong className={`font-mono ${simResult.loopGuardsTriggered > 0 ? 'text-[#FBBF24]' : 'text-[#4ADE80]'}`}>{simResult.loopGuardsTriggered}</strong></span>
                <span>Runtime: <strong className="font-mono text-[#F1F5F9]">{simResult.elapsedMs} ms</strong></span>
              </div>

              <div className="space-y-2.5">
                {simResult.factions.map((f) => {
                  const meta = preset.factions.find((pf) => pf.id === f.house);
                  return (
                    <div key={f.house} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <div className="col-span-3 flex items-center gap-2 font-medium text-[#F1F5F9]">
                        <HouseMark factionId={f.house} color={meta?.color ?? '#94A3B8'} size={13} />
                        <span className="truncate">{meta?.label ?? f.house}</span>
                      </div>
                      <div className="col-span-6 h-2.5 overflow-hidden rounded-full bg-[#0B0E14]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.min(100, f.winRate)}%`,
                            backgroundColor: f.outlier ? '#F87171' : meta?.color ?? '#D4A14A',
                          }}
                        />
                      </div>
                      <div className="col-span-3 flex items-center justify-end gap-2 font-mono">
                        <span className={f.outlier ? 'text-[#F87171]' : 'text-[#F1F5F9]'}>{f.winRate}%</span>
                        {f.outlier && <AlertTriangle className="h-3.5 w-3.5 text-[#F87171]" aria-label="Over 58% win rate outlier" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              {simResult.flaggedCards.length > 0 && (
                <div className="border-t border-[#1A2230] pt-3 text-xs text-[#FBBF24]">
                  Flagged cards (&gt;58% win rate when played):{' '}
                  {simResult.flaggedCards.slice(0, 6).map((c) => `${c.cardCode} ${c.name} (${c.winRate}%)`).join(' · ')}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Power Budget Outlier Table */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Power-Budget Audit</h2>
          <div className="flex items-center gap-1 rounded-md border border-[#232B3A] bg-[#11161F] p-1">
            {(['OUTLIERS', 'BROKEN', 'PUSHED', 'UNDERPOWERED', 'ALL'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setVerdictFilter(mode)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  verdictFilter === mode ? 'bg-[#D4A14A] text-[#0B0E14]' : 'text-[#8B98AC] hover:text-[#F1F5F9]'
                }`}
              >
                {mode === 'ALL' ? 'All' : mode === 'OUTLIERS' ? 'Outliers' : mode}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[#232B3A] bg-[#11161F]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#232B3A] text-xs text-[#8B98AC]">
                <th className="px-4 py-3 font-medium">Code</th>
                <th className="px-3 py-3 font-medium">Card</th>
                <th className="px-3 py-3 text-right font-medium">Cost</th>
                <th className="px-3 py-3 text-right font-medium">Actual</th>
                <th className="px-3 py-3 text-right font-medium">Budget</th>
                <th className="px-3 py-3 text-right font-medium">Delta</th>
                <th className="px-3 py-3 font-medium">Verdict</th>
                <th className="px-3 py-3 font-medium">Breakdown</th>
                <th className="px-4 py-3 font-medium min-w-[270px]">Fix Suggestions (Verified Math)</th>
              </tr>
            </thead>
            <tbody>
              {filteredPowerRows.slice(0, 40).map(({ card, audit, fixes }) => {
                const primaryFix = fixes[0];
                const isExpanded = expandedFixCardId === card.id;
                return (
                  <tr key={card.id} className="border-b border-[#1A2230] last:border-b-0 align-top hover:bg-[#151B26]">
                    <td className="px-4 py-2.5 font-mono text-xs text-[#D4A14A]">{card.cardCode}</td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectCard(card)}
                        className="text-left font-medium text-[#F1F5F9] hover:text-[#E0B262]"
                      >
                        {card.name}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-[#CBD5E1]">{card.cost}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-[#F1F5F9]">{audit.actual}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-[#8B98AC]">{audit.expected}</td>
                    <td className={`px-3 py-2.5 text-right font-mono text-xs ${audit.delta > 0 ? 'text-[#FBBF24]' : audit.delta <= preset.powerWeights.underpoweredDelta ? 'text-[#78A6D8]' : 'text-[#8B98AC]'}`}>
                      {audit.delta > 0 ? `+${audit.delta}` : audit.delta}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">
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
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#8B98AC]">{audit.breakdown}</td>
                    <td className="px-4 py-2.5 text-xs">
                      {audit.verdict !== 'UNDERPOWERED' ? (
                        <span className="text-[#475569]">—</span>
                      ) : !primaryFix ? (
                        <span className="text-[#64748B]">No single-step fix inside budget</span>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-medium text-[#E0B262]">
                                <Wrench className="h-3 w-3 shrink-0" />
                                <span>{primaryFix.label}</span>
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#8B98AC]">
                                {primaryFix.formula}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-[#CBD5E1]">
                                Δ {primaryFix.beforeDelta.toFixed(2)} →{' '}
                                <span className={primaryFix.provenBalanced ? 'text-[#86EFAC]' : 'text-[#FBBF24]'}>
                                  {primaryFix.afterDelta > 0 ? `+${primaryFix.afterDelta.toFixed(2)}` : primaryFix.afterDelta.toFixed(2)}
                                </span>{' '}
                                · <span className={primaryFix.provenBalanced ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>{primaryFix.afterVerdict}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onApplyFix(primaryFix.applyCard, `Fix ${card.cardCode}: ${primaryFix.label}`)}
                              className="shrink-0 rounded border border-[#D4A14A]/50 bg-[#D4A14A]/10 px-2 py-1 text-[11px] font-medium text-[#E0B262] transition-colors hover:bg-[#D4A14A]/20 whitespace-nowrap"
                            >
                              Apply
                            </button>
                          </div>

                          {fixes.length > 1 && (
                            <div>
                              <button
                                type="button"
                                onClick={() => setExpandedFixCardId(isExpanded ? null : card.id)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#78A6D8] hover:text-[#9CC2EB]"
                              >
                                {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                {isExpanded ? 'Hide alternatives' : `${fixes.length - 1} more proven option${fixes.length - 1 === 1 ? '' : 's'}`}
                              </button>
                              {isExpanded && (
                                <div className="mt-2 space-y-2 border-t border-[#1A2230] pt-2">
                                  {fixes.slice(1).map((alt) => (
                                    <div key={alt.id} className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="font-medium text-[#CBD5E1]">{alt.label}</div>
                                        <div className="font-mono text-[10px] text-[#64748B]">{alt.formula}</div>
                                        <div className="font-mono text-[10px] text-[#8B98AC]">
                                          Δ {alt.beforeDelta.toFixed(2)} → {alt.afterDelta > 0 ? `+${alt.afterDelta.toFixed(2)}` : alt.afterDelta.toFixed(2)} · <span className="text-[#4ADE80]">{alt.afterVerdict}</span>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onApplyFix(alt.applyCard, `Fix ${card.cardCode}: ${alt.label}`);
                                          setExpandedFixCardId(null);
                                        }}
                                        className="shrink-0 rounded border border-[#232B3A] px-2 py-0.5 text-[10px] text-[#CBD5E1] hover:border-[#D4A14A] hover:text-[#E0B262]"
                                      >
                                        Apply
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredPowerRows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-[#64748B]">
                    No cards in this power-budget tier. Switch to &quot;All&quot; to inspect balanced cards.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-[#64748B]">
          Balanced band for {preset.label}: budget = {preset.powerWeights.baseAtCost0.toFixed(1)} + cost × {preset.powerWeights.budgetPerCost.toFixed(2)};
          UNDERPOWERED ≤ {preset.powerWeights.underpoweredDelta.toFixed(1)}, PUSHED ≥ +{preset.powerWeights.pushedDelta.toFixed(1)}, BROKEN ≥ +{preset.powerWeights.brokenDelta.toFixed(1)}.
        </p>
      </section>

      {/* Golden MatchReplay & edgeCases.test.ts */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-[#F1F5F9]">Golden MatchReplay Fixture</h3>
              <p className="text-xs text-[#8B98AC]">Pinned to engineVersion {preset.engineVersion} and SHA-256 hash.</p>
            </div>
            {simResult && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopy(JSON.stringify(simResult.sampleReplay, null, 2), 'replay')}
                  className="flex items-center gap-1 rounded border border-[#232B3A] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#D4A14A]"
                >
                  {copiedReplay ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `${simResult.sampleReplay.fixtureId}.json`,
                      JSON.stringify(simResult.sampleReplay, null, 2),
                      'application/json'
                    )
                  }
                  className="flex items-center gap-1 rounded border border-[#232B3A] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#D4A14A]"
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </button>
              </div>
            )}
          </div>
          <pre className="mt-3 max-h-72 overflow-auto rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
            {simResult
              ? JSON.stringify(simResult.sampleReplay, null, 2)
              : '// Run the bot-vs-bot simulator above to generate a deterministic MatchReplay fixture pinned to this catalog hash.'}
          </pre>
        </section>

        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-[#F1F5F9]">edgeCases.test.ts</h3>
              <p className="text-xs text-[#8B98AC]">Downloadable assertion suite for CI / platform bridge.</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleCopy(edgeTestSnippet, 'test')}
                className="flex items-center gap-1 rounded border border-[#232B3A] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#D4A14A]"
              >
                {copiedTest ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
                Copy
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('edgeCases.test.ts', edgeTestSnippet, 'text/typescript')}
                className="flex items-center gap-1 rounded border border-[#232B3A] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#D4A14A]"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          </div>
          <pre className="mt-3 max-h-72 overflow-auto rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
            {edgeTestSnippet}
          </pre>
        </section>
      </div>
    </div>
  );
}
