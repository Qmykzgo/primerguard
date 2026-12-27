import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AgentTraceResult,
  DiffSegment,
  GeminiModelId,
  OptimizationCandidate,
} from '../bio/optimizer';
import type { PCRAnalysis } from '../bio/structures';

interface OptimizerPanelProps {
  analysis: PCRAnalysis;
  trace: AgentTraceResult | null;
  traceRunId: number;
  isRunning: boolean;
  hasApiKey: boolean;
  selectedModel: GeminiModelId;
  appliedCandidateId: string | null;
  onRunOptimize: () => void;
  onApplyPatch: (candidate: OptimizationCandidate, syncTa: boolean) => void;
}

const SequenceDiffLine: React.FC<{ label: string; segments: DiffSegment[] }> = ({
  label,
  segments,
}) => (
  <div className="flex items-baseline gap-2 font-mono text-[10.5px] leading-relaxed">
    <span className="w-7 shrink-0 text-[9.5px] font-semibold text-[#6B7280]">{label}</span>
    <div className="min-w-0 break-all">
      {segments.map((seg, i) => {
        if (seg.type === 'same') {
          return (
            <span key={i} className="text-[#141619]">
              {seg.text}
            </span>
          );
        }
        if (seg.type === 'removed') {
          return (
            <span
              key={i}
              className="rounded-xs bg-[#FFE4E6] px-0.5 text-[#9F1239] line-through decoration-[#BE123C]"
            >
              {seg.text}
            </span>
          );
        }
        return (
          <span
            key={i}
            className="rounded-xs bg-[#D1FAE5] px-0.5 font-semibold text-[#065F46]"
          >
            {seg.text}
          </span>
        );
      })}
    </div>
  </div>
);

const GatePill: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <span
    className={`inline-flex items-center gap-0.5 rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-medium ${
      ok
        ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
        : 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]'
    }`}
  >
    {ok ? (
      <Check className="h-2.5 w-2.5" aria-hidden="true" />
    ) : (
      <X className="h-2.5 w-2.5" aria-hidden="true" />
    )}
    {label}
  </span>
);

function formatMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
}

export const OptimizerPanel: React.FC<OptimizerPanelProps> = ({
  analysis,
  trace,
  traceRunId,
  isRunning,
  hasApiKey,
  selectedModel,
  appliedCandidateId,
  onRunOptimize,
  onApplyPatch,
}) => {
  const [syncTa, setSyncTa] = useState(true);
  const [revealedStage, setRevealedStage] = useState<number>(3);

  useEffect(() => {
    if (!trace) {
      setRevealedStage(0);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setRevealedStage(3);
      return;
    }

    setRevealedStage(1);
    const t2 = window.setTimeout(() => setRevealedStage(2), 200);
    const t3 = window.setTimeout(() => setRevealedStage(3), 430);

    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [trace, traceRunId]);

  return (
    <aside className="flex h-full flex-col rounded-md border border-[#E4E4DE] bg-white">
      {/* Panel Header */}
      <div className="border-b border-[#E4E4DE] p-3">
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#E4E4DE] pb-1.5">
          <h2 className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
            Closed-Loop Optimizer
          </h2>
          <span className="font-mono text-[10px] text-[#5C636E]">
            {hasApiKey ? selectedModel : 'Hosted AI Auto'}
          </span>
        </div>

        <button
          type="button"
          onClick={onRunOptimize}
          disabled={isRunning}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#0F4C81] px-3 py-2 text-xs font-semibold tracking-wide text-white transition hover:bg-[#0B3A63] disabled:cursor-wait disabled:opacity-60"
        >
          <Sparkles className={`h-3.5 w-3.5 ${isRunning ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isRunning ? 'Running 3-Agent Loop...' : 'Diagnose & Optimize'}</span>
        </button>

        <div className="mt-2 flex items-center justify-between text-[10px] text-[#5C636E]">
          <span className="font-mono">SantaLucia Verifier Gate</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 select-none">
            <input
              type="checkbox"
              checked={syncTa}
              onChange={(e) => setSyncTa(e.target.checked)}
              className="h-3 w-3 rounded border-[#D4D4CE] accent-[#0F4C81]"
            />
            <span>Sync Ta</span>
          </label>
        </div>
      </div>

      {/* Scrollable Agent Trace Body */}
      <div className="bio-scroller flex-1 space-y-2.5 overflow-y-auto p-3">
        {!trace ? (
          <div className="space-y-2.5">
            {/* Live Issues Preview */}
            <div className="rounded-md border border-[#E4E4DE] bg-[#FAFAF8] p-2.5">
              <div className="mb-1.5 flex items-center justify-between border-b border-[#E4E4DE] pb-1">
                <span className="text-[10.5px] font-semibold tracking-wider text-[#6B7280] uppercase">
                  Active Telemetry Alerts
                </span>
                <span className="font-mono text-[10px] text-[#5C636E] tabular-nums">
                  {analysis.issues.length} item{analysis.issues.length === 1 ? '' : 's'}
                </span>
              </div>

              {analysis.issues.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[#047857]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>All thermodynamic &amp; specificity checks passed.</span>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {analysis.issues.map((iss) => (
                    <li
                      key={iss.id}
                      className={`rounded-sm border p-2 text-[11px] ${
                        iss.severity === 'critical'
                          ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]'
                          : iss.severity === 'warning'
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                            : 'border-[#E4E4DE] bg-white text-[#141619]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>{iss.title}</span>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums">
                          {iss.metric}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug opacity-90">{iss.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 3-Step Pipeline Preview */}
            <div className="rounded-md border border-dashed border-[#D4D4CE] bg-[#FAFAF8] p-3 text-xs text-[#5C636E]">
              <p className="mb-2 font-medium text-[#141619]">
                Click <strong className="text-[#0F4C81]">Diagnose &amp; Optimize</strong> to run the
                verified 3-agent loop:
              </p>
              <ol className="space-y-1.5 text-[11px]">
                <li className="flex items-start gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[#D4D4CE] bg-white font-mono text-[10px] font-semibold text-[#0F4C81]">
                    1
                  </span>
                  <span>
                    <strong className="text-[#141619]">Biophysicist Agent</strong> — isolates root
                    causes from SantaLucia ΔG &amp; Tm metrics.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[#D4D4CE] bg-white font-mono text-[10px] font-semibold text-[#0F4C81]">
                    2
                  </span>
                  <span>
                    <strong className="text-[#141619]">Primer Surgeon Agent</strong> — slides along
                    the template to propose 2–3 candidate patches.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[#D4D4CE] bg-white font-mono text-[10px] font-semibold text-[#0F4C81]">
                    3
                  </span>
                  <span>
                    <strong className="text-[#141619]">Deterministic Verifier</strong> — gates every
                    candidate through <code className="font-mono text-[#141619]">thermo.ts</code> +{' '}
                    <code className="font-mono text-[#141619]">structures.ts</code>.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5" key={traceRunId}>
            {/* Pipeline Progress & Execution Telemetry Strip */}
            <div className="space-y-2 rounded-md border border-[#E4E4DE] bg-[#FAFAF8] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-[#5C636E]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#141619]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      trace.mode === 'gemini-live' ? 'bg-[#047857]' : 'bg-[#6B7280]'
                    }`}
                    aria-hidden="true"
                  />
                  {trace.mode === 'gemini-live'
                    ? `Live Multi-Agent (${trace.modelUsed})`
                    : 'Offline SantaLucia Engine'}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#0F4C81] tabular-nums">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatMs(trace.elapsedMs)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 font-mono text-[9.5px] tabular-nums">
                {[
                  { step: 1, label: '1. Biophys.', ms: trace.biophysicist.elapsedMs },
                  { step: 2, label: '2. Surgeon', ms: trace.surgeon.elapsedMs },
                  { step: 3, label: '3. Verifier', ms: trace.verifier.elapsedMs },
                ].map((s) => {
                  const done = revealedStage >= s.step;
                  return (
                    <div
                      key={s.step}
                      className={`flex flex-col rounded-sm border px-2 py-1 transition-colors ${
                        done
                          ? 'border-[#0F4C81]/30 bg-[#F0F6FB] text-[#0F4C81]'
                          : 'border-[#E4E4DE] bg-white text-[#6B7280]'
                      }`}
                    >
                      <span className="truncate font-semibold">{s.label}</span>
                      <span className="text-[9px] opacity-85">
                        {done ? formatMs(s.ms) : 'running...'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {trace.fallbackNotice && (
              <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2 text-[11px] text-[#92400E]">
                {trace.fallbackNotice}
              </div>
            )}

            {/* STEP 1: Biophysicist Agent */}
            {revealedStage >= 1 && (
              <section className="agent-step-enter rounded-md border border-[#E4E4DE] bg-white p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#E4E4DE] pb-1">
                  <h3 className="truncate text-[10.5px] font-bold tracking-wider text-[#141619] uppercase">
                    1. Biophysicist Agent
                  </h3>
                  <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[9.5px] tabular-nums">
                    <span className="text-[#6B7280]">{trace.biophysicist.timestampLabel}</span>
                    <span className="rounded-sm border border-[#E4E4DE] bg-[#FAFAF8] px-1.5 py-0.5 font-semibold text-[#0F4C81]">
                      {formatMs(trace.biophysicist.elapsedMs)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[#141619]">
                  {trace.biophysicist.summary}
                </p>
                <ul className="mt-1.5 space-y-1 border-t border-[#E4E4DE] pt-1.5">
                  {trace.biophysicist.findings.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5 text-[10.5px] text-[#5C636E]">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0F4C81]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* STEP 2: Primer Surgeon Agent */}
            {revealedStage >= 2 ? (
              <section className="agent-step-enter rounded-md border border-[#E4E4DE] bg-white p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#E4E4DE] pb-1">
                  <h3 className="truncate text-[10.5px] font-bold tracking-wider text-[#141619] uppercase">
                    2. Primer Surgeon Agent
                  </h3>
                  <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[9.5px] tabular-nums">
                    <span className="text-[#5C636E]">{trace.surgeon.proposalsCount}×</span>
                    <span className="rounded-sm border border-[#E4E4DE] bg-[#FAFAF8] px-1.5 py-0.5 font-semibold text-[#0F4C81]">
                      {formatMs(trace.surgeon.elapsedMs)}
                    </span>
                  </div>
                </div>
                <p className="text-[10.5px] leading-relaxed text-[#5C636E]">
                  {trace.surgeon.strategy}
                </p>
              </section>
            ) : (
              <div className="flex items-center justify-between rounded-md border border-dashed border-[#D4D4CE] bg-[#FAFAF8] px-2.5 py-2 font-mono text-[10px] text-[#5C636E]">
                <span>2. Primer Surgeon Agent — scanning template...</span>
                <span className="text-[#0F4C81]">RUNNING</span>
              </div>
            )}

            {/* STEP 3: Deterministic Verifier */}
            {revealedStage >= 3 ? (
              <section className="agent-step-enter space-y-2 rounded-md border border-[#E4E4DE] bg-white p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#E4E4DE] pb-1">
                  <h3 className="text-[10.5px] font-bold tracking-wider text-[#141619] uppercase">
                    3. Deterministic Verifier
                  </h3>
                  <span className="rounded-sm border border-[#E4E4DE] bg-[#FAFAF8] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#0F4C81] tabular-nums">
                    {formatMs(trace.verifier.elapsedMs)}
                  </span>
                </div>

                {/* Engine Authenticity Banner */}
                <div className="flex flex-wrap items-center justify-between gap-1 rounded-sm border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 font-mono text-[9.5px]">
                  <span className="font-semibold text-[#047857]">
                    {trace.verifier.engineBadge}
                  </span>
                  <span className="text-[#141619]">
                    <strong className="text-[#047857]">{trace.verifier.passedCount} PASSED</strong>
                    {trace.verifier.rejectedCount > 0 && (
                      <>
                        {' · '}
                        <strong className="text-[#BE123C]">
                          {trace.verifier.rejectedCount} REJECTED
                        </strong>
                      </>
                    )}
                  </span>
                </div>

                {trace.verifier.candidates.length === 0 ? (
                  <p className="text-[11px] text-[#5C636E]">
                    No improved template-anchored patch found. Ensure a Template DNA sequence
                    (&ge;100 bp) is provided.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {trace.verifier.candidates.map((cand) => {
                      const isApplied = appliedCandidateId === cand.id;
                      const passedGate = cand.gateStatus === 'PASSED';
                      return (
                        <div
                          key={cand.id}
                          className={`rounded-md border p-2.5 transition ${
                            isApplied
                              ? 'border-[#047857] bg-[#ECFDF5]/60'
                              : passedGate
                                ? 'border-[#E4E4DE] bg-[#FAFAF8] hover:border-[#D4D4CE]'
                                : 'border-[#FECDD3] bg-[#FFF1F2]/50'
                          }`}
                        >
                          {/* Candidate header + explicit PASSED / REJECTED thermodynamic gate */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-[#141619]">
                              {cand.label}
                            </span>
                            {passedGate ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#047857]">
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                PASSED
                              </span>
                            ) : (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#FECDD3] bg-[#FFF1F2] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#BE123C]">
                                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                REJECTED
                              </span>
                            )}
                          </div>

                          <p className="mt-1 font-mono text-[10px] text-[#5C636E]">
                            {cand.shiftSummary} · Rec. Ta {cand.recommendedTa.toFixed(1)}°C
                          </p>

                          {/* Thermodynamic Gate Checklist */}
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <GatePill ok={cand.gateChecks.tmBalanced} label="ΔTm≤3°C" />
                            <GatePill ok={cand.gateChecks.noCritical3PrimeDimer} label="No 3' Dimer" />
                            <GatePill ok={cand.gateChecks.noSevereHairpin} label="No Hairpin" />
                            <GatePill ok={cand.gateChecks.singleAmplicon} label="1 Band" />
                          </div>

                          {/* Verified Before -> After Metrics */}
                          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-sm border border-[#E4E4DE] bg-white p-2 font-mono text-[10px] tabular-nums">
                            <div>
                              <span className="text-[#6B7280]">Health: </span>
                              <span className="text-[#5C636E]">{cand.beforeMetrics.healthScore}</span>
                              <span className="mx-1 text-[#9CA3AF]">&rarr;</span>
                              <span
                                className={`font-bold ${
                                  cand.afterMetrics.healthScore >= 85
                                    ? 'text-[#047857]'
                                    : 'text-[#BE123C]'
                                }`}
                              >
                                {cand.afterMetrics.healthScore}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6B7280]">ΔTm: </span>
                              <span className="text-[#5C636E]">
                                {cand.beforeMetrics.deltaTm.toFixed(1)}°
                              </span>
                              <span className="mx-1 text-[#9CA3AF]">&rarr;</span>
                              <span
                                className={`font-bold ${
                                  cand.afterMetrics.deltaTm <= 3.0
                                    ? 'text-[#047857]'
                                    : 'text-[#BE123C]'
                                }`}
                              >
                                {cand.afterMetrics.deltaTm.toFixed(1)}°
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6B7280]">Dimer: </span>
                              <span className="text-[#5C636E]">
                                {cand.beforeMetrics.worstDimerDG.toFixed(1)}
                              </span>
                              <span className="mx-1 text-[#9CA3AF]">&rarr;</span>
                              <span
                                className={`font-bold ${
                                  !cand.verified.worstDimer.isCritical3Prime
                                    ? 'text-[#047857]'
                                    : 'text-[#BE123C]'
                                }`}
                              >
                                {cand.afterMetrics.worstDimerDG.toFixed(1)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#6B7280]">Bands: </span>
                              <span className="text-[#5C636E]">
                                {cand.beforeMetrics.ampliconCount}
                              </span>
                              <span className="mx-1 text-[#9CA3AF]">&rarr;</span>
                              <span className="font-bold text-[#0F4C81]">
                                {cand.afterMetrics.ampliconCount}
                                {cand.afterMetrics.primaryAmpliconBp
                                  ? ` (${cand.afterMetrics.primaryAmpliconBp}bp)`
                                  : ''}
                              </span>
                            </div>
                          </div>

                          {/* Light-mode Green/Red Sequence Diff */}
                          <div className="mt-2 space-y-1 rounded-sm border border-[#E4E4DE] bg-white p-2">
                            <SequenceDiffLine label="FWD" segments={cand.fwdDiff} />
                            <SequenceDiffLine label="REV" segments={cand.revDiff} />
                          </div>

                          {/* Apply Patch CTA */}
                          <button
                            type="button"
                            onClick={() => onApplyPatch(cand, syncTa)}
                            className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                              isApplied
                                ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                                : passedGate
                                  ? 'border-[#0F4C81] bg-white text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white'
                                  : 'border-[#D4D4CE] bg-white text-[#5C636E] hover:border-[#9CA3AF] hover:text-[#141619]'
                            }`}
                          >
                            {isApplied ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Patch Applied
                              </>
                            ) : (
                              <>
                                <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                                {passedGate ? 'Apply Patch' : 'Apply Anyway (Failed Gate)'}
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <div className="flex items-center justify-between rounded-md border border-dashed border-[#D4D4CE] bg-[#FAFAF8] px-2.5 py-2 font-mono text-[10px] text-[#5C636E]">
                <span>3. Deterministic Verifier — SantaLucia gating...</span>
                <span>QUEUED</span>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
