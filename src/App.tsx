import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, RotateCcw, Unlock } from 'lucide-react';
import {
  CardDefinition,
  CatalogSnapshot,
  DevStatusCode,
  HistoryEntry,
  MechanicDef,
  SystemPreset,
} from './types/cardDsl';
import { getPresetConfig, SYSTEM_PRESETS } from './data/presets';
import {
  createPresetStarterSkeleton,
  createStarterMechanics,
  expandCatalogPool,
} from './data/starterSkeleton';
import { computeCardCatalogHash } from './engine/catalogHash';
import { autoCompileKeywordEffects, validateCatalog } from './engine/dslValidator';
import { SkeletonTab } from './components/SkeletonTab';
import { StudioTab } from './components/StudioTab';
import { BalanceLabTab } from './components/BalanceLabTab';
import { ManifestExportTab } from './components/ManifestExportTab';
import { CardDetailDrawer } from './components/CardDetailDrawer';
import { CutPromptModal } from './components/CutPromptModal';

type TabId = 'SKELETON' | 'STUDIO' | 'BALANCE' | 'EXPORT';

const STORAGE_KEY = 'signets-and-bolts-studio:v1';

interface PersistedState {
  presetId: SystemPreset;
  cardsByPreset: Record<SystemPreset, CardDefinition[]>;
  mechanics: MechanicDef[];
  snapshots: CatalogSnapshot[];
  isLocked: boolean;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed?.cardsByPreset?.FIVE_SIGNETS?.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean starter seed if storage is corrupted
  }
  return {
    presetId: 'FIVE_SIGNETS',
    cardsByPreset: {
      FIVE_SIGNETS: createPresetStarterSkeleton('FIVE_SIGNETS'),
      MTG: createPresetStarterSkeleton('MTG'),
      LORCANA: createPresetStarterSkeleton('LORCANA'),
      CUSTOM: createPresetStarterSkeleton('CUSTOM'),
    },
    mechanics: createStarterMechanics(),
    snapshots: [],
    isLocked: false,
  };
}

export default function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() => loadInitialState());
  const [activeTab, setActiveTab] = useState<TabId>('SKELETON');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [catalogHash, setCatalogHash] = useState<string>('computing...');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [pendingAddition, setPendingAddition] = useState<{ cards: CardDefinition[]; label: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const preset = useMemo(() => getPresetConfig(persisted.presetId), [persisted.presetId]);
  const cards = useMemo(
    () => persisted.cardsByPreset[persisted.presetId] ?? [],
    [persisted.cardsByPreset, persisted.presetId]
  );

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      // Ignore quota errors cleanly
    }
  }, [persisted]);

  // Compute canonical SHA-256 hash whenever active cards change
  useEffect(() => {
    let cancelled = false;
    computeCardCatalogHash(cards).then((hash) => {
      if (!cancelled) setCatalogHash(hash);
    });
    return () => {
      cancelled = true;
    };
  }, [cards]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((curr) => (curr === msg ? null : curr)), 2800);
  }, []);

  const commitCards = useCallback(
    (nextCards: CardDefinition[], label: string) => {
      setHistory((prev) => [
        { id: `hist-${Date.now()}`, timestamp: Date.now(), label, cards },
        ...prev.slice(0, 19),
      ]);
      setPersisted((prev) => ({
        ...prev,
        cardsByPreset: { ...prev.cardsByPreset, [prev.presetId]: nextCards },
      }));
    },
    [cards]
  );

  const validation = useMemo(() => validateCatalog(cards, preset), [cards, preset]);

  const selectedCard = useMemo(
    () => (selectedCardId ? cards.find((c) => c.id === selectedCardId) ?? null : null),
    [cards, selectedCardId]
  );

  const handlePresetSwitch = (nextPreset: SystemPreset) => {
    setSelectedCardId(null);
    setHistory([]);
    setPersisted((prev) => ({ ...prev, presetId: nextPreset }));
    showNotice(`Switched preset to ${SYSTEM_PRESETS[nextPreset].label}`);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const [latest, ...rest] = history;
    setHistory(rest);
    setPersisted((prev) => ({
      ...prev,
      cardsByPreset: { ...prev.cardsByPreset, [prev.presetId]: latest.cards },
    }));
    showNotice(`Undid: ${latest.label}`);
  };

  const handleAddCardsRequest = (newCards: CardDefinition[], sourceLabel: string) => {
    const incomingActive = newCards.filter((c) => c.statusCode === 'ACTIVE');
    const existingActive = cards.filter((c) => c.statusCode === 'ACTIVE');
    if (persisted.isLocked && incomingActive.length > 0 && existingActive.length >= incomingActive.length) {
      setPendingAddition({ cards: newCards, label: sourceLabel });
      return;
    }
    commitCards([...cards, ...newCards], sourceLabel);
    showNotice(sourceLabel);
  };

  const handleConfirmCut = (cutCardIds: string[]) => {
    if (!pendingAddition) return;
    const cutSet = new Set(cutCardIds);
    const updatedExisting = cards.map((c) =>
      cutSet.has(c.id) ? { ...c, statusCode: 'CUT_99' as DevStatusCode } : c
    );
    commitCards([...updatedExisting, ...pendingAddition.cards], `${pendingAddition.label} (with ${cutCardIds.length} cut to 99)`);
    showNotice(`Moved ${cutCardIds.length} card(s) to 99 reserve and added new card(s).`);
    setPendingAddition(null);
  };

  const handleExpandPool = (targetSize: 100 | 500) => {
    const expanded = expandCatalogPool(cards, targetSize, preset);
    commitCards(expanded, `Expand pool to ${targetSize} cards`);
    showNotice(`Expanded ${preset.label} pool to ${targetSize} active cards.`);
  };

  const handleStatusChange = (cardId: string, nextStatus: DevStatusCode) => {
    const target = cards.find((c) => c.id === cardId);
    if (!target) return;
    const nextCards = cards.map((c) => (c.id === cardId ? { ...c, statusCode: nextStatus } : c));
    commitCards(nextCards, `${nextStatus === 'CUT_99' ? 'Cut' : 'Restore'} ${target.cardCode}`);
    showNotice(
      nextStatus === 'CUT_99'
        ? `Moved ${target.cardCode} (${target.name}) to 99 reserve.`
        : `Restored ${target.cardCode} (${target.name}) to Active.`
    );
  };

  const handleQuickAddSlot = (houseId: string, cost: number, cardType: CardDefinition['cardType']) => {
    const faction = preset.factions.find((f) => f.id === houseId) ?? preset.factions[0];
    const used = new Set(cards.map((c) => c.cardCode));
    let slot = cards.length + 1;
    let code = `C${faction.code}${String(slot).padStart(2, '0')}`;
    while (used.has(code)) {
      slot++;
      code = `C${faction.code}${String(slot).padStart(2, '0')}`;
    }
    const newCard: CardDefinition = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cardCode: code,
      statusCode: 'ACTIVE',
      preset: preset.id,
      houseOrColor: faction.id,
      rarity: preset.rarities[0].code,
      name: `${faction.label} ${cost}-Cost Slot`,
      cost,
      cardType,
      power: cardType === 'UNIT' ? Math.max(1, cost) : undefined,
      toughness: cardType === 'UNIT' ? Math.max(1, cost + 1) : undefined,
      clueValue: cardType === 'UNIT' && cost >= 2 ? 1 : undefined,
      formats: [preset.formats[0]],
      engineVersion: preset.engineVersion,
      cardCatalogHash: catalogHash,
      keywords: [],
      effects: cardType !== 'UNIT' ? [{ trigger: 'ON_PLAY', conditions: [], duration: { kind: 'INSTANT' }, modifiers: [], actions: [{ type: 'GAIN_CLUES', targetScope: 'SELF', amount: 1 }] }] : [],
      nwoComplexity: { comprehension: 1, board: 1, strategic: 1 },
      rulesText: `Draft slot created from ${faction.label} curve matrix.`,
    };
    handleAddCardsRequest([newCard], `Add ${code}`);
  };

  const handleFixAllParity = () => {
    const fixed = cards.map((c) => autoCompileKeywordEffects(c, preset));
    commitCards(fixed, 'Auto-compile keyword guards');
    showNotice('Compiled missing KEYWORD_GUARD effects across catalog.');
  };

  const handleSaveCard = (updated: CardDefinition, label: string) => {
    const nextCards = cards.map((c) => (c.id === updated.id ? updated : c));
    commitCards(nextCards, label);
    showNotice(`Saved ${updated.cardCode} (${updated.name}).`);
    setSelectedCardId(null);
  };

  const handleDeleteCard = (cardId: string) => {
    const target = cards.find((c) => c.id === cardId);
    commitCards(cards.filter((c) => c.id !== cardId), `Delete ${target?.cardCode ?? cardId}`);
    setSelectedCardId(null);
    showNotice('Deleted card from workbench.');
  };

  const handleSaveSnapshot = (label: string) => {
    const snapshot: CatalogSnapshot = {
      id: `snap-${Date.now()}`,
      label,
      preset: preset.id,
      engineVersion: preset.engineVersion,
      cardCatalogHash: catalogHash,
      createdAt: new Date().toISOString(),
      cardCount: cards.filter((c) => c.statusCode === 'ACTIVE').length,
      cards: structuredClone(cards.filter((c) => c.statusCode === 'ACTIVE')),
    };
    setPersisted((prev) => ({ ...prev, snapshots: [snapshot, ...prev.snapshots].slice(0, 12) }));
    showNotice(`Saved baseline snapshot (${catalogHash.slice(0, 8)}...).`);
  };

  const handleResetSkeleton = () => {
    const fresh = createPresetStarterSkeleton(preset.id);
    commitCards(fresh, `Reset ${preset.shortLabel} skeleton`);
    showNotice(`Reset ${preset.label} to starter skeleton.`);
  };

  const navItems: Array<{ id: TabId; label: string }> = [
    { id: 'SKELETON', label: 'Skeleton' },
    { id: 'STUDIO', label: 'Studio' },
    { id: 'BALANCE', label: 'Balance Lab' },
    { id: 'EXPORT', label: 'Manifest' },
  ];

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F1F5F9]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#232B3A] bg-[#0B0E14]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-8 px-6 py-4">
          <button
            type="button"
            onClick={() => setActiveTab('SKELETON')}
            className="font-display text-lg font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0"
          >
            Signets &amp; Bolts Studio
          </button>

          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`border-b-2 pb-0.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#D4A14A] text-[#F1F5F9]'
                      : 'border-transparent text-[#8B98AC] hover:text-[#F1F5F9]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setActiveTab('EXPORT')}
            className="rounded-md bg-[#D4A14A] px-4 py-2 text-xs font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] whitespace-nowrap shrink-0"
          >
            Export Manifest
          </button>
        </div>
      </header>

      {/* Workspace Controls Toolbar (below header) */}
      <div className="border-b border-[#1A2230] bg-[#0E121A]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-6 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[#8B98AC]">
              <span>System</span>
              <select
                value={persisted.presetId}
                onChange={(e) => handlePresetSwitch(e.target.value as SystemPreset)}
                className="rounded border border-[#232B3A] bg-[#11161F] px-2.5 py-1 text-xs font-medium text-[#F1F5F9] focus:border-[#D4A14A] focus:outline-none"
              >
                {Object.values(SYSTEM_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <span aria-hidden="true" className="text-[#334055]">·</span>
            <span className="text-[#8B98AC]">
              {preset.resourceName} · {preset.winConditionLabel} {preset.winTarget}
            </span>
            <span aria-hidden="true" className="text-[#334055]">·</span>
            <span className="font-mono text-[#8B98AC]" title={catalogHash}>
              Hash {catalogHash.slice(0, 17)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPersisted((prev) => ({ ...prev, isLocked: !prev.isLocked }))}
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                persisted.isLocked
                  ? 'border-[#D4A14A]/60 bg-[#D4A14A]/15 text-[#E0B262]'
                  : 'border-[#232B3A] bg-[#11161F] text-[#8B98AC] hover:text-[#F1F5F9]'
              }`}
              title="When locked, adding an active card requires cutting an existing card to 99 reserve."
            >
              {persisted.isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {persisted.isLocked ? 'Set Locked (99-Cut Rule)' : 'Set Unlocked'}
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="flex items-center gap-1.5 rounded border border-[#232B3A] bg-[#11161F] px-2.5 py-1 text-[#CBD5E1] transition-colors hover:border-[#334055] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              Undo{history.length > 0 ? ` (${history.length})` : ''}
            </button>
            <button
              type="button"
              onClick={handleResetSkeleton}
              className="rounded border border-[#232B3A] bg-[#11161F] px-2.5 py-1 text-[#8B98AC] transition-colors hover:text-[#F1F5F9] whitespace-nowrap shrink-0"
            >
              Reset Seed
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-[1360px] px-6 py-8">
        {activeTab === 'SKELETON' && (
          <SkeletonTab
            cards={cards}
            preset={preset}
            issuesByCardId={validation.byCardId}
            isLocked={persisted.isLocked}
            onSelectCard={(card) => setSelectedCardId(card.id)}
            onExpandPool={handleExpandPool}
            onStatusChange={handleStatusChange}
            onQuickAddSlot={handleQuickAddSlot}
            onFixAllParity={handleFixAllParity}
            onNavigateStudio={() => setActiveTab('STUDIO')}
          />
        )}

        {activeTab === 'STUDIO' && (
          <StudioTab
            cards={cards}
            preset={preset}
            mechanics={persisted.mechanics}
            onAddCards={handleAddCardsRequest}
            onAddMechanic={(mech) => {
              setPersisted((prev) => ({ ...prev, mechanics: [mech, ...prev.mechanics] }));
              showNotice(`Added mechanic "${mech.name}".`);
            }}
            onDeleteMechanic={(id) => {
              setPersisted((prev) => ({ ...prev, mechanics: prev.mechanics.filter((m) => m.id !== id) }));
            }}
          />
        )}

        {activeTab === 'BALANCE' && (
          <BalanceLabTab
            cards={cards}
            preset={preset}
            catalogHash={catalogHash}
            onSelectCard={(card) => setSelectedCardId(card.id)}
            onApplyFix={(updatedCard, label) => {
              const nextCards = cards.map((c) => (c.id === updatedCard.id ? updatedCard : c));
              commitCards(nextCards, label);
              showNotice(`Applied ${label} — catalog hash updated.`);
            }}
          />
        )}

        {activeTab === 'EXPORT' && (
          <ManifestExportTab
            cards={cards}
            preset={preset}
            catalogHash={catalogHash}
            validationIssues={validation.issues}
            canExport={validation.canExport}
            snapshots={persisted.snapshots.filter((s) => s.preset === preset.id)}
            onSaveSnapshot={handleSaveSnapshot}
            onJumpToFix={() => setActiveTab('SKELETON')}
          />
        )}
      </main>

      {/* Quiet Toast Feedback */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-[#232B3A] bg-[#171D28] px-4 py-2.5 text-xs font-medium text-[#F1F5F9]"
        >
          {notice}
        </div>
      )}

      {/* Inspector Drawer */}
      <CardDetailDrawer
        card={selectedCard}
        preset={preset}
        issues={selectedCard ? validation.byCardId.get(selectedCard.id) ?? [] : []}
        onClose={() => setSelectedCardId(null)}
        onSave={handleSaveCard}
        onDelete={handleDeleteCard}
      />

      {/* Locked-Set 99-Cut Prompt Modal */}
      {pendingAddition && (
        <CutPromptModal
          incomingCards={pendingAddition.cards}
          activeCards={cards.filter((c) => c.statusCode === 'ACTIVE')}
          preset={preset}
          onConfirmCut={handleConfirmCut}
          onCancel={() => setPendingAddition(null)}
        />
      )}
    </div>
  );
}
