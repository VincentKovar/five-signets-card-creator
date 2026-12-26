import { useMemo, useState } from 'react';
import { AlertTriangle, BookmarkPlus, Check, CheckCircle2, Copy, Download, ShieldCheck } from 'lucide-react';
import { CardDefinition, CatalogSnapshot, PresetConfig, ValidationIssue } from '../types/cardDsl';
import { computeCatalogDiff } from '../engine/catalogHash';

interface ManifestExportTabProps {
  cards: CardDefinition[];
  preset: PresetConfig;
  catalogHash: string;
  validationIssues: ValidationIssue[];
  canExport: boolean;
  snapshots: CatalogSnapshot[];
  onSaveSnapshot: (label: string) => void;
  onJumpToFix: () => void;
}

function downloadFile(filename: string, content: string, mime: string) {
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

export function ManifestExportTab({
  cards,
  preset,
  catalogHash,
  validationIssues,
  canExport,
  snapshots,
  onSaveSnapshot,
  onJumpToFix,
}: ManifestExportTabProps) {
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [compareSnapshotId, setCompareSnapshotId] = useState<string>(snapshots[0]?.id ?? '');
  const [copiedManifest, setCopiedManifest] = useState(false);

  const activeCards = useMemo(
    () =>
      cards
        .filter((c) => c.statusCode === 'ACTIVE')
        .sort((a, b) => a.cardCode.localeCompare(b.cardCode))
        .map((c) => ({ ...c, engineVersion: preset.engineVersion, cardCatalogHash: catalogHash })),
    [cards, preset.engineVersion, catalogHash]
  );

  const signedManifest = useMemo(
    () => ({
      manifestSchemaVersion: '1.0.0',
      preset: preset.id,
      engineVersion: preset.engineVersion,
      cardCatalogHash: catalogHash,
      generatedAt: new Date().toISOString(),
      counts: {
        active: activeCards.length,
        units: activeCards.filter((c) => c.cardType === 'UNIT').length,
        nonUnits: activeCards.filter((c) => c.cardType !== 'UNIT').length,
        reserve: cards.length - activeCards.length,
      },
      formats: preset.formats,
      cards: activeCards,
    }),
    [preset, catalogHash, activeCards, cards.length]
  );

  const manifestJson = useMemo(() => JSON.stringify(signedManifest, null, 2), [signedManifest]);

  const csvContent = useMemo(() => {
    const header = ['cardCode', 'name', 'houseOrColor', 'rarity', 'cardType', 'cost', 'power', 'toughness', 'clueValue', 'keywords', 'formats', 'nwoTotal', 'engineVersion', 'cardCatalogHash'];
    const escape = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = activeCards.map((c) => [
      c.cardCode,
      c.name,
      c.houseOrColor,
      c.rarity,
      c.cardType,
      c.cost,
      c.power ?? '',
      c.toughness ?? '',
      c.clueValue ?? '',
      c.keywords.join('|'),
      c.formats.join('|'),
      c.nwoComplexity.comprehension + c.nwoComplexity.board + c.nwoComplexity.strategic,
      c.engineVersion,
      c.cardCatalogHash,
    ]);
    return [header.join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  }, [activeCards]);

  const selectedSnapshot = snapshots.find((s) => s.id === compareSnapshotId) ?? snapshots[0];
  const diffs = useMemo(() => {
    if (!selectedSnapshot) return [];
    return computeCatalogDiff(selectedSnapshot.cards, activeCards);
  }, [selectedSnapshot, activeCards]);

  const errorCount = validationIssues.filter((i) => i.severity === 'ERROR').length;

  const handleCopyManifest = async () => {
    try {
      await navigator.clipboard.writeText(manifestJson);
      setCopiedManifest(true);
      setTimeout(() => setCopiedManifest(false), 1800);
    } catch {
      // Clipboard unavailable in iframe
    }
  };

  const handleSave = () => {
    onSaveSnapshot(snapshotLabel.trim() || `${preset.shortLabel} · ${activeCards.length} cards`);
    setSnapshotLabel('');
  };

  const rulesEngineContract = `import manifest from './${preset.id.toLowerCase()}-manifest.json';
import { computeCardCatalogHash } from './engine/catalogHash';
import { executeDeclarativeEffects } from './engine/dslValidator';

export async function bootAuthoritativeRulesEngine() {
  const verifiedHash = await computeCardCatalogHash(manifest.cards);
  if (verifiedHash !== manifest.cardCatalogHash) {
    throw new Error('Catalog integrity mismatch: expected ' + manifest.cardCatalogHash);
  }
  return {
    engineVersion: manifest.engineVersion,
    cardCatalogHash: verifiedHash,
    cardCount: manifest.cards.length,
    resolveTrigger: (cardCode: string, trigger: 'ON_PLAY' | 'ON_CRACK' | 'ON_INTERCEPT' | 'ON_TURN_START' | 'REPLACEMENT' | 'STATIC') => {
      const card = manifest.cards.find((c) => c.cardCode === cardCode);
      if (!card) throw new Error('Unknown cardCode: ' + cardCode);
      return executeDeclarativeEffects(card, trigger, { turn: 1, clues: 0, deckSize: 30 });
    },
  };
}`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Manifest Export &amp; Hash Diff
          </h1>
          <p className="mt-1 text-sm text-[#8B98AC]">
            Generate a canonical SHA-256 catalog manifest stamped with engineVersion {preset.engineVersion}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canExport}
            onClick={() => downloadFile(`${preset.id.toLowerCase()}-catalog.csv`, csvContent, 'text/csv;charset=utf-8')}
            className="flex items-center gap-1.5 rounded-md border border-[#232B3A] bg-[#11161F] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#D4A14A] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => downloadFile(`${preset.id.toLowerCase()}-manifest.json`, manifestJson, 'application/json')}
            className="flex items-center gap-1.5 rounded-md bg-[#D4A14A] px-4 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export Signed JSON
          </button>
        </div>
      </div>

      {/* Integrity Banner */}
      <div className={`flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4 ${canExport ? 'border-[#224432] bg-[#0E1E17]' : 'border-[#7F1D1D] bg-[#241315]'}`}>
        <div className="flex items-center gap-3">
          {canExport ? (
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#4ADE80]" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#F87171]" />
          )}
          <div>
            <div className={`text-sm font-medium ${canExport ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}`}>
              {canExport
                ? 'Export unlocked: keyword parity, NWO caps, and declarative checks passed.'
                : `Export blocked: ${errorCount} blocking validation error${errorCount === 1 ? '' : 's'} must be resolved first.`}
            </div>
            <div className="mt-0.5 font-mono text-xs text-[#CBD5E1] break-all">
              SHA-256 cardCatalogHash: {catalogHash}
            </div>
          </div>
        </div>
        {!canExport && (
          <button
            type="button"
            onClick={onJumpToFix}
            className="rounded-md bg-[#F87171] px-3 py-1.5 text-xs font-semibold text-[#0B0E14] hover:bg-[#FCA5A5] whitespace-nowrap shrink-0"
          >
            Inspect Errors
          </button>
        )}
      </div>

      {/* Snapshot Saver & Diff Viewer */}
      <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Baseline Snapshots &amp; Diff Viewer</h2>
            <p className="text-xs text-[#8B98AC]">Pin the current hash to compare future card edits, additions, or 99-cuts.</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={snapshotLabel}
              onChange={(e) => setSnapshotLabel(e.target.value)}
              placeholder="Snapshot label (e.g. Playtest v1)"
              className="rounded-md border border-[#232B3A] bg-[#0B0E14] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 rounded-md border border-[#D4A14A]/60 bg-[#D4A14A]/10 px-3 py-1.5 text-xs font-medium text-[#E0B262] hover:bg-[#D4A14A]/20 whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              Save Baseline
            </button>
          </div>
        </div>

        {snapshots.length === 0 ? (
          <div className="mt-4 rounded-md border border-dashed border-[#232B3A] p-6 text-center text-sm text-[#64748B]">
            No baseline snapshots saved yet. Save one to track catalog hash diffs over time.
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-[#8B98AC]">
                Compare current catalog against:
                <select
                  value={selectedSnapshot?.id ?? ''}
                  onChange={(e) => setCompareSnapshotId(e.target.value)}
                  className="rounded border border-[#232B3A] bg-[#0B0E14] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                >
                  {snapshots.map((snap) => (
                    <option key={snap.id} value={snap.id}>
                      {snap.label} ({snap.cardCatalogHash.slice(0, 10)}...)
                    </option>
                  ))}
                </select>
              </label>
              <span className="font-mono text-xs text-[#8B98AC]">
                {diffs.length === 0 ? 'Hashes match (0 changes)' : `${diffs.length} card change${diffs.length === 1 ? '' : 's'}`}
              </span>
            </div>

            {diffs.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-[#232B3A] bg-[#0B0E14] px-4 py-3 text-xs text-[#4ADE80]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Current catalog is byte-for-byte identical to baseline snapshot.</span>
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto rounded-md border border-[#232B3A] bg-[#0B0E14]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1A2230] text-[#8B98AC]">
                      <th className="px-3 py-2 font-medium">Change</th>
                      <th className="px-3 py-2 font-medium">Code</th>
                      <th className="px-3 py-2 font-medium">Card</th>
                      <th className="px-3 py-2 font-medium">Changed Fields</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diffs.map((d) => (
                      <tr key={d.cardCode} className="border-b border-[#1A2230] last:border-b-0">
                        <td className="px-3 py-2 font-mono">
                          <span className={d.kind === 'ADDED' ? 'text-[#4ADE80]' : d.kind === 'REMOVED' ? 'text-[#F87171]' : 'text-[#FBBF24]'}>
                            {d.kind}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[#D4A14A]">{d.cardCode}</td>
                        <td className="px-3 py-2 text-[#F1F5F9]">{d.cardName}</td>
                        <td className="px-3 py-2 font-mono text-[#8B98AC]">{d.changedFields.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Signed Manifest JSON & RulesEngine Contract */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#F1F5F9]">Signed Manifest JSON Preview</h3>
            <button
              type="button"
              onClick={handleCopyManifest}
              className="flex items-center gap-1 rounded border border-[#232B3A] px-2.5 py-1.5 text-xs text-[#CBD5E1] hover:border-[#D4A14A]"
            >
              {copiedManifest ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
          </div>
          <pre className="mt-3 max-h-96 overflow-auto rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
            {manifestJson.slice(0, 12000)}
            {manifestJson.length > 12000 ? '\n... (truncated in preview; download full JSON for all cards)' : ''}
          </pre>
        </section>

        <section className="rounded-lg border border-[#232B3A] bg-[#11161F] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[#F1F5F9]">Server-Authoritative RulesEngine Contract</h3>
            <span className="font-mono text-xs text-[#64748B]">Pure TypeScript</span>
          </div>
          <pre className="mt-3 max-h-96 overflow-auto rounded-md border border-[#232B3A] bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
            {rulesEngineContract}
          </pre>
        </section>
      </div>
    </div>
  );
}
