# PrimerGuard

**Client-side PCR Primer Thermodynamic Debugger, Virtual Agarose Gel Simulator & Closed-Loop Multi-Agent Optimizer.**

**[Live Demo → primerguard.vercel.app](https://primerguard.vercel.app)**

PrimerGuard catches failing PCR primers *before* you order oligos or touch a pipette. Every thermodynamic metric, secondary structure, melt curve, and virtual gel band runs deterministically in the browser in **a few milliseconds (~1–6 ms)** — with zero backend database. When you click **Diagnose & Optimize**, a single structured Gemini call plays both Biophysicist and Primer Surgeon roles to propose sliding-window primer patches, and a mandatory local **SantaLucia verification gate** blocks invalid or mutated suggestions before they can pass.

---

## Key Features

- **Deterministic Biophysics Engine (`src/bio/thermo.ts`, `src/bio/structures.ts`)**
  - Unified **SantaLucia (1998)** nearest-neighbor `ΔH`/`ΔS` parameters for all 16 dinucleotide steps, G/C vs A/T helix initiation, and self-complementary symmetry correction.
  - Live ionic adjustments for `[Na⁺]` (10–200 mM), `[Mg²⁺]` (0.5–5.0 mM), `[dNTP]` (0.1–1.0 mM), and primer concentration (`250 nM` default) via **Owczarzy et al. (2004/2008)** and **von Ahsen et al. (2001)** free-Mg²⁺ chelation.
  - Unimolecular hairpin loop scoring (**SantaLucia & Hicks, 2004**), self- and hetero-dimer sliding alignments with 3′-end danger-zone highlighting, GC%, 3′ GC clamp, poly-X run checks, and two-state Boltzmann melting curves (`40–90°C`).
  - Template strand scanner locating exact/near-match binding sites (up to 2 mismatches on the 5′ side, strict 3′ 5-nt anchor) to flag off-target amplicons.
- **Interactive Virtual Agarose Gel (`VirtualGel.tsx`)**
  - High-contrast UV-transilluminator simulation (`1.5% TAE`, 302 nm) with a DNA ladder (`100–1500 bp`), primary and off-target amplicon bands, dynamic yield dimming as `Ta` exceeds `Tm`, and a low-MW `~45 bp` primer-dimer cloud when 3′-end `ΔG ≤ -5.0 kcal/mol`.
- **3-Agent Closed-Loop Optimizer (`OptimizerPanel.tsx`, `src/bio/optimizer.ts`)**
  1. **Biophysicist Agent** — diagnoses exact root causes strictly from computed `Tm`, `ΔTm`, and `ΔG` metrics.
  2. **Primer Surgeon Agent** — proposes sliding-window primer shifts along the template sequence.
  3. **Deterministic Verifier (Hard Gate)** — re-scores every proposal through the local SantaLucia engine, enforcing `ΔTm ≤ 3°C`, no critical 3′ dimer, no stable hairpin, and exactly 1 amplicon band (`PASSED` / `REJECTED` cards with sequence diffs and 1-click **Apply Patch**).
  - Works **100% offline** via a local deterministic sliding-window fallback optimizer when no API key is configured or the hosted proxy is unavailable.
- **PCR Protocol & Dynamic Master Mix (µL) Calculator (`ThermocyclerProtocol.tsx`)**
  - Auto-computed cycling program (`min(Tm) − 3°C` annealing, `1 min/kb` extension with `30 s` floor).
  - Live **Master Mix (µL)** calculator (`1–96` reactions, `25 µL` or `50 µL`, optional `+10%` pipetting overage) synced directly to the `[Mg²⁺]` and `[dNTP]` sliders, with overflow protection and one-click **Copy Lab Protocol (Markdown)** export.
- **High-Throughput Batch QC (`BatchQCModal.tsx`)**
  - Paste CSV/TSV (`Name, Forward, Reverse`) or load the built-in 6-pair lab panel (`2 Healthy · 2 Warning · 2 Critical`) to score and sort pairs client-side in a few milliseconds, then jump straight into debugging with **Debug in IDE**.
- **4 Built-in Diagnostic Presets (`src/bio/presets.ts`)**
  - *Optimal Synthetic Pair*, *PCR Killer: 3′ Hetero-Dimer*, *Hairpin + 9°C Tm Mismatch*, and *Off-Target Mispriming*.

---

## Architecture

```text
Browser (React 19 + TypeScript + Vite 6)
├── src/bio/ engine (runs in ~1–6 ms, offline-ready)
│     ├── Calculates Tm, ΔG, structures, melt curves, gel bands
│     └── Offline sliding-window fallback optimizer
└── Diagnose & Optimize
      ├── Option A: Custom Gemini API key (localStorage, direct call)
      ├── Option B: POST /api/optimize (Vercel Serverless Proxy, server-only GEMINI_API_KEY)
      │               └── Calls gemini-3.5-flash-lite (default) or gemini-helium
      └── Mandatory Gate: Local Deterministic SantaLucia Verifier
            └── PASS → 1-click Apply Patch  |  FAIL → REJECTED badge + reason
```

---

## Project Structure

```text
api/
  optimize.ts                 # Rate-limited Vercel serverless Gemini proxy
src/
  bio/
    thermo.ts                 # SantaLucia (1998) + Owczarzy / von Ahsen salt corrections
    structures.ts             # Dimer/hairpin alignments & template mispriming scanner
    presets.ts                # 4 engineered synthetic diagnostic primer + template presets
    optimizer.ts              # Live Gemini + deterministic fallback multi-agent optimizer
    bio.test.ts               # Vitest unit test suite (14 tests)
  components/
    VirtualGel.tsx            # Interactive SVG UV agarose gel
    MeltCurveChart.tsx        # Two-state Boltzmann melting curve with draggable Ta
    StructureViewer.tsx       # Base-by-base dimer/hairpin alignment viewer
    OptimizerPanel.tsx        # 3-agent trace, PASSED/REJECTED cards, Apply Patch
    ThermocyclerProtocol.tsx  # Thermocycler table, Master Mix (µL), Markdown export
    BatchQCModal.tsx          # CSV/TSV batch screening modal
    BenchmarkModal.tsx        # Biophysics Spec & verification suite modal
    SettingsModal.tsx         # Model selection & optional custom Gemini API key
    RangeSlider.tsx           # Shared engineering slider control
  App.tsx                     # 3-column Bio-IDE workbench
```

---

## Local Setup

Requires **Node.js 18+**.

```bash
git clone https://github.com/Qmykzgo/primerguard.git
cd primerguard
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`). All thermodynamic debugging, virtual gel rendering, Master Mix calculations, Batch QC, and offline multi-agent optimization work immediately without any API key.

To build for production:

```bash
npm run build
npm run preview
```

---

## Testing

```bash
npm test
```

Runs Vitest (`src/bio/bio.test.ts`) — **14/14 tests passing**:
- **Thermodynamics Engine (6 tests):** All 16 SantaLucia (1998) dinucleotide steps, reverse complement, self-complementary symmetry correction, `[Na⁺]`/`[Mg²⁺]`/`[dNTP]` chelation monotonicity, GC%/3′-clamp/poly-X detection, and Boltzmann midpoint (`θ = 0.5` at `Tm`).
- **Secondary Structures & Presets (5 tests):** 3′-end dimer and hairpin gating edge cases, Optimal Synthetic, 3′ Hetero-Dimer, Hairpin + ΔTm mismatch, and Off-Target 2-band mispriming.
- **Closed-Loop Optimizer (3 tests):** Deterministic fallback converges all 3 failing presets to verified single-amplicon pairs scoring `≥ 90/100`, exact template-match gate rejects mutated primers, plus sequence diff verification.

*(Use `npm run test:watch` for watch mode.)*

---

## Deploying to Vercel

1. Import the repository into [Vercel](https://vercel.com) (Vite framework preset is auto-detected).
2. Add the following environment variable in **Project Settings → Environment Variables**:
   - `GEMINI_API_KEY` — your Google AI Studio / Gemini API key (used server-side only inside `api/optimize.ts`, never exposed to the client bundle).
3. Deploy.

### Serverless Proxy Behavior (`api/optimize.ts`)
- Default model: `gemini-3.5-flash-lite` (optional: `gemini-helium` with `thinkingBudget: 0`).
- Input validation: rejects empty prompts, prompts `> 8000` characters, or unsupported models (`400`).
- Protection: in-memory per-IP rate limit of **20 requests/hour** (`429`) and an `18 s` upstream timeout (`504`).
- Graceful degradation: if `GEMINI_API_KEY` is unset (`503 { fallback: true }`), rate-limited, or times out, the client silently falls back to the local deterministic optimizer — and users can also supply their own Gemini API key in **Settings**.

---

## Current Limitations

- **Single primer pair scope:** PrimerGuard v1.0 evaluates one forward/reverse primer pair at a time (no multiplex cross-dimer matrix yet).
- **Sliding-window secondary structures:** Dimer and hairpin screening uses a fast (~1–6 ms) contiguous sliding-window algorithm rather than full dynamic-programming folding with internal bulges and mismatches (e.g., `primer3/thal`).
- **Template-bounded specificity:** Template scanning detects convergent `F×R` amplicons on the pasted template only — it does not check `F×F`/`R×R` homoprimer products or run whole-genome BLAST.
- **Template strand orientation:** Template DNA must be entered in `5'→3'` sense orientation (reverse-complement templates are not auto-flipped).
- **Computational verification only:** Thermodynamic equations and edge cases are verified via 14 automated Vitest unit tests rather than wet-lab gel electrophoresis benchmarks.

---

## Scientific References

1. **SantaLucia J Jr (1998).** A unified view of polymer, dumbbell, and oligonucleotide DNA nearest-neighbor thermodynamics. *Proc. Natl. Acad. Sci. USA* 95(4):1460–1465.
2. **SantaLucia J Jr, Hicks D (2004).** The thermodynamics of DNA structural motifs. *Annu. Rev. Biophys. Biomol. Struct.* 33:415–440.
3. **Owczarzy R et al. (2004, 2008).** Predicting stability of DNA duplexes in solutions containing magnesium and monovalent cations. *Biochemistry* 43:3537–3554 (2004); 47(19):5336–5353 (2008).
4. **von Ahsen N, Wittwer CT, Schütz E (2001).** Oligonucleotide melting temperatures under PCR conditions: nearest-neighbor corrections for Mg²⁺, deoxynucleotide triphosphate, and dimethyl sulfoxide concentrations. *Clin. Chem.* 47(11):1956–1961.
