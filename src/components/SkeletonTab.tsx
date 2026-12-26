import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Plus, RotateCcw, Scissors, Search, Wrench } from 'lucide-react';
import { CardDefinition, DevStatusCode, PresetConfig, ValidationIssue } from '../types/cardDsl';
import { computeSetAudits } from '../engine/powerAndSim';
import { isCommonRarity } from '../engine/normalize';
import { HouseMark } from './HouseMark';

interface SkeletonTabProps {
  cards: CardDefinition[];
  preset: PresetConfig;
  issuesByCardId: Map<string, ValidationIssue[]>;
  isLocked: boolean;
  onSelectCard: (card: CardDefinition) => void;
  onExpandPool: (size: 100 | 500) => void;
  onStatusChange: (cardId: string, nextStatus: DevStatusCode) => void;
  onQuickAddSlot: (houseId: string, cost: number, cardType: CardDefinition['cardType']) => void;
  onFixAllParity: () => void;
  onNavigateStudio: () => void;
}

export function SkeletonTab({
  cards,
  preset,
  issuesByCardId,
  isLocked,
  onSelectCard,
  onExpandPool,
  onStatusChange,
  onQuickAddSlot,
  onFixAllParity,
  onNavigateStudio,
}: SkeletonTabProps) {
  const [search, setSearch] = useState('');
  const [houseFilter, setHouseFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<DevStatusCode | 'ALL'>('ACTIVE');
  const [parityFilter, setParityFilter] = useState<'ALL' | 'FAIL' | 'PASS'>('ALL');
  const [formatFilter, setFormatFilter] = useState<string>('ALL');

  const audits = useMemo(() => computeSetAudits(cards, preset), [cards, preset]);

  const bucketCounts = useMemo(() => {
    const counts = { ACTIVE: 0, NOTE_00: 0, CANDIDATE_88: 0, CUT_99: 0 };
    for (const c of cards) counts[c.statusCode]++;
    return counts;
  }, [cards]);

  const activeByHouse = useMemo(() => {
    const map = new Map<string, CardDefinition[]>();
    for (const f of preset.factions) map.set(f.id, []);
    for (const c of cards) {
      if (c.statusCode === 'ACTIVE') {
        const list = map.get(c.houseOrColor) ?? [];
        list.push(c);
        map.set(c.houseOrColor, list);
      }
    }
    return map;
  }, [cards, preset]);

  const meanPerHouse = preset.factions.length > 0 ? audits.activeCount / preset.factions.length : 0;

  const parityErrorCount = useMemo(() => {
    let count = 0;
    for (const c of cards) {
      const iss = issuesByCardId.get(c.id) ?? [];
      if (iss.some((i) => i.severity === 'ERROR')) count++;
    }
    return count;
  }, [cards, issuesByCardId]);

  const commonNwoPass = useMemo(() => {
    const commons = cards.filter((c) => c.statusCode === 'ACTIVE' && isCommonRarity(c.rarity));
    if (commons.length === 0) return 100;
    const passing = commons.filter((c) => !(issuesByCardId.get(c.id) ?? []).some((i) => i.rule === 'NWO_CAP'));
    return Math.round((passing.length / commons.length) * 100);
  }, [cards, issuesByCardId]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (statusFilter !== 'ALL' && c.statusCode !== statusFilter) return false;
        if (houseFilter !== 'ALL' && c.houseOrColor !== houseFilter) return false;
        if (formatFilter !== 'ALL' && !c.formats.includes(formatFilter)) return false;
        const iss = issuesByCardId.get(c.id) ?? [];
        const hasErr = iss.some((i) => i.severity === 'ERROR');
        if (parityFilter === 'FAIL' && !hasErr) return false;
        if (parityFilter === 'PASS' && hasErr) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.cardCode.toLowerCase().includes(q) ||
          c.keywords.some((k) => k.toLowerCase().includes(q)) ||
          (c.rulesText ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.cardCode.localeCompare(b.cardCode));
  }, [cards, search, houseFilter, statusFilter, parityFilter, formatFilter, issuesByCardId]);

  const visibleSlice = filteredCards.slice(0, 120);

  return (
    <div className="space-y-8">
      {/* Header Row & Pool Expansion */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Set Skeleton Matrix
          </h1>
          <p className="mt-1 text-sm text-[#8B98AC]">
            Manage {preset.label} slot symmetry, curve density, and 00 / 88 / 99 reserve buckets.
            {isLocked ? ' Set is locked: new active cards prompt a 99-cut.' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {parityErrorCount > 0 && (
            <button
              type="button"
              onClick={onFixAllParity}
              className="flex items-center gap-1.5 rounded-md border border-[#D4A14A]/50 bg-[#D4A14A]/10 px-3 py-2 text-xs font-medium text-[#E0B262] transition-colors hover:bg-[#D4A14A]/20 whitespace-nowrap shrink-0"
            >
              <Wrench className="h-3.5 w-3.5" />
              Auto-Compile {parityErrorCount} Error{parityErrorCount === 1 ? '' : 's'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onExpandPool(100)}
            disabled={audits.activeCount >= 100}
            className="flex items-center gap-1.5 rounded-md border border-[#232B3A] bg-[#11161F] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334055] hover:text-[#F1F5F9] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Layers className="h-3.5 w-3.5" />
            Expand to 100
          </button>
          <button
            type="button"
            onClick={() => onExpandPool(500)}
            disabled={audits.activeCount >= 500}
            className="flex items-center gap-1.5 rounded-md border border-[#232B3A] bg-[#11161F] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#334055] hover:text-[#F1F5F9] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Layers className="h-3.5 w-3.5" />
            Expand to 500
          </button>
          <button
            type="button"
            onClick={onNavigateStudio}
            className="flex items-center gap-1.5 rounded-md bg-[#D4A14A] px-3.5 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Card
          </button>
        </div>
      </div>

      {/* KPI Strip — flat hairline row, no card sandwiches */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#232B3A] py-5 lg:grid-cols-5">
        <div>
          <div className="text-xs text-[#8B98AC]">Active Cards</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">{audits.activeCount}</div>
          <div className="mt-0.5 text-xs text-[#64748B]">Avg {meanPerHouse.toFixed(1)} per {preset.id === 'FIVE_SIGNETS' ? 'House' : 'faction'}</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Unit / Non-Unit Ratio</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F1F5F9]">
            {audits.unitRatioPct}% / {100 - audits.unitRatioPct}%
          </div>
          <div className="mt-0.5 text-xs text-[#64748B]">
            {audits.unitCount} {preset.unitLabel} · {audits.nonUnitCount} other
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Common NWO Pass</div>
          <div className={`mt-1 font-mono text-2xl font-semibold ${commonNwoPass === 100 ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
            {commonNwoPass}%
          </div>
          <div className="mt-0.5 text-xs text-[#64748B]">Low comprehension &amp; board cap</div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">DSL Blocking Errors</div>
          <div className={`mt-1 font-mono text-2xl font-semibold ${parityErrorCount === 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
            {parityErrorCount}
          </div>
          <div className="mt-0.5 text-xs text-[#64748B]">
            {parityErrorCount === 0 ? 'Ready for manifest export' : 'Export locked until fixed'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#8B98AC]">Reserve Buckets</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-semibold text-[#F1F5F9]">
            <span>{bucketCounts.NOTE_00}<span className="ml-0.5 text-xs font-normal text-[#64748B]">00</span></span>
            <span className="text-[#334055]">/</span>
            <span>{bucketCounts.CANDIDATE_88}<span className="ml-0.5 text-xs font-normal text-[#64748B]">88</span></span>
            <span className="text-[#334055]">/</span>
            <span>{bucketCounts.CUT_99}<span className="ml-0.5 text-xs font-normal text-[#64748B]">99</span></span>
          </div>
          <div className="mt-0.5 text-xs text-[#64748B]">Notes · Candidates · Cuts</div>
        </div>
      </div>

      {/* Editable House x Curve Matrix */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Asymmetry &amp; Curve Matrix
          </h2>
          <span className="text-xs text-[#8B98AC]">
            Click any cell to add a slot at that cost, or click a row label to filter the roster.
          </span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[#232B3A] bg-[#11161F]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#232B3A] text-xs text-[#8B98AC]">
                <th className="px-4 py-3 font-medium">Faction</th>
                <th className="px-3 py-3 text-right font-medium">Active</th>
                <th className="px-3 py-3 text-right font-medium">Delta vs Mean</th>
                <th className="px-3 py-3 text-right font-medium">Unit %</th>
                {[1, 2, 3, 4, 5, 6].map((cost) => (
                  <th key={cost} className="px-2.5 py-3 text-center font-mono font-medium">
                    {cost === 6 ? '6+' : cost} {preset.resourceName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preset.factions.map((f) => {
                const list = activeByHouse.get(f.id) ?? [];
                const units = list.filter((c) => c.cardType === 'UNIT').length;
                const unitPct = list.length > 0 ? Math.round((units / list.length) * 100) : 0;
                const delta = list.length - meanPerHouse;
                const isActiveFilter = houseFilter === f.id;
                return (
                  <tr
                    key={f.id}
                    className={`border-b border-[#1A2230] last:border-b-0 transition-colors ${
                      isActiveFilter ? 'bg-[#D4A14A]/10' : 'hover:bg-[#151B26]'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setHouseFilter(isActiveFilter ? 'ALL' : f.id)}
                        className="flex items-center gap-2.5 text-left font-medium text-[#F1F5F9] hover:text-[#E0B262]"
                      >
                        <HouseMark factionId={f.id} color={f.color} />
                        <span>{f.label}</span>
                        <span className="hidden text-xs font-normal text-[#64748B] xl:inline">· {f.identity}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#F1F5F9]">{list.length}</td>
                    <td className={`px-3 py-3 text-right font-mono text-xs ${Math.abs(delta) <= 1.2 ? 'text-[#8B98AC]' : 'text-[#FBBF24]'}`}>
                      {delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-[#CBD5E1]">{unitPct}%</td>
                    {[1, 2, 3, 4, 5, 6].map((cost) => {
                      const count = list.filter((c) => (cost === 6 ? c.cost >= 6 : c.cost === cost)).length;
                      return (
                        <td key={cost} className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => onQuickAddSlot(f.id, cost, cost % 2 === 1 ? 'UNIT' : 'ACTION')}
                            title={`Add ${f.label} ${cost} ${preset.resourceName} slot`}
                            className={`inline-flex h-8 w-10 items-center justify-center rounded font-mono text-xs transition-colors hover:border hover:border-[#D4A14A]/60 hover:bg-[#D4A14A]/15 hover:text-[#E0B262] ${
                              count === 0 ? 'text-[#475569]' : 'text-[#F1F5F9]'
                            }`}
                          >
                            {count}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Roster Filters & Table */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented status bucket filter */}
            <div className="flex items-center gap-1 rounded-md border border-[#232B3A] bg-[#11161F] p-1">
              {(
                [
                  { id: 'ACTIVE', label: `Active (${bucketCounts.ACTIVE})` },
                  { id: 'NOTE_00', label: `00 Notes (${bucketCounts.NOTE_00})` },
                  { id: 'CANDIDATE_88', label: `88 Ideas (${bucketCounts.CANDIDATE_88})` },
                  { id: 'CUT_99', label: `99 Cuts (${bucketCounts.CUT_99})` },
                  { id: 'ALL', label: `All (${cards.length})` },
                ] as Array<{ id: DevStatusCode | 'ALL'; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === tab.id
                      ? 'bg-[#D4A14A] text-[#0B0E14]'
                      : 'text-[#8B98AC] hover:text-[#F1F5F9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={houseFilter}
              onChange={(e) => setHouseFilter(e.target.value)}
              aria-label="Filter by faction"
              className="rounded-md border border-[#232B3A] bg-[#11161F] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#D4A14A] focus:outline-none"
            >
              <option value="ALL">All Factions</option>
              {preset.factions.map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>

            <select
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              aria-label="Filter by format"
              className="rounded-md border border-[#232B3A] bg-[#11161F] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#D4A14A] focus:outline-none"
            >
              <option value="ALL">All Formats</option>
              {preset.formats.map((fmt) => (
                <option key={fmt} value={fmt}>{fmt}</option>
              ))}
            </select>

            <select
              value={parityFilter}
              onChange={(e) => setParityFilter(e.target.value as 'ALL' | 'FAIL' | 'PASS')}
              aria-label="Filter by keyword parity status"
              className="rounded-md border border-[#232B3A] bg-[#11161F] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#D4A14A] focus:outline-none"
            >
              <option value="ALL">All Validation States</option>
              <option value="PASS">Parity Pass Only</option>
              <option value="FAIL">Blocking Errors Only</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name, keyword..."
              className="w-full rounded-md border border-[#232B3A] bg-[#11161F] py-1.5 pl-8 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#232B3A] bg-[#11161F]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#232B3A] text-xs text-[#8B98AC]">
                <th className="px-4 py-3 font-medium">Code</th>
                <th className="px-3 py-3 font-medium">Card</th>
                <th className="px-3 py-3 font-medium">Type</th>
                <th className="px-3 py-3 text-right font-medium">{preset.resourceName}</th>
                <th className="px-3 py-3 text-right font-medium">Stats</th>
                <th className="px-3 py-3 font-medium">Keywords</th>
                <th className="px-3 py-3 text-center font-medium">NWO</th>
                <th className="px-3 py-3 font-medium">Integrity</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleSlice.map((card) => {
                const faction = preset.factions.find((f) => f.id === card.houseOrColor);
                const iss = issuesByCardId.get(card.id) ?? [];
                const errCount = iss.filter((i) => i.severity === 'ERROR').length;
                const warnCount = iss.filter((i) => i.severity === 'WARN').length;
                const nwoTotal = card.nwoComplexity.comprehension + card.nwoComplexity.board + card.nwoComplexity.strategic;
                return (
                  <tr
                    key={card.id}
                    className="h-10 border-b border-[#1A2230] last:border-b-0 transition-colors hover:bg-[#151B26]"
                  >
                    <td className="px-4 py-2 font-mono text-xs text-[#D4A14A]">{card.cardCode}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectCard(card)}
                        className="flex items-center gap-2 text-left font-medium text-[#F1F5F9] hover:text-[#E0B262]"
                      >
                        <HouseMark factionId={card.houseOrColor} color={faction?.color ?? '#94A3B8'} size={13} />
                        <span className="truncate max-w-[200px]">{card.name}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2 text-xs text-[#8B98AC]">{card.cardType}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-[#F1F5F9]">{card.cost}</td>
                    <td className="px-3 py-2 text-right font-mono text-xs text-[#CBD5E1]">
                      {card.cardType === 'UNIT'
                        ? `${card.power ?? 0}/${card.toughness ?? 0}${card.clueValue ? ` · ${card.clueValue}C` : ''}`
                        : card.clueValue ? `${card.clueValue}C` : '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#8B98AC]">
                      {card.keywords.length > 0 ? card.keywords.join(', ') : '—'}
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-xs text-[#CBD5E1]">{nwoTotal}</td>
                    <td className="px-3 py-2 text-xs">
                      {errCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[#F87171]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {errCount} error{errCount === 1 ? '' : 's'}
                        </span>
                      ) : warnCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {warnCount} note{warnCount === 1 ? '' : 's'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Valid
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {card.statusCode === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => onStatusChange(card.id, 'CUT_99')}
                          className="inline-flex items-center gap-1 text-xs text-[#8B98AC] transition-colors hover:text-[#F87171] whitespace-nowrap"
                        >
                          <Scissors className="h-3 w-3" />
                          Cut 99
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onStatusChange(card.id, 'ACTIVE')}
                          className="inline-flex items-center gap-1 text-xs text-[#86EFAC] transition-colors hover:text-[#4ADE80] whitespace-nowrap"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visibleSlice.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-[#64748B]">
                    No cards match the current filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredCards.length > visibleSlice.length && (
            <div className="border-t border-[#232B3A] px-4 py-2.5 text-xs text-[#8B98AC]">
              Showing first {visibleSlice.length} of {filteredCards.length} matching cards. Narrow search or faction filters to inspect specific slots.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
