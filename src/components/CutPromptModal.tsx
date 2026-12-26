import { useMemo, useState } from 'react';
import { Scissors, Search, X } from 'lucide-react';
import { CardDefinition, PresetConfig } from '../types/cardDsl';
import { HouseMark } from './HouseMark';

interface CutPromptModalProps {
  incomingCards: CardDefinition[];
  activeCards: CardDefinition[];
  preset: PresetConfig;
  onConfirmCut: (cutCardIds: string[]) => void;
  onCancel: () => void;
}

/**
 * Enforces Mark Rosewater's "creation comes hand in hand with destruction" law:
 * when the set skeleton is locked, adding N active cards prompts cutting N cards to 99 reserve.
 */
export function CutPromptModal({
  incomingCards,
  activeCards,
  preset,
  onConfirmCut,
  onCancel,
}: CutPromptModalProps) {
  const requiredCuts = incomingCards.filter((c) => c.statusCode === 'ACTIVE').length;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeCards.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.cardCode.toLowerCase().includes(q) ||
        c.houseOrColor.toLowerCase().includes(q)
      );
    });
  }, [activeCards, query]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= requiredCuts) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-labelledby="cut-modal-title">
      <div className="w-full max-w-2xl rounded-lg border border-[#232B3A] bg-[#11161F] text-[#F1F5F9]">
        <div className="flex items-start justify-between gap-4 border-b border-[#232B3A] p-5">
          <div>
            <h2 id="cut-modal-title" className="font-display text-xl font-semibold tracking-tight">
              Creation requires a 99-cut
            </h2>
            <p className="mt-1 text-sm text-[#8B98AC]">
              This skeleton is locked. Adding {requiredCuts} active card{requiredCuts === 1 ? '' : 's'} ({incomingCards.map((c) => c.name).join(', ')}) requires moving {requiredCuts} existing card{requiredCuts === 1 ? '' : 's'} to the 99 reserve bucket.
            </p>
          </div>
          <button
            onClick={onCancel}
            className="rounded-md p-1.5 text-[#8B98AC] transition-colors hover:bg-[#1A2230] hover:text-[#F1F5F9]"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search active cards to cut..."
                className="w-full rounded-md border border-[#232B3A] bg-[#0B0E14] py-2 pl-9 pr-3 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#D4A14A] focus:outline-none"
              />
            </div>
            <span className="shrink-0 font-mono text-xs text-[#8B98AC]">
              Selected {selectedIds.length} / {requiredCuts}
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border border-[#232B3A] bg-[#0B0E14]">
            {filtered.map((card) => {
              const faction = preset.factions.find((f) => f.id === card.houseOrColor);
              const isSelected = selectedIds.includes(card.id);
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => toggle(card.id)}
                  className={`flex w-full items-center justify-between gap-3 border-b border-[#1A2230] px-3 py-2.5 text-left text-sm transition-colors last:border-b-0 ${
                    isSelected ? 'bg-[#D4A14A]/15 text-[#F8FAFC]' : 'hover:bg-[#141A24]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <HouseMark factionId={card.houseOrColor} color={faction?.color ?? '#94A3B8'} />
                    <span className="font-mono text-xs text-[#D4A14A]">{card.cardCode}</span>
                    <span className="truncate font-medium">{card.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs text-[#8B98AC]">
                    <span>{card.cardType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">Cost {card.cost}</span>
                    {isSelected && <Scissors className="h-3.5 w-3.5 text-[#D4A14A]" />}
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="p-6 text-center text-sm text-[#64748B]">No matching active cards.</div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#232B3A] px-5 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[#232B3A] px-4 py-2 text-sm font-medium text-[#CBD5E1] transition-colors hover:bg-[#171D28] whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedIds.length !== requiredCuts}
            onClick={() => onConfirmCut(selectedIds)}
            className="rounded-md bg-[#D4A14A] px-4 py-2 text-sm font-semibold text-[#0B0E14] transition-colors hover:bg-[#E0B262] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Move to 99 &amp; Add Card
          </button>
        </div>
      </div>
    </div>
  );
}
