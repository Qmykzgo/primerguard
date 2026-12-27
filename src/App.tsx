import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, RotateCcw, Settings } from 'lucide-react';
import { cleanSequence, type ReactionConditions } from './bio/thermo';
import { analyzePCR } from './bio/structures';
import { PCR_PRESETS, type PCRPreset } from './bio/presets';
import benchmarkData from './bio/benchmark.json';
import {
  runClosedLoopOptimizer,
  type AgentTraceResult,
  type GeminiModelId,
  type OptimizationCandidate,
} from './bio/optimizer';
import { RangeSlider } from './components/RangeSlider';
import { VirtualGel } from './components/VirtualGel';
import { ThermocyclerProtocol } from './components/ThermocyclerProtocol';
import { StructureViewer } from './components/StructureViewer';
import { MeltCurveChart } from './components/MeltCurveChart';
import { OptimizerPanel } from './components/OptimizerPanel';
import { SettingsModal } from './components/SettingsModal';
import { BenchmarkModal } from './components/BenchmarkModal';

const STORAGE_KEY = 'primerguard_gemini_api_key';
const MODEL_STORAGE_KEY = 'primerguard_gemini_model';

function getStoredApiKey(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function getStoredModel(): GeminiModelId {
  try {
    const val = window.localStorage.getItem(MODEL_STORAGE_KEY);
    if (val === 'gemini-helium' || val === 'gemini-3.5-flash-lite') {
      return val;
    }
  } catch {
    // ignore
  }
  return 'gemini-3.5-flash-lite';
}

/** Classic bioinformatics nucleotide color ribbon for light lab surfaces */
function ColoredBaseStrip({ sequence }: { sequence: string }) {
  const clean = cleanSequence(sequence);
  if (!clean) return null;
  const tailStart = Math.max(0, clean.length - 5);
  return (
    <div
      aria-hidden="true"
      className="flex flex-wrap items-center gap-px rounded-sm border border-[#E4E4DE] bg-[#FAFAF8] px-2 py-1 font-mono text-[10.5px] leading-none tracking-wider"
    >
      <span className="mr-1 text-[9px] text-[#6B7280]">5&apos;</span>
      {clean.split('').map((b, idx) => {
        const color =
          b === 'A'
            ? 'text-emerald-700'
            : b === 'T'
              ? 'text-rose-700'
              : b === 'G'
                ? 'text-amber-700'
                : 'text-blue-700';
        const isThreePrime = idx >= tailStart;
        return (
          <span
            key={idx}
            className={`font-semibold ${color} ${
              isThreePrime ? 'underline decoration-[#BE123C]/55 decoration-1 underline-offset-2' : ''
            }`}
          >
            {b}
          </span>
        );
      })}
      <span className="ml-1 text-[9px] font-semibold text-[#BE123C]">3&apos;</span>
    </div>
  );
}

export function App() {
  const defaultPreset = PCR_PRESETS[0];

  const [activePresetId, setActivePresetId] = useState<string>(defaultPreset.id);
  const [forwardSeq, setForwardSeq] = useState<string>(defaultPreset.forward);
  const [reverseSeq, setReverseSeq] = useState<string>(defaultPreset.reverse);
  const [templateSeq, setTemplateSeq] = useState<string>(defaultPreset.template);
  const [conditions, setConditions] = useState<ReactionConditions>(defaultPreset.defaultConditions);
  const [templateOpen, setTemplateOpen] = useState<boolean>(false);

  const [optimizerTrace, setOptimizerTrace] = useState<AgentTraceResult | null>(null);
  const [traceRunId, setTraceRunId] = useState<number>(0);
  const [isOptimizing, setIsOptimizing] = useState<boolean>(false);
  const [appliedCandidateId, setAppliedCandidateId] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState<string>(() => getStoredApiKey());
  const [selectedModel, setSelectedModel] = useState<GeminiModelId>(() => getStoredModel());
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [benchmarkOpen, setBenchmarkOpen] = useState<boolean>(false);

  // Real-time deterministic biophysics calculation (<5 ms)
  const analysis = useMemo(
    () => analyzePCR(forwardSeq, reverseSeq, templateSeq, conditions),
    [forwardSeq, reverseSeq, templateSeq, conditions]
  );

  const loadPreset = (preset: PCRPreset) => {
    setActivePresetId(preset.id);
    setForwardSeq(preset.forward);
    setReverseSeq(preset.reverse);
    setTemplateSeq(preset.template);
    setConditions({ ...preset.defaultConditions });
    setOptimizerTrace(null);
    setAppliedCandidateId(null);
  };

  const handleConditionChange = <K extends keyof ReactionConditions>(
    key: K,
    val: ReactionConditions[K]
  ) => {
    setConditions((prev) => ({ ...prev, [key]: val }));
  };

  const handleRunOptimizer = async () => {
    setIsOptimizing(true);
    setAppliedCandidateId(null);
    try {
      const result = await runClosedLoopOptimizer(analysis, templateSeq, apiKey, selectedModel);
      setOptimizerTrace(result);
      setTraceRunId((n) => n + 1);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleApplyPatch = (candidate: OptimizationCandidate, syncTa: boolean) => {
    setForwardSeq(candidate.forward);
    setReverseSeq(candidate.reverse);
    if (syncTa) {
      setConditions((prev) => ({ ...prev, annealingTemp: candidate.recommendedTa }));
    }
    setAppliedCandidateId(candidate.id);
    setActivePresetId('custom');
  };

  const handleSaveSettings = (newKey: string, newModel: GeminiModelId) => {
    setApiKey(newKey);
    setSelectedModel(newModel);
    try {
      if (newKey) {
        window.localStorage.setItem(STORAGE_KEY, newKey);
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
      window.localStorage.setItem(MODEL_STORAGE_KEY, newModel);
    } catch {
      // ignore storage quota/privacy restrictions
    }
  };

  const healthColor =
    analysis.status === 'optimal'
      ? 'text-[#047857]'
      : analysis.status === 'warning'
        ? 'text-[#B45309]'
        : 'text-[#BE123C]';

  const healthSurface =
    analysis.status === 'optimal'
      ? 'border-[#A7F3D0] bg-[#ECFDF5]'
      : analysis.status === 'warning'
        ? 'border-[#FDE68A] bg-[#FFFBEB]'
        : 'border-[#FECDD3] bg-[#FFF1F2]';

  const deltaTmDanger = analysis.deltaTm > 3.0;
  const dimerDanger = analysis.worstDimer.isCritical3Prime;
  const dimerWarn = !dimerDanger && analysis.worstDimer.dG <= -6.0;
  const hairpinDG = analysis.worstHairpin ? analysis.worstHairpin.dG : 0;
  const hairpinDanger = analysis.worstHairpin !== null && analysis.worstHairpin.dG <= -4.5;
  const hairpinWarn =
    !hairpinDanger && analysis.worstHairpin !== null && analysis.worstHairpin.dG <= -3.0;

  const isBenchmarkPending = benchmarkData.status === 'pending';
  const hasApiKey = apiKey.trim().length > 10;

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F2] text-[#141619]">
      {/* Sleek Single-Row 48px Swiss Clinical Instrument Toolbar */}
      <header className="sticky top-0 z-20 h-12 border-b border-[#E4E4DE] bg-white">
        <div className="mx-auto flex h-full max-w-[1680px] items-center justify-between gap-4 px-4">
          <div className="flex items-baseline gap-2">
            <h1 className="text-[15px] font-bold tracking-tight text-[#141619]">PrimerGuard</h1>
            <span className="font-mono text-[11px] font-medium text-[#6B7280]">v1.0</span>
            <span className="hidden border-l border-[#E4E4DE] pl-2.5 text-xs text-[#5C636E] md:inline">
              PCR Thermodynamic Debugger &amp; Virtual Gel
            </span>
          </div>

          <div className="flex items-center gap-1 font-mono text-[11px] tabular-nums">
            {/* Flat Hairline Telemetry Readout */}
            <div className="hidden items-center gap-2.5 pr-2 text-[#5C636E] sm:flex">
              <span>
                Engine{' '}
                <strong className="font-semibold text-[#141619]">
                  {analysis.computeTimeMs.toFixed(1)} ms
                </strong>
              </span>
              <span className="text-[#D4D4CE]" aria-hidden="true">
                |
              </span>
              <span>
                Rec. Ta{' '}
                <button
                  type="button"
                  onClick={() => handleConditionChange('annealingTemp', analysis.recommendedTa)}
                  title="Click to snap Annealing Temp to recommended Ta"
                  className="font-semibold text-[#0F4C81] underline decoration-[#0F4C81]/35 underline-offset-2 hover:text-[#0B3A63]"
                >
                  {analysis.recommendedTa.toFixed(1)}°C
                </button>
              </span>
            </div>

            <span className="hidden h-4 w-px bg-[#E4E4DE] sm:block" aria-hidden="true" />

            {/* Clean Ghost Buttons */}
            <button
              type="button"
              onClick={() => setBenchmarkOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-sans text-xs font-medium text-[#141619] transition hover:bg-[#F5F5F2] hover:text-[#0F4C81]"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isBenchmarkPending ? 'bg-[#B45309]' : 'bg-[#047857]'
                }`}
                aria-hidden="true"
              />
              <span>Validated vs Primer3</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-sans text-xs font-medium text-[#5C636E] transition hover:bg-[#F5F5F2] hover:text-[#141619]"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{hasApiKey ? selectedModel : 'Settings'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Clinical Instrument Workspace */}
      <main className="mx-auto grid w-full max-w-[1680px] flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {/* ================================================================
            LEFT COLUMN: Presets, Primer/Template Inputs & Reaction Controls
           ================================================================ */}
        <section className="flex flex-col gap-3 lg:col-span-3">
          {/* Diagnostic Presets */}
          <div className="rounded-md border border-[#E4E4DE] bg-white p-3">
            <div className="mb-2 flex items-center justify-between border-b border-[#E4E4DE] pb-1.5">
              <h2 className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Diagnostic Presets
              </h2>
              <span className="font-mono text-[10px] text-[#6B7280]">4 scenarios</span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
              {PCR_PRESETS.map((preset) => {
                const isActive = activePresetId === preset.id;
                const dotColor =
                  preset.badgeTone === 'emerald'
                    ? 'bg-[#047857]'
                    : preset.badgeTone === 'amber'
                      ? 'bg-[#B45309]'
                      : 'bg-[#BE123C]';
                const badgeClass =
                  preset.badgeTone === 'emerald'
                    ? 'text-[#047857]'
                    : preset.badgeTone === 'amber'
                      ? 'text-[#B45309]'
                      : 'text-[#BE123C]';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => loadPreset(preset)}
                    className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition ${
                      isActive
                        ? 'border-[#0F4C81] bg-[#F0F6FB] text-[#141619]'
                        : 'border-[#E4E4DE] bg-[#FAFAF8] text-[#141619] hover:border-[#D4D4CE] hover:bg-white'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                      <span className="truncate text-xs font-medium">{preset.name}</span>
                    </div>
                    <span className={`shrink-0 font-mono text-[10px] font-semibold ${badgeClass}`}>
                      {preset.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primer & Template Sequences */}
          <div className="space-y-2.5 rounded-md border border-[#E4E4DE] bg-white p-3">
            <h2 className="border-b border-[#E4E4DE] pb-1.5 text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
              Primer &amp; Template Sequences
            </h2>

            {/* Forward Primer */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="fwd-primer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#141619]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#0F4C81]" aria-hidden="true" />
                  Forward (5&apos;&rarr;3&apos;)
                </label>
                <span className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                  {analysis.forward.length} nt · {analysis.forward.gcPercent.toFixed(0)}% GC ·
                  clamp {analysis.forward.gcClamp}/5
                </span>
              </div>
              <input
                id="fwd-primer"
                type="text"
                spellCheck={false}
                value={forwardSeq}
                onChange={(e) => {
                  setForwardSeq(e.target.value.toUpperCase());
                  setActivePresetId('custom');
                  setAppliedCandidateId(null);
                }}
                placeholder="5'-ATGC...-3'"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-2.5 py-1.5 font-mono text-xs tracking-wider text-[#141619] placeholder-[#9CA3AF] focus:border-[#0F4C81] focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
              />
              <ColoredBaseStrip sequence={forwardSeq} />
            </div>

            {/* Reverse Primer */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label
                  htmlFor="rev-primer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#141619]"
                >
                  <span className="h-2 w-2 rounded-full bg-[#E11D48]" aria-hidden="true" />
                  Reverse (5&apos;&rarr;3&apos;)
                </label>
                <span className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                  {analysis.reverse.length} nt · {analysis.reverse.gcPercent.toFixed(0)}% GC ·
                  clamp {analysis.reverse.gcClamp}/5
                </span>
              </div>
              <input
                id="rev-primer"
                type="text"
                spellCheck={false}
                value={reverseSeq}
                onChange={(e) => {
                  setReverseSeq(e.target.value.toUpperCase());
                  setActivePresetId('custom');
                  setAppliedCandidateId(null);
                }}
                placeholder="5'-ATGC...-3'"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-2.5 py-1.5 font-mono text-xs tracking-wider text-[#141619] placeholder-[#9CA3AF] focus:border-[#0F4C81] focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
              />
              <ColoredBaseStrip sequence={reverseSeq} />
            </div>

            {/* Collapsible Template DNA */}
            <div className="rounded-md border border-[#E4E4DE] bg-[#FAFAF8]">
              <button
                type="button"
                onClick={() => setTemplateOpen((v) => !v)}
                aria-expanded={templateOpen}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs font-medium text-[#141619] transition hover:text-[#0F4C81]"
              >
                <span className="flex items-center gap-1.5">
                  {templateOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#5C636E]" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[#5C636E]" aria-hidden="true" />
                  )}
                  Template DNA (5&apos;&rarr;3&apos;)
                </span>
                <span className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                  {cleanSequence(templateSeq).length} bp · {analysis.templateScan.amplicons.length}{' '}
                  band{analysis.templateScan.amplicons.length === 1 ? '' : 's'}
                </span>
              </button>

              {templateOpen && (
                <div className="border-t border-[#E4E4DE] bg-white p-2">
                  <textarea
                    aria-label="Template DNA sequence"
                    rows={5}
                    spellCheck={false}
                    value={templateSeq}
                    onChange={(e) => {
                      setTemplateSeq(e.target.value.toUpperCase());
                      setActivePresetId('custom');
                    }}
                    placeholder="Paste 600–900 bp template DNA sequence..."
                    className="bio-scroller w-full resize-y rounded-sm border border-[#D4D4CE] bg-[#FAFAF8] p-2 font-mono text-[11px] leading-relaxed tracking-wide text-[#141619] focus:border-[#0F4C81] focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
                  />
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#5C636E]">
                    <span>
                      Sites: +{analysis.templateScan.forwardSites.length} Fwd / -
                      {analysis.templateScan.reverseSites.length} Rev
                    </span>
                    <span>Strict 3&apos; 5-nt match</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Reaction Conditions */}
          <div className="space-y-2.5 rounded-md border border-[#E4E4DE] bg-white p-3">
            <div className="flex items-center justify-between border-b border-[#E4E4DE] pb-1.5">
              <h2 className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Reaction Conditions
              </h2>
              <button
                type="button"
                onClick={() =>
                  setConditions({
                    naConc: 50,
                    mgConc: 1.5,
                    dntpConc: 0.2,
                    primerConc: 250,
                    annealingTemp: Number(analysis.recommendedTa.toFixed(0)),
                  })
                }
                title="Reset buffer defaults"
                className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium text-[#5C636E] transition hover:bg-[#F5F5F2] hover:text-[#141619]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            </div>

            <div className="space-y-2.5">
              <RangeSlider
                label="Annealing Temp (Ta)"
                value={conditions.annealingTemp}
                min={45}
                max={72}
                step={0.5}
                unit="°C"
                onChange={(v) => handleConditionChange('annealingTemp', v)}
              />
              <RangeSlider
                label="[Na⁺] Monovalent"
                value={conditions.naConc}
                min={10}
                max={200}
                step={5}
                unit="mM"
                onChange={(v) => handleConditionChange('naConc', v)}
              />
              <RangeSlider
                label="[Mg²⁺] Divalent"
                value={conditions.mgConc}
                min={0.5}
                max={5.0}
                step={0.1}
                unit="mM"
                onChange={(v) => handleConditionChange('mgConc', v)}
              />
              <RangeSlider
                label="[dNTP] Chelator"
                value={conditions.dntpConc}
                min={0.1}
                max={1.0}
                step={0.05}
                unit="mM"
                sublabel={`free Mg²⁺ ${Math.max(0, conditions.mgConc - conditions.dntpConc).toFixed(2)} mM`}
                onChange={(v) => handleConditionChange('dntpConc', v)}
              />
            </div>

            <div className="flex items-center justify-between border-t border-[#E4E4DE] pt-2 font-mono text-[10px] text-[#6B7280]">
              <span>[Primer]: {conditions.primerConc} nM</span>
              <span>Owczarzy / von Ahsen</span>
            </div>
          </div>
        </section>

        {/* ================================================================
            CENTER COLUMN: KPI Strip, Hero Gel + Protocol, Melt Curve & Structure
           ================================================================ */}
        <section className="flex flex-col gap-3 lg:col-span-5 xl:col-span-6">
          {/* Top KPI Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            {/* Fwd Tm */}
            <div className="rounded-md border border-[#E4E4DE] bg-white px-2.5 py-2">
              <div className="text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Fwd Tm
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-[#0F4C81] tabular-nums">
                {analysis.forward.tm.toFixed(1)}°
              </div>
              <div className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                ΔG {analysis.forward.dG37.toFixed(1)}
              </div>
            </div>

            {/* Rev Tm */}
            <div className="rounded-md border border-[#E4E4DE] bg-white px-2.5 py-2">
              <div className="text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Rev Tm
              </div>
              <div className="mt-0.5 font-mono text-lg font-bold text-[#E11D48] tabular-nums">
                {analysis.reverse.tm.toFixed(1)}°
              </div>
              <div className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                ΔG {analysis.reverse.dG37.toFixed(1)}
              </div>
            </div>

            {/* ΔTm */}
            <div
              className={`rounded-md border px-2.5 py-2 ${
                deltaTmDanger
                  ? 'border-[#FECDD3] bg-[#FFF1F2]'
                  : 'border-[#E4E4DE] bg-white'
              }`}
            >
              <div className="text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                ΔTm Gap
              </div>
              <div
                className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                  deltaTmDanger ? 'text-[#BE123C]' : 'text-[#141619]'
                }`}
              >
                {analysis.deltaTm.toFixed(1)}°C
              </div>
              <div className="font-mono text-[10px] text-[#5C636E]">
                {deltaTmDanger ? 'Exceeds 3°C' : 'Target ≤ 3°C'}
              </div>
            </div>

            {/* Worst Dimer ΔG */}
            <div
              className={`rounded-md border px-2.5 py-2 ${
                dimerDanger
                  ? 'border-[#FECDD3] bg-[#FFF1F2]'
                  : dimerWarn
                    ? 'border-[#FDE68A] bg-[#FFFBEB]'
                    : 'border-[#E4E4DE] bg-white'
              }`}
            >
              <div className="text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Worst Dimer
              </div>
              <div
                className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                  dimerDanger
                    ? 'text-[#BE123C]'
                    : dimerWarn
                      ? 'text-[#B45309]'
                      : 'text-[#141619]'
                }`}
              >
                {analysis.worstDimer.dG.toFixed(1)}
              </div>
              <div className="font-mono text-[10px] text-[#5C636E]">
                {dimerDanger ? "3' Critical" : 'kcal/mol'}
              </div>
            </div>

            {/* Worst Hairpin ΔG */}
            <div
              className={`rounded-md border px-2.5 py-2 ${
                hairpinDanger
                  ? 'border-[#FECDD3] bg-[#FFF1F2]'
                  : hairpinWarn
                    ? 'border-[#FDE68A] bg-[#FFFBEB]'
                    : 'border-[#E4E4DE] bg-white'
              }`}
            >
              <div className="text-[10px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Hairpin ΔG
              </div>
              <div
                className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${
                  hairpinDanger
                    ? 'text-[#BE123C]'
                    : hairpinWarn
                      ? 'text-[#B45309]'
                      : 'text-[#141619]'
                }`}
              >
                {analysis.worstHairpin ? hairpinDG.toFixed(1) : '0.0'}
              </div>
              <div className="font-mono text-[10px] text-[#5C636E]">
                {analysis.worstHairpin
                  ? `${analysis.worstHairpin.stemLength}bp stem`
                  : 'None found'}
              </div>
            </div>

            {/* Overall Health Score */}
            <div className={`rounded-md border px-2.5 py-2 ${healthSurface}`}>
              <div className="text-[10px] font-semibold tracking-wider text-[#5C636E] uppercase">
                PCR Health
              </div>
              <div className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${healthColor}`}>
                {analysis.healthScore}
                <span className="text-xs font-normal text-[#5C636E]">/100</span>
              </div>
              <div className={`font-mono text-[10px] font-semibold tracking-wider uppercase ${healthColor}`}>
                {analysis.status}
              </div>
            </div>
          </div>

          {/* Visual Biophysics Grid: Hero Obsidian Gel + PCR Protocol | Melt Curve + Amplicons + Structure */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
            <div className="flex flex-col gap-3 xl:col-span-5">
              <VirtualGel analysis={analysis} />
              <ThermocyclerProtocol
                analysis={analysis}
                onSyncTa={(ta) => handleConditionChange('annealingTemp', ta)}
              />
            </div>

            <div className="flex flex-col gap-3 xl:col-span-7">
              <MeltCurveChart
                analysis={analysis}
                onAnnealingTempChange={(ta) => handleConditionChange('annealingTemp', ta)}
              />

              {/* Compact Amplicon & Binding Locus Summary */}
              <div className="rounded-md border border-[#E4E4DE] bg-white p-3">
                <div className="mb-2 flex items-center justify-between border-b border-[#E4E4DE] pb-1.5">
                  <span className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                    Template Binding &amp; Amplicons
                  </span>
                  <span className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                    {analysis.templateScan.templateLength} bp template
                  </span>
                </div>
                {analysis.templateScan.amplicons.length === 0 ? (
                  <p className="font-mono text-[11px] text-[#BE123C]">
                    No convergent amplicon found (Fwd hits:{' '}
                    {analysis.templateScan.forwardSites.length}, Rev hits:{' '}
                    {analysis.templateScan.reverseSites.length}).
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.templateScan.amplicons.map((amp) => (
                      <div
                        key={amp.id}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 font-mono text-[10.5px] tabular-nums ${
                          amp.isPrimary
                            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                            : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                        }`}
                      >
                        <span className="font-bold">{amp.length} bp</span>
                        <span className="text-[#5C636E]">
                          [{amp.start + 1}..{amp.end}]
                        </span>
                        <span className="text-[9.5px] font-medium">
                          {amp.isPrimary ? 'Primary' : 'Off-target'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Base-by-Base Structure Alignment Viewer */}
              <StructureViewer analysis={analysis} />
            </div>
          </div>
        </section>

        {/* ================================================================
            RIGHT COLUMN: Closed-Loop Multi-Agent Optimizer
           ================================================================ */}
        <section className="lg:col-span-4 xl:col-span-3">
          <OptimizerPanel
            analysis={analysis}
            trace={optimizerTrace}
            traceRunId={traceRunId}
            isRunning={isOptimizing}
            hasApiKey={hasApiKey}
            selectedModel={selectedModel}
            appliedCandidateId={appliedCandidateId}
            onRunOptimize={handleRunOptimizer}
            onApplyPatch={handleApplyPatch}
          />
        </section>
      </main>

      {/* Native <dialog> Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        apiKey={apiKey}
        selectedModel={selectedModel}
        onSave={handleSaveSettings}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Native <dialog> Validated vs Primer3 Benchmark Modal */}
      <BenchmarkModal open={benchmarkOpen} onClose={() => setBenchmarkOpen(false)} />
    </div>
  );
}

export default App;
