<div align="center">

![Signets & Bolts Studio](docs/assets/architecture-banner.svg)

<p>
  <strong>Production TCG Set-Design Workbench, Mathematical Balance Auditor &amp; Declarative DSL Compiler</strong>
</p>

<p>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x%20%2F%207.x-11161F?style=flat-square&logo=typescript&logoColor=D4A14A"/>
  <img alt="React 19" src="https://img.shields.io/badge/React-19-11161F?style=flat-square&logo=react&logoColor=78A6D8"/>
  <img alt="Vite" src="https://img.shields.io/badge/Vite-8.3-11161F?style=flat-square&logo=vite&logoColor=E0B262"/>
  <img alt="Express" src="https://img.shields.io/badge/Backend-Express%20%2B%20%40google%2Fgenai-11161F?style=flat-square&logo=express&logoColor=6FB58A"/>
  <img alt="Declarative DSL" src="https://img.shields.io/badge/DSL-Zero--eval%20%C2%B7%20SHA--256-11161F?style=flat-square"/>
  <img alt="Engine Contract" src="https://img.shields.io/badge/Engine%20Contract-v2.4.0-0E1E17?style=flat-square&color=224432"/>
</p>

<p>
  <a href="#01-origins--design-philosophy">Origins</a> ·
  <a href="#02-how-signets--bolts-is-original">Differentiation</a> ·
  <a href="#03-the-math--formal-guarantees">The Math</a> ·
  <a href="#04-architecture--dsl-pipeline">Architecture</a> ·
  <a href="#05-core-functions--workflows">Workflows</a> ·
  <a href="#06-why-this-engine-matters-for-creating--testing-mechanics">Mechanic Testing</a> ·
  <a href="#07-roadmap--five-signets-integration">Five Signets Bridge</a> ·
  <a href="#09-code-review--audit-report-2026-12-26">Audit</a> ·
  <a href="#10-changelog--ongoing-updates">Changelog</a>
</p>

</div>

---

## Executive Summary

**Signets & Bolts Studio** is a full-stack trading card game (TCG) design workbench built to close the gap between *creative card design* and *deterministic server-authoritative game engines*.

Instead of treating spreadsheets, design docs, AI brainstorms, and rules code as four disconnected tools that drift out of sync, Signets & Bolts Studio unifies them into a single closed-loop engineering pipeline: every card slot lives inside a **strictly declarative TypeScript DSL**, passes automated **New World Order (NWO)** and **keyword-parity guards**, undergoes **closed-form power-budget math** and **deterministic bot simulation**, and exports as a **canonical SHA-256 signed manifest** ready to drop into a live game client or Web Worker.

It defaults to **Five Signets** (a 20-Clue, Wax-economy digital TCG spanning Houses Solis, Lantern, Verdant, Cairn, and Anvil) and ships with swappable presets for **Magic: The Gathering**, **Disney Lorcana**, and **Custom TCGs**.

> **Lorcana mode: simplified illustration**
>
> The Lorcana mechanics and math in this prototype are a mix of assumptions and estimates. Inkable isn't part of the score, and Location cards aren't supported. Only four keywords are listed: Ward, Evasive, Rush and Bodyguard. Others, such as Shift or Singer, get a generic score.
>
> Magic: The Gathering and Disney Lorcana are used for illustration only. This project is not affiliated with or endorsed by Disney, Ravensburger or Wizards of the Coast. The scoring math is the project's own.
>
> For more on how Magic sets are designed, see Mark Rosewater's Making Magic column, [Nuts & Bolts #18: Layering Your Mechanics](https://magic.wizards.com/en/news/making-magic/nuts-and-bolts-18-layering-your-mechanics).

---

## 01. Origins & Design Philosophy

Signets & Bolts Studio grew out of two real-world concepts:

1. **Mark Rosewater's *Nuts & Bolts* & *New World Order*** — Decades of professional TCG set architecture teach that great sets are built inside intentional constraints: balanced slot ratios (~50% creatures/agents to ~50% non-unit answers/supports), deliberate faction asymmetry around a mean, temporary development buckets (`00` notes, `88` candidates, `99` cuts), and complexity caps at common so new players aren't crushed by board-state math.
2. **Digital Production Failure Modes** — On a 500+ card digital TCG, the most expensive bugs rarely come from art or copy. They come from *silent drift*: a card text lists `Ward` or `Clue-Lock` with an empty `effects[]` array, an AI draft invents an unimplemented keyword, a common slips in with three nested triggers, or a replay breaks because nobody pinned which catalog version generated a match.

Signets & Bolts Studio codifies *both* disciplines directly in software: **Rosewater's design laws become static type checks, UI guardrails, and mathematical audits.**

---

## 02. How Signets & Bolts Is Original

Plenty of tools can generate card flavor text or track cards in a table. Signets & Bolts Studio takes a fundamentally different engineering stance:

| Dimension | Traditional Spreadsheets / Card Mockup Tools | Generic AI Card Generators | **Signets & Bolts Studio** |
| :--- | :--- | :--- | :--- |
| **Executable Rules Parity** | Manual prose only; rules engineers translate later | Emits text strings or unverified JSON | **Blocks export** if any listed keyword lacks a matching `KEYWORD_GUARD` modifier + action inside `effects[]` |
| **Security & Determinism** | N/A | Often outputs arbitrary code snippets | **Strictly declarative, zero-`eval` DSL** — static scanner rejects `eval`, `Function`, timers, DOM/Node globals |
| **Creation vs. Destruction** | Easy to bloat a set endlessly | Generates unbounded lists | **Locked-Set `99`-Cut Enforcement** — adding `N` active cards prompts moving `N` cards into the `CUT_99` reserve bucket |
| **AI Quality Gate** | None | Single-shot output, silent hallucinations | **Bounded self-healing loop** (`generateValidatedCard`): validates output with `validateCard()` and performs at most 1 retry fed with exact `[rule]` error diagnostics |
| **Balance Feedback** | Gut feel or opaque "power score" | No mathematical grounding | **Traceable closed-form Fix Solver** — computes exact `Cost`, `Stats`, `Clue`, `Keyword`, and `Effect` deltas and **re-runs `computePowerAudit()`** to prove `BALANCED` before offering 1-click Apply |
| **Catalog Versioning** | File names like `set_final_v7.xlsx` | None | **Canonical SHA-256 `cardCatalogHash`** + `engineVersion` stamp, baseline snapshot diff viewer, and pinned `MatchReplayFixture` export |
| **CI Test Generation** | Written by hand (or skipped) | None | Generates downloadable **`edgeCases.test.ts`** suites verifying hash integrity, keyword guards, cost-shift taxes, and replacement loop caps |

---

## 03. The Math & Formal Guarantees

Every quantitative verdict in Signets & Bolts Studio is transparent, reproducible, and directly inspectable in code.

### A. Power-Budget Model (`computePowerAudit`)

Each system preset defines explicit linear weights `w` (`src/data/presets.ts`):

$$\text{Expected}(c) = b_0 + \text{cost}(c) \cdot m_{\text{cost}}$$

$$\text{Actual}(c) = \text{TypeBase}(c) + \text{Clue}(c) \cdot w_{\text{clue}} + \sum_{k \in \text{keywords}} w_k + n_{\text{eff}} \cdot w_{\text{eff}}$$

For **Units**, $\text{TypeBase}(c) = \text{power} \cdot w_P + \text{toughness} \cdot w_T$.  
For **Non-Units**, $\text{TypeBase}(c)$ uses the preset's Action, Imprint, or Relic baseline bonus. Non-keyword action steps are counted separately from keyword guards so adding a `KEYWORD_GUARD` never double-counts a keyword's power weight.

The signed residual is:

$$\Delta(c) = \text{Actual}(c) - \text{Expected}(c)$$

#### Preset Weights & Verdict Thresholds

| Preset | Resource / Win | $b_0$ | $m_{\text{cost}}$ | $w_P / w_T$ | $w_{\text{clue}}$ | $w_{\text{eff}}$ | `UNDERPOWERED` | `PUSHED` | `BROKEN` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Five Signets** | Wax · 20 Clues | `1.4` | `2.00` | `1.00 / 0.90` | `1.80` | `0.65` | $\le -2.0$ | $\ge +2.0$ | $\ge +3.6$ |
| **Magic: The Gathering** | Mana · 20 Life | `1.2` | `2.10` | `1.10 / 0.90` | `1.50` | `0.70` | $\le -2.2$ | $\ge +2.1$ | $\ge +3.8$ |
| **Disney Lorcana** | Ink · 20 Lore | `1.0` | `2.25` | `0.90 / 0.85` | `1.90` | `0.65` | $\le -2.0$ | $\ge +2.0$ | $\ge +3.5$ |
| **Other Custom TCG** | Energy · 15 VP | `1.2` | `2.00` | `1.00 / 1.00` | `1.80` | `0.60` | $\le -2.0$ | $\ge +2.0$ | $\ge +3.5$ |

> **`BALANCED`** is the open interval strictly between `underpoweredDelta` and `pushedDelta`.

### B. Mathematically Traceable Fix Solver (`generateUnderpoweredFixSuggestions`)

For every `UNDERPOWERED` card, the studio computes up to **4 distinct closed-form candidate fixes**, ranks `BALANCED` results by $|\Delta'|$ (closest to zero), and **re-executes `computePowerAudit(candidate, preset)`** so every before → after number is provably exact:

1. **Cost Reduction (`COST`)** — Smallest integer drop $d \ge 1$ lowering budget by $-d \cdot m_{\text{cost}}$ so $\Delta' = \Delta + d \cdot m_{\text{cost}} \in \text{BALANCED}$.
2. **Stat Bump (`STATS`, Units)** — Minimal total integer increase $(\Delta P + \Delta T)$ with $|\Delta P - \Delta T| \le 2$ maximizing proximity to $\Delta' = 0$.
3. **Clue Bump (`CLUE`)** — Smallest integer Clue increase $\Delta C$ (up to cap `4`) adding $+\Delta C \cdot w_{\text{clue}}$.
4. **Catalog Keyword (`KEYWORD`)** — Best unused preset keyword within the card's rarity `maxKeywords` cap; automatically compiled through `autoCompileKeywordEffects()` so **parity errors remain `0`**.
5. **Non-Keyword Effect Steps (`EFFECT_STEP`)** — Computes the exact ceiling:
   $$n = \left\lceil \frac{\left(\text{Expected} + \delta_{\text{under}}\right) - \text{Actual} + 0.01}{\max(0.05,\; w_{\text{eff}})} \right\rceil$$
   and attaches $n$ declarative `ON_PLAY` draw/clue steps.

**Worked Example (Five Signets — `CS04 Civic Seal-Press`, Cost 3 Imprint, $\Delta = -5.25$):**
- `Cost 3 → 1` · $\Delta\text{budget} = -2 \times 2.00 = -4.00$ (`exp 7.40 → 3.40`) · $\Delta: -5.25 \rightarrow -1.25$ · **`BALANCED`**
- `+6 effect steps` · $\Delta\text{actual} = +6 \times 0.65 = +3.90$ · $\Delta: -5.25 \rightarrow -1.35$ · **`BALANCED`**
- `Clues 0 → 2` · $\Delta\text{actual} = +2 \times 1.80 = +3.60$ (`act 2.15 → 5.75`) · $\Delta: -5.25 \rightarrow -1.65$ · **`BALANCED`**

### C. Complexity Caps, Determinism & Win-Rate Audits

- **New World Order (NWO) Common Caps** — Active Commons are gated at `comprehension ≤ 1`, `board ≤ 1`, `strategic ≤ 2` (in the strict `src/validators/cardValidator.ts` contract) and low keyword count; Rares/Mythics trigger a warning when lacking a **Top-Tier Hook** (`BIG`, `EFFICIENT`, `FLAVORFUL`, `UNIQUE`).
- **Deterministic Bot Simulator** — Uses a seeded **Mulberry32 PRNG** with a configurable turn/loop ceiling (`maxTurns`), tracks `loopGuardsTriggered`, executes declarative `ON_PLAY` effects via `executeDeclarativeEffects()`, and flags any faction or card exceeding a **`> 58%` win rate** outlier threshold.
- **Canonical SHA-256 Digest** — Sorts active cards by `(cardCode, id)` and recursively sorts every object key before hashing via Web Crypto (`crypto.subtle.digest('SHA-256', ...)`), with `node:crypto` fallback in headless environments. In `src/validators/cardValidator.ts`, the volatile `cardCatalogHash` field itself is excluded from the serialized payload so diffs capture *only* real rules and metadata mutations.

---

## 04. Architecture & DSL Pipeline

<div align="center">

![Declarative Pipeline Diagram](docs/assets/dsl-pipeline.svg)

</div>

### Core `CardDefinition` Contract (`src/types/cardDsl.ts`)

Every generated, edited, simulated, or exported card conforms to a single declarative schema — **no callbacks, no raw JS strings, no hidden runtime state**:

```ts
export type SystemPreset = 'FIVE_SIGNETS' | 'MTG' | 'LORCANA' | 'CUSTOM';
export type DevStatusCode = 'ACTIVE' | 'NOTE_00' | 'CANDIDATE_88' | 'CUT_99';
export type TriggerKind =
  | 'ON_PLAY' | 'ON_CRACK' | 'ON_INTERCEPT'
  | 'ON_TURN_START' | 'REPLACEMENT' | 'STATIC';

export interface DslEffect {
  trigger: TriggerKind;
  conditions: Array<{
    field: string;
    op: 'eq' | 'neq' | 'gte' | 'lte' | 'in';
    value: string | number | boolean | string[];
  }>;
  duration: { kind: 'INSTANT' | 'UNTIL_END_OF_TURN' | 'WHILE_SEALED' | 'PERSISTENT' };
  modifiers: Array<{
    kind: 'STAT' | 'KEYWORD_GUARD' | 'COST_SHIFT' | 'TARGET_FILTER';
    payload: Record<string, string | number | boolean>;
  }>;
  actions: Array<{
    type: string;
    targetScope: 'SELF' | 'ALLY' | 'OPPONENT_AGENT' | 'SEAL' | 'BOARD';
    amount?: number;
    keyword?: string;
  }>;
}
```

### Repository Map

```text
server.ts                           Express + Vite server & Gemini proxy endpoints
├── POST /api/generate-cards        Batch structured synthesis (ai.interactions.create)
├── POST /api/generate-mechanic     Knobby mechanic spec synthesis
└── POST /api/test-generate-card    Single-card validator harness (generateValidatedCard)

src/
├── types/cardDsl.ts                Canonical DSL, FiveSignetsKeyword & studio contracts
├── schemas/cardResponseSchema.ts   Strict Gemini JSON responseSchema
├── validators/cardValidator.ts     Pure validateCard(), validateCatalog(), SHA-256 hash
├── generators/cardGenerator.ts     Retry-bounded generateValidatedCard() pipeline
├── data/
│   ├── presets.ts                  FIVE_SIGNETS, MTG, LORCANA & CUSTOM configs/weights
│   └── starterSkeleton.ts          32-card Five Signets seed + 100/500 pool expander
├── engine/
│   ├── catalogHash.ts              Canonical key-sorted SHA-256 wrapper & snapshot diff engine
│   ├── normalize.ts                Shared rarity (`C`/`COMMON`) & keyword token normalization
│   ├── dslValidator.ts             Parity checker, auto-compiler & RulesEngine executor
│   └── powerAndSim.ts              Power audit, Fix Solver, Mulberry32 sim & test gen
└── components/
    ├── SkeletonTab.tsx             Asymmetry matrix, reserve buckets & roster table
    ├── StudioTab.tsx               Test Harness bar, Card Forge & Mechanic Lab
    ├── BalanceLabTab.tsx           Curve, bot sim, Fix Suggestions & Replay/Test export
    ├── ManifestExportTab.tsx       SHA-256 export gate, baseline diff & import contract
    ├── CardDetailDrawer.tsx        Live DSL JSON editor, parity compiler & NWO controls
    └── CutPromptModal.tsx          Locked-set 99-cut swap modal
```

---

## 05. Core Functions & Workflows

### 1. Skeleton Tab — Set Architecture at Scale
- Starts with a **32-card Five Signets starter skeleton** (`16` Units / `16` Non-Units, staggered around a mean of `6.4`: Solis `7`, Lantern `7`, Verdant `6`, Cairn `6`, Anvil `6`) plus seeded `00`, `88`, and `99` reserve entries.
- **One-click expansion** to **100** or **500** format-tagged cards (`STARTER`, `ARENA_STANDARD`, `SEALED_DRAFT`, `LEGACY_ARCHIVE`) with guaranteed zero parity errors.
- **Interactive Asymmetry & Curve Matrix**: click any faction row to filter, or click any cost cell to add a slot directly.
- **Locked-Set Discipline**: toggle **Set Locked** in the toolbar to enforce Rosewater's *"creation comes hand in hand with destruction"* rule — adding any active card opens the **99-Cut Prompt Modal** to retire an existing card into `CUT_99`.

### 2. Card & Mechanic Studio Tab — Safe AI-Assisted Authoring
- **Validator Test Harness Bar**: pick House (`SOLIS`–`ANVIL`), Rarity (`COMMON`–`RARE`), edit a short design brief, and click **Test Generate Card**. It runs `generateValidatedCard()` server-side, displays an inline `VALID / INVALID · retried / first pass · N attempts` status badge, lists every validation issue (`severity`, `rule`, `message`), pretty-prints `result.card`, and enables **Add to Catalog** *only* when `result.valid === true` (with **Send to CANDIDATE_88** and **Send to CUT_99** fallbacks for invalid drafts).
- **Card Forge**: generate 1–6 card batches via structured JSON output or build manual slots with live NWO/parity previews and 1-click **Auto-Compile Guards**.
- **Mechanic Lab**: synthesize or author "knobby" mechanics with rarity tier, NWO scores, trigger/guard template, and `RulesEngine` test-hook notes.

### 3. Balance & Simulation Lab Tab — Proof Before Playtest
- Audits **Average Cost**, **Evasion/Tempo %**, **Answer/Interaction %**, **Late-Game Wax Sinks**, and **Curve Distribution** (Units vs. Non-Units).
- **Power-Budget Audit Table** with the **Fix Suggestions (Verified Math)** column for `UNDERPOWERED` cards, complete with inline formulas, alternative options, and 1-click **Apply** (automatically pushed to Undo history and re-hashed).
- **Headless Bot-vs-Bot Simulator**: configurable game count (`50–2000`), loop cap (`8–40` turns), and deterministic seed; flags `> 58%` win-rate outliers for both factions and individual cards.
- Generates a pinned **Golden `MatchReplayFixture`** JSON and downloadable **`edgeCases.test.ts`** CI snippet.

### 4. Manifest Export Tab — Release-Grade Handoff
- Displays live **canonical SHA-256 `cardCatalogHash`** and `engineVersion`.
- **Export Gate**: CSV and Signed JSON downloads unlock *only* when blocking validation errors equal `0`.
- **Baseline Snapshots & Diff Viewer**: pin any catalog state and inspect exact `ADDED` / `REMOVED` / `MODIFIED` cards and changed fields over time.
- Includes a ready-to-paste **server-authoritative `RulesEngine` import contract**.

### Interface Preview

| Set Skeleton Matrix |
| :---: |
| <img src="public/assets/aistudio/Screenshot_2026-12-27_at_3.39.55_PM_b24e4a67.png" alt="Set Skeleton Matrix showing 32 active Five Signets cards, 50/50 Unit ratio, 100% Common NWO pass, Asymmetry & Curve Matrix, and roster table with Cut 99 actions" width="920" /> |
| *32-card Five Signets starter skeleton (`50% / 50%` Unit ratio, `100%` Common NWO pass, `0` blocking errors), one-click `Expand to 100` / `500`, interactive Asymmetry & Curve Matrix, and filterable roster with `00` / `88` / `99` reserve buckets.* |

| Card & Mechanic Studio | Card Detail Drawer (`CC02 Slate Requisition`) |
| :---: | :---: |
| <img src="public/assets/aistudio/Screenshot_2026-12-27_at_3.40.08_PM_3e260477.png" alt="Card & Mechanic Studio featuring the Validator Test Harness bar, Structured Card Generator, and Manual Slot Forge" width="460" /> | <img src="public/assets/aistudio/Screenshot_2026-12-27_at_3.41.16_PM_c1414d88.png" alt="Card Detail Drawer for CC02 Slate Requisition showing keyword parity pass status, NWO scores, power budget audit, and declarative DSL JSON editor" width="210" /> |
| *Validator Test Harness bar (`SOLIS` · `COMMON`), Structured Card Generator (`application/json` schema), and Manual Slot Forge with live parity checks.* | *Per-card editor with keyword guard compiler, NWO complexity controls, Top-Tier Hooks, live `effects[]` JSON (`v2.4.0`), and `Cut to 99` action.* |

| Balance & Simulation Lab | Manifest Export & Hash Diff |
| :---: | :---: |
| <img src="public/assets/aistudio/Screenshot_2026-12-27_at_3.40.19_PM_e43cd636.png" alt="Balance & Simulation Lab showing Wax Curve, Headless Bot-vs-Bot Simulator, and Power-Budget Audit table with Verified Math Fix Suggestions" width="460" /> | <img src="public/assets/aistudio/Screenshot_2026-12-27_at_3.40.39_PM_4188be2c.png" alt="Manifest Export & Hash Diff tab showing unlocked SHA-256 export gate, Baseline Snapshots, Signed Manifest JSON preview, and RulesEngine import contract" width="460" /> |
| *KPI summary, Wax Curve, Headless Bot-vs-Bot Simulator (`400` games, Loop Cap `18`), and Power-Budget Audit with verified 1-click **Apply** Fix Suggestions.* | *Unlocked export gate (`sha256:c7d2db19…`), Baseline Snapshots & Diff Viewer, Signed Manifest JSON preview, and pure TypeScript `RulesEngine` contract.* |

---

## 06. Why This Engine Matters for Creating & Testing Mechanics

> *"TCG designers have described individual mechanics or concepts being kicked around, shelved, and re-tested across multiple sets over five or more years (sometimes even a decade) before finally seeing print."*

Long mechanic lifecycles are normal in trading card games—not because designers are slow, but because an idea can sit in limbo for years waiting for the right environment, cost curve, counterplay tools, and rules precision. Most shelved mechanics die in forgotten spreadsheets or lose the context of *why* they were cut.

**Signets & Bolts Studio** turns that multi-set gestation loop into a fast, auditable engineering workflow:

- **Shelved ideas stay runnable, not forgotten** — Reserve buckets (`NOTE_00`, `CANDIDATE_88`, `CUT_99`) keep unshipped mechanics and parked designs inside the exact same declarative DSL schema as `ACTIVE` cards, complete with rarity caps, `RulesEngine` test hooks, and parity checks—so a concept shelved today can be dropped back into a future expansion pool and tested immediately.
- **Fast automated filtering before human table time** — The Balance Lab and bot-vs-bot simulator act as a fast filter, catching obvious math outliers, keyword-parity bugs, and infinite loops before spending human hours on live Five Signets matchups or cold-read table tests.
- **Comparable experiments across sets** — Because every catalog state carries a canonical SHA-256 `cardCatalogHash`, `engineVersion`, and pinned `MatchReplayFixture`, you can tell whether a mechanic finally clicked because of its own tuning or because the surrounding card pool changed.

### 6-Week Playtest Schedule (Bot-Sim First, Table Second)

A practical playtest schedule for Signets & Bolts Studio treats the Balance Lab and bot-vs-bot simulator as a fast filter—catching obvious math outliers, keyword-parity bugs, and infinite loops before you spend human time in Five Signets matchups or cold-read table tests. This works best as a **6-week expansion loop** for growing your 20-card starter pool into a 100-card set, echoing Mark Rosewater's *Nuts & Bolts #6* discipline where every card added triggers a `99` cut or reserve check so complexity never balloons.

#### Weekly Cadence

| Week / Stage | Primary Tool | Target Volume / Gate | Exit Criteria (What Must Pass) |
| :--- | :--- | :--- | :--- |
| **Week 1 · Skeleton & Schema** | Skeleton Tab + `validateCatalog` | Seed target House ratios; `0` `ERROR` issues | Every `ACTIVE` card has `engineVersion`, keyword parity, and Common NWO limits. |
| **Week 2 · Math & Curve Audit** | Balance Lab (power budget) | 100% of candidate pool scored | Flagged `BROKEN` cards move to `CANDIDATE_88` or `CUT_99`; Wax sinks exist. |
| **Week 3 · Headless Stress Run** | Bot-vs-Bot Sim (worker) | 2,000–5,000 heuristic games/batch | Zero loop-guard draws; no House or card exceeds 58% win rate. |
| **Week 4 · Replay Triage** | Golden `MatchReplay` fixtures | Top 5 outliers + 10 random matches | Deterministic replay matches `cardCatalogHash`; errata/cost tweaks logged. |
| **Week 5 · Human Duals** | Five Signets Card Arena | 15–25 live games (dual-house decks) | Confirm "feel," readability, and Wax pacing that bots miss. |
| **Week 6 · Lock & Manifest** | Manifest Export + `edgeCases.test.ts` | Snapshot SHA-256 catalog hash | CI/edge-case checks green; export signed manifest for import. |

*(Note: The current in-browser bot simulator runs `50–2,000` games per batch synchronously; the planned Web Worker offload in Section 07 scales batches directly to the 2,000–5,000+ range.)*

#### Iteration Guardrails Inside Each Loop
- **Single-variable tuning:** Adjust Wax cost, Clue value, or House asymmetry one knob at a time so `cardCatalogHash` diffs stay interpretable.
- **Cut-on-add rule:** Whenever you promote an `88` candidate into an `ACTIVE` slot, park a weaker card in `CUT_99` instead of expanding the deck ceiling mid-test.
- **Outlier quarantine:** Treat `>58%` bot win rates as a hypothesis to inspect in `MatchReplay`, not an automatic nerf—check whether missing answers or Wax curve gaps caused it.

---

## 07. Roadmap & Five Signets Integration

Signets & Bolts Studio is actively evolving from a single-designer workbench into the content backbone for **Five Signets**:

### How It Connects to Five Signets
1. **Single-Source Manifest Contract**: Five Signets loads exported `five_signets-manifest.json` artifacts directly at boot and verifies `computeCardCatalogHash(manifest.cards) === manifest.cardCatalogHash` before accepting matches — eliminating client/server catalog skew.
2. **Pure TypeScript `RulesEngine` Worker Execution**: Because every effect is strictly declarative JSON with zero `eval`, Five Signets executes `DslEffect` triggers (`ON_PLAY`, `ON_CRACK`, `ON_INTERCEPT`, `ON_TURN_START`, `REPLACEMENT`, `STATIC`) inside both the browser preview worker and the authoritative Node match server.
3. **Deterministic Replay Verification**: Every **Golden `MatchReplayFixture`** pins `engineVersion` + `cardCatalogHash`, letting Five Signets replay historical matches in CI to detect accidental rules regressions across balance patches.
4. **Automated Edge-Case Gates**: Exported `edgeCases.test.ts` suites run in the Five Signets test runner before merging any new set expansion or patch note.

### Developing Next
- [ ] **Web Worker Simulation Offloading** — Move the bot-vs-bot simulator into a dedicated background Worker with live streaming progress and larger 10,000-game Monte Carlo sweeps.
- [ ] **Symmetric `PUSHED` / `BROKEN` Fix Solver** — Extend the closed-form traceable Fix Suggestions column to propose verified nerf options (cost increases, stat trims, Clue caps, keyword swaps) for over-tuned cards.
- [ ] **Live Playtest Matchup Matrix** — Pairwise House-vs-House heatmap (5×5 grid) revealing rock-paper-scissors skew and sideboard gaps.
- [ ] **Multi-Set Package & Git Sync** — Export versioned delta patches (`patch-2.4.1.json`) directly to the Five Signets content repository via PR workflow, plus automated `edgeCases.test.ts` CI validation.
- [ ] **Printable Playtest Proxies & TTS Export** — Clean print-sheet PDF/PNG proxy generator and Tabletop Simulator JSON deck bundles directly from any `STARTER` or `SEALED_DRAFT` pool.
- [ ] **Collaborative Cloud Catalogs** — Optional shared team workspaces with role-based sign-off (`Design Lead`, `Balance`, `Rules Engineering`) before a hash can be promoted to `ARENA_STANDARD`.

---

## 08. Local Setup

```bash
npm install
cp .env.example .env    # set GEMINI_API_KEY (server-side only; never exposed to browser)
npm run dev             # starts Express + Vite middleware on http://localhost:3000
npm run lint            # TypeScript type-check (tsc --noEmit)
npm run build           # production bundle
```

> **Note on Security & API Keys:** All `@google/genai` calls execute strictly inside Express routes (`server.ts`). The browser client communicates solely over `/api/*` and never imports credentials or `process.env.GEMINI_API_KEY`. All catalog state, mechanics, and baseline snapshots persist locally in `localStorage`.

---

## 09. Code Review & Audit Report (2026-12-26)

Status: **Fixes 1–4 resolved and verified** (`tsc --noEmit` 0 errors · `edgeCases.test.ts` 5/5 passing · production build green)

### High Priority Findings (Resolved)
1. **Incompatible SHA-256 catalog hashers** (`src/engine/catalogHash.ts` vs `src/validators/cardValidator.ts`) — **FIXED**
   - Previously `catalogHash.ts` returned raw 64-char hex (excluding `id`, `rulesText`, `flavorNote`) while `cardValidator.ts` returned `sha256:<hex>` (excluding only `cardCatalogHash`).
   - *Resolution:* `src/engine/catalogHash.ts` now delegates `computeCardCatalogHash()` (over `ACTIVE` cards) and `canonicalCatalogPayload()` directly to `src/validators/cardValidator.ts`, producing identical `sha256:<64-hex>` digests (`src/App.tsx` displays `catalogHash.slice(0, 17)` with full hash tooltip).
   - *Verified:* Both hashers emit `sha256:c7d2db19a621b899f5d6f6e2f66bfc48c466c46c318c2be91bfcad628e77c724` on the 32-card active starter catalog.
2. **Rarity & keyword format mismatch (`COMMON` vs `C`, `CLUE_LOCK` vs `Clue-Lock`)** — **FIXED**
   - Previously `dslValidator.ts` checked short codes (`C`/`U`/`R`/`M`), `cardValidator.ts` checked `rarity === 'COMMON'`, `powerAndSim.ts` matched keywords case-sensitively without separator normalization, and `CardDetailDrawer.tsx` only matched short rarity codes.
   - *Resolution:* Added shared `src/engine/normalize.ts` (`normalizeKeywordToken()`, `normalizeRarityCode()`, `isCommonRarity()`) and adopted it across `cardValidator.ts`, `dslValidator.ts`, `powerAndSim.ts`, `CardDetailDrawer.tsx`, and `SkeletonTab.tsx`.
   - *Verified:* Both validators flag `NWO_CAP:ERROR` on `rarity: 'COMMON'` and `rarity: 'C'` with `{ comprehension: 2, board: 2, strategic: 2 }`. `computePowerAudit()` now scores `['CLUE_LOCK', 'CIPHER_SHIFT']` at exact `Keywords (2.9)` (`1.8 + 1.1`), not `2.0`.
3. **`src/validators/edgeCases.test.ts` TypeScript & assertion mismatch (4 errors)** — **FIXED**
   - Previously referenced `ValidationIssue.code` (`EMPTY_KEYWORD_EFFECTS`, `MISSING_KEYWORD_PARITY`, `NWO_COMMON_EXCEEDED`) instead of `ValidationIssue.rule`.
   - *Resolution:* Updated assertions to `i.rule` with `'EMPTY_EFFECTS'`, `'KEYWORD_PARITY'`, and `'NWO_CAP'`.
   - *Verified:* `npx tsx --test src/validators/edgeCases.test.ts` passes **5/5**; `tsc --noEmit` exits **0**.
4. **Test Harness `cardCode` collision** (`src/components/StudioTab.tsx`) — **FIXED**
   - *Resolution:* `handleCommitTestCard()` now deduplicates `cardCode` (case-insensitive alphanumeric) against all existing cards, assigning the next open `[RarityCode][FactionCode][Slot]` code and labeling the reassignment in the action log/toast.

### Medium Priority Backlog (Logged for Next Session)
5. **`executeDeclarativeEffects()` `neq` operator** (`src/engine/dslValidator.ts`) — `actual !== cond.value || typeof actual === 'string'` evaluates `true` for equal string operands.
6. **`Fix Suggestions` metadata sync** (`src/engine/powerAndSim.ts`) — Keyword/effect-step fixes should optionally append text to `rulesText` and respect strict NWO Common caps.
7. **`runBotSimulation()` map keying** (`src/engine/powerAndSim.ts`) — Key `cardStats` by `card.id` instead of `card.cardCode` to avoid merging stats if duplicate codes exist.
8. **Strict validator parity checks** (`src/validators/cardValidator.ts`) — Add prohibited code-token scan and duplicate active `cardCode` checks.
9. **Starter Commons vs. strict `1/1/2` NWO cap** *(newly surfaced by Fix #2)* — Now that `cardValidator.ts` recognizes `rarity: 'C'`, 3 pre-existing starter commons (`CS04` `1/2/1`, `CL03` `2/1/1`, `CC03` `2/2/1`) pass preset `dslValidator.ts` (`0` errors across 32/100/500 pools) but trigger strict `cardValidator.ts` `NWO_CAP:ERROR` (`max 1/1/2`). Align starter NWO scores or preset caps in a follow-up pass.

### Verified Clean
- Vite production build compiles cleanly; `tsc --noEmit` exits with `0` errors; Express server runs on port 3000.
- `edgeCases.test.ts`: 5/5 passing.
- Starter 32-card skeleton and 100/500 expansions: `0` blocking `dslValidator` errors.
- Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`/`new Function`, `window.alert`, or `window.open`.
- `GEMINI_API_KEY` stays strictly server-side with `User-Agent: 'aistudio-build'` configured in both `server.ts` and `src/generators/cardGenerator.ts`.
- Both animated SVG illustrations validate as well-formed XML with `prefers-reduced-motion` support.

---

## 10. Changelog & Ongoing Updates

*Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Add new dated entries under **Unreleased** or tag a release when promoting a new `engineVersion` / `cardCatalogHash`.*

### [Unreleased]
#### Added
- **Interface Preview Gallery (`README.md`)**: Added a screenshot table under Section 05 showcasing the **Set Skeleton Matrix**, **Card & Mechanic Studio**, **Card Detail Drawer (`CC02 Slate Requisition`)**, **Balance & Simulation Lab**, and **Manifest Export & Hash Diff** views.
- **Mechanic Testing & Playtest Cadence (`README.md`)**: Added Section 06 detailing why the declarative engine matters for multi-year mechanic iteration, the 6-week bot-sim-first playtest schedule table, and loop guardrails (single-variable tuning, cut-on-add rule, outlier quarantine).
#### Changed
- Renumbered README Sections `06–09` to `07–10` and updated header navigation anchors accordingly.
#### Fixed
- *(Add bugfixes and validator edge-case resolutions here)*

---

### [2.4.3] — 2026-12-26
#### Added
- **Shared Normalization Helper (`src/engine/normalize.ts`)**: Added `normalizeKeywordToken()`, `normalizeRarityCode()`, and `isCommonRarity()` to guarantee consistent rarity and keyword handling across validators, power audits, simulator rules, and UI controls.
- **Code Review & Audit Report (`README.md`)**: Logged full 2026-12-26 engineering audit report, verified resolutions for Fixes 1–4, and tracked remaining medium-priority backlog items.
#### Fixed
- **Unified SHA-256 Catalog Hasher (Fix #1)**: Delegated `src/engine/catalogHash.ts` to `src/validators/cardValidator.ts` (`sha256:<64-hex>` canonical digest excluding only `cardCatalogHash`), eliminating manifest hash drift between Studio exports and the Five Signets runtime validator. Updated toolbar digest preview in `src/App.tsx`.
- **Cross-Module Rarity & Keyword Parity (Fix #2)**: Adopted `src/engine/normalize.ts` across `cardValidator.ts`, `dslValidator.ts`, `powerAndSim.ts`, `CardDetailDrawer.tsx`, and `SkeletonTab.tsx` so `COMMON`/`C` share NWO enforcement and `CLUE_LOCK`/`CIPHER_SHIFT` receive exact catalog weights (`1.8`/`1.1`).
- **`edgeCases.test.ts` Schema Alignment (Fix #3)**: Updated 4 assertions from `ValidationIssue.code` to `ValidationIssue.rule` (`EMPTY_EFFECTS`, `KEYWORD_PARITY`, `NWO_CAP`). All `5/5` tests and `tsc --noEmit` pass cleanly.
- **Test Harness `cardCode` Deduplication (Fix #4)**: Updated `handleCommitTestCard()` in `src/components/StudioTab.tsx` to assign the next available `[Rarity][Faction][Slot]` code if a generated card collides with an existing catalog code.

### [2.4.2] — 2026-12-26
#### Added
- **Verified Fix Suggestions Column (`Balance Lab`)**: Added `generateUnderpoweredFixSuggestions()` in `src/engine/powerAndSim.ts` producing closed-form, re-verified `COST`, `STATS`, `CLUE`, `KEYWORD` (auto-compiling `KEYWORD_GUARD` parity), and `EFFECT_STEP` fixes with exact inline formulas, expandable alternatives, and 1-click **Apply** wired to undo history and SHA-256 re-hashing.
- **Documentation & Visual Architecture**: Added glossy animated SVG banner (`docs/assets/architecture-banner.svg`), animated declarative dataflow diagram (`docs/assets/dsl-pipeline.svg`), and studio-facing `README.md`.

### [2.4.1] — 2026-12-26
#### Added
- **Validator Test Harness (`Card & Mechanic Studio`)**: Wired a compact test bar (`SOLIS`–`ANVIL` House selector, `COMMON`–`RARE` Rarity selector, brief input, loading state, inline `VALID/INVALID · retried · attempts` badge) backed by a new server-side `POST /api/test-generate-card` route calling `generateValidatedCard()`. Renders all `ValidationIssue` entries, pretty-printed `CardDefinition` JSON, strict **Add to Catalog** gating on `result.valid === true`, and `CANDIDATE_88` / `CUT_99` triage actions for invalid drafts.
#### Fixed
- Fixed `ValidationIssue` property access in `src/generators/cardGenerator.ts` (`i.code` → `i.rule`) so retry feedback includes exact rule names and compiles cleanly under strict TypeScript.
- Added required `User-Agent: 'aistudio-build'` `httpOptions` header in `src/generators/cardGenerator.ts`.
- *Known pre-existing notice:* `src/validators/edgeCases.test.ts` still references `ValidationIssue.code` instead of `rule` (resolved in `[2.4.3]`).

### [2.4.0] — 2026-12-26
#### Added
- **Initial Workbench Release**: Four-tab architecture (**Skeleton**, **Card & Mechanic Studio**, **Balance Lab**, **Manifest Export**) with `localStorage` persistence, Undo history, and zero-`eval` declarative `CardDefinition` DSL.
- **System Presets**: Full configurations for **Five Signets** (default), **Magic: The Gathering**, **Disney Lorcana**, and **Custom TCG**.
- **Starter Skeleton & Pool Expander**: Verified 32-card Five Signets seed (`16` Units / `16` Non-Units, `0` errors) with one-click expansion to `100` or `500` format-tagged cards.
- **Balance & Simulation Engine**: Power-budget auditor, curve/evasion/answer/Wax-sink audits, deterministic Mulberry32 bot simulator (`> 58%` outlier flagging + loop guards), Golden `MatchReplayFixture` export, and downloadable `edgeCases.test.ts` snippets.
- **Manifest Export & Diff**: Canonical Web Crypto SHA-256 `cardCatalogHash`, baseline snapshot diff viewer, CSV/JSON export gates, and `RulesEngine` import contract.
- **Server-Side AI Integration**: Express endpoints `/api/generate-cards` and `/api/generate-mechanic` using `@google/genai` structured JSON schemas (`ai.interactions.create`, `store: false`).
#### Fixed
- Fixed React Rules of Hooks ordering in `src/components/CardDetailDrawer.tsx` by moving the `effectsJson` sync `useEffect` above the early null return.
- Synchronized `StudioTab` manual forge defaults (`house`, `rarity`, `keywords`, staged previews) when switching system presets.
