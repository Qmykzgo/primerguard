import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Loader2,
  ShieldAlert,
  ShieldCheck,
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
  syncTa: boolean;
  onSyncTaChange: (sync: boolean) => void;
  onRunOptimize: () => void;
  onApplyPatch: (candidate: OptimizationCandidate, syncTa: boolean) => void;
}

const SequenceDiffLine: React.FC<{ label: string; segments: DiffSegment[] }> = ({
  label,
  segments,
}) => (
  <div className="flex items-baseline gap-2 font-mono text-[11px] leading-relaxed">
    <span className="w-7 shrink-0 text-[10px] font-semibold text-[#64748B]">{label}</span>
    <div className="min-w-0 break-all">
      {segments.map((seg, i) => {
        if (seg.type === 'same') {
          return (
            <span key={i} className="text-[#0F172A]">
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
          <span key={i} className="rounded-xs bg-[#D1FAE5] px-0.5 font-semibold text-[#065F46]">
            {seg.text}
          </span>
        );
      })}
    </div>
  </div>
);

const GatePill: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <span
    className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-xs px-1.5 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider uppercase ${
      ok ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-[#FFF1F2] text-[#BE123C]'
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

function scoreToLabel(score: number, hasCrit3: boolean): {
  label: string;
  cls: string;
} {
  if (score >= 80 && !hasCrit3) {
    return { label: 'HEALTHY', cls: 'text-[#047857] bg-[#ECFDF5]' };
  }
  if (score >= 55 && !hasCrit3) {
    return { label: 'WARNING', cls: 'text-[#B45309] bg-[#FFFBEB]' };
  }
  return { label: 'CRITICAL', cls: 'text-[#BE123C] bg-[#FFF1F2]' };
}

export const OptimizerPanel: React.FC<OptimizerPanelProps> = ({
  analysis,
  trace,
  traceRunId,
  isRunning,
  hasApiKey,
  selectedModel,
  appliedCandidateId,
  syncTa,
  onSyncTaChange,
  onRunOptimize,
  onApplyPatch,
}) => {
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
    <aside className="flex h-full flex-col rounded-md border border-[#E2E8F0] bg-white">
      {/* Panel Header */}
      <div className="border-b border-[#E2E8F0] p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
          <h2 className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
            Closed-Loop Optimizer
          </h2>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-[#64748B]">
            {hasApiKey ? selectedModel : 'Hosted AI Auto'}
          </span>
        </div>

        <button
          type="button"
          onClick={onRunOptimize}
          disabled={isRunning}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#0F4C81] px-3.5 py-2.5 text-xs font-semibold tracking-wide text-white transition hover:bg-[#0B3A63] disabled:cursor-wait disabled:opacity-65"
        >
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isRunning ? 'Running 3-Agent Loop...' : 'Diagnose & Optimize'}</span>
        </button>

        <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#475569]">
          <span className="font-mono text-[10.5px]">SantaLucia Verifier Gate</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap select-none">
            <input
              type="checkbox"
              checked={syncTa}
              onChange={(e) => onSyncTaChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#0F4C81]"
            />
            <span>Sync Ta</span>
          </label>
        </div>
      </div>

      {/* Scrollable Agent Trace Body */}
      <div className="bio-scroller flex-1 space-y-3 overflow-y-auto p-3.5">
        {!trace ? (
          <div className="space-y-3">
            {/* Live Issues Preview — low border noise using faint surface contrast */}
            <div className="rounded-md bg-[#F8FAFC] p-3">
              <div className="mb-2 flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
                <span className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
                  Active Telemetry Alerts
                </span>
                <span className="whitespace-nowrap font-mono text-[10.5px] text-[#64748B] tabular-nums">
                  {analysis.issues.length} item{analysis.issues.length === 1 ? '' : 's'}
                </span>
              </div>

              {analysis.issues.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[#047857]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>All thermodynamic &amp; specificity checks passed.</span>
                </div>
              ) : (
                <ul className="space-y-2">
                  {analysis.issues.map((iss) => (
                    <li
                      key={iss.id}
                      className={`rounded-sm border-l-2 p-2.5 text-[11.5px] ${
                        iss.severity === 'critical'
                          ? 'border-[#BE123C] bg-[#FFF1F2] text-[#881337]'
                          : iss.severity === 'warning'
                            ? 'border-[#B45309] bg-[#FFFBEB] text-[#78350F]'
                            : 'border-[#94A3B8] bg-white text-[#0F172A]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>{iss.title}</span>
                        <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] tabular-nums">
                          {iss.metric}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed opacity-90">{iss.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 3-Step Pipeline Preview */}
            <div className="rounded-md bg-[#F8FAFC] p-3 text-xs text-[#475569]">
              <p className="mb-2.5 font-medium text-[#0F172A]">
                Click <strong className="text-[#0F4C81]">Diagnose &amp; Optimize</strong> to run the
                verified optimization loop (one structured Gemini call for both agent roles +
                deterministic local verifier):
              </p>
              <ol className="space-y-2 text-[11.5px] leading-snug">
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-xs bg-white font-mono text-[10px] font-semibold text-[#0F4C81] ring-1 ring-[#E2E8F0]">
                    1
                  </span>
                  <span>
                    <strong className="text-[#0F172A]">Biophysicist Agent</strong> — isolates root
                    causes from SantaLucia ΔG &amp; Tm metrics.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-xs bg-white font-mono text-[10px] font-semibold text-[#0F4C81] ring-1 ring-[#E2E8F0]">
                    2
                  </span>
                  <span>
                    <strong className="text-[#0F172A]">Primer Surgeon Agent</strong> — slides along
                    the template to propose 2–3 candidate patches.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-xs bg-white font-mono text-[10px] font-semibold text-[#0F4C81] ring-1 ring-[#E2E8F0]">
                    3
                  </span>
                  <span>
                    <strong className="text-[#0F172A]">Deterministic Verifier</strong> — gates every
                    candidate through <code className="font-mono text-[#0F172A]">thermo.ts</code> +{' '}
                    <code className="font-mono text-[#0F172A]">structures.ts</code>.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        ) : (
          <div className="space-y-3" key={traceRunId}>
            {/* Pipeline Progress & Execution Telemetry Strip */}
            <div className="space-y-2 rounded-md bg-[#F8FAFC] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10.5px] text-[#475569]">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-semibold text-[#0F172A]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      trace.mode === 'gemini-live' ? 'bg-[#047857]' : 'bg-[#64748B]'
                    }`}
                    aria-hidden="true"
                  />
                  {trace.mode === 'gemini-live'
                    ? `Live Multi-Agent (${trace.modelUsed})`
                    : 'Offline SantaLucia Engine'}
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#0F4C81] tabular-nums">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatMs(trace.elapsedMs)}
                </span>
              </div>

              {trace.mode === 'gemini-live' && trace.llmCallElapsedMs !== undefined ? (
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[9.5px] tracking-tight tabular-nums">
                  <div
                    className={`flex min-w-0 flex-col rounded-xs px-2 py-1 transition-colors ${
                      revealedStage >= 2 ? 'bg-[#EFF6FF] text-[#0F4C81]' : 'bg-white text-[#64748B]'
                    }`}
                  >
                    <span className="whitespace-nowrap font-semibold">
                      LLM (Biophys. + Surgeon)
                    </span>
                    <span className="whitespace-nowrap text-[9px] opacity-85">
                      {revealedStage >= 1 ? formatMs(trace.llmCallElapsedMs) : 'running...'}
                    </span>
                  </div>
                  <div
                    className={`flex min-w-0 flex-col rounded-xs px-2 py-1 transition-colors ${
                      revealedStage >= 3 ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-white text-[#64748B]'
                    }`}
                  >
                    <span className="whitespace-nowrap font-semibold">Deterministic Verifier</span>
                    <span className="whitespace-nowrap text-[9px] opacity-85">
                      {revealedStage >= 3 ? formatMs(trace.verifier.elapsedMs) : 'running...'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1 font-mono text-[9.5px] tracking-tight tabular-nums">
                  {[
                    { step: 1, label: '1. Biophys.', ms: trace.biophysicist.elapsedMs ?? 0 },
                    { step: 2, label: '2. Surgeon', ms: trace.surgeon.elapsedMs ?? 0 },
                    { step: 3, label: '3. Verifier', ms: trace.verifier.elapsedMs },
                  ].map((s) => {
                    const done = revealedStage >= s.step;
                    return (
                      <div
                        key={s.step}
                        className={`flex min-w-0 flex-col rounded-xs px-1.5 py-1 transition-colors ${
                          done ? 'bg-[#EFF6FF] text-[#0F4C81]' : 'bg-white text-[#64748B]'
                        }`}
                      >
                        <span className="whitespace-nowrap font-semibold">{s.label}</span>
                        <span className="whitespace-nowrap text-[9px] opacity-85">
                          {done ? formatMs(s.ms) : 'running...'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {trace.fallbackNotice && (
              <div className="rounded-sm border-l-2 border-[#B45309] bg-[#FFFBEB] px-3 py-2 text-[11px] leading-relaxed text-[#78350F]">
                {trace.fallbackNotice}
              </div>
            )}

            {/* STEP 1: Biophysicist Agent */}
            {revealedStage >= 1 && (
              <section className="agent-step-enter border-b border-[#E2E8F0] pb-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 className="truncate text-[11px] font-bold tracking-wider text-[#0F172A] uppercase">
                    1. Biophysicist Agent
                  </h3>
                  <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] tabular-nums">
                    <span className="text-[#64748B]">{trace.biophysicist.timestampLabel}</span>
                    <span className="rounded-xs bg-[#F1F5F9] px-1.5 py-0.5 font-semibold text-[#0F4C81]">
                      {trace.biophysicist.elapsedMs !== null
                        ? formatMs(trace.biophysicist.elapsedMs)
                        : 'Single LLM call'}
                    </span>
                  </div>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[#0F172A]">
                  {trace.biophysicist.summary}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {trace.biophysicist.findings.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-[11px] leading-relaxed text-[#334155]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F4C81]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* STEP 2: Primer Surgeon Agent */}
            {revealedStage >= 2 ? (
              <section className="agent-step-enter border-b border-[#E2E8F0] pb-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h3 className="truncate text-[11px] font-bold tracking-wider text-[#0F172A] uppercase">
                    2. Primer Surgeon Agent
                  </h3>
                  <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-[10px] tabular-nums">
                    <span className="text-[#475569]">{trace.surgeon.proposalsCount}×</span>
                    <span className="rounded-xs bg-[#F1F5F9] px-1.5 py-0.5 font-semibold text-[#0F4C81]">
                      {trace.surgeon.elapsedMs !== null
                        ? formatMs(trace.surgeon.elapsedMs)
                        : 'Same LLM call'}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[#334155]">
                  {trace.surgeon.strategy}
                </p>
              </section>
            ) : (
              <div className="flex items-center justify-between rounded-sm bg-[#F8FAFC] px-3 py-2 font-mono text-[10.5px] text-[#475569]">
                <span>2. Primer Surgeon Agent — scanning template...</span>
                <span className="font-semibold text-[#0F4C81]">RUNNING</span>
              </div>
            )}

            {/* STEP 3: Deterministic Verifier */}
            {revealedStage >= 3 ? (
              <section className="agent-step-enter space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <h3 className="text-[11px] font-bold tracking-wider text-[#0F172A] uppercase">
                    3. Deterministic Verifier
                  </h3>
                  <span className="whitespace-nowrap rounded-xs bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F4C81] tabular-nums">
                    {formatMs(trace.verifier.elapsedMs)}
                  </span>
                </div>

                {/* Engine Authenticity Bar */}
                <div className="flex flex-wrap items-center justify-between gap-1 rounded-sm border-l-2 border-[#047857] bg-[#ECFDF5] px-2.5 py-1.5 font-mono text-[10px]">
                  <span className="font-semibold text-[#065F46]">
                    {trace.verifier.engineBadge}
                  </span>
                  <span className="whitespace-nowrap text-[#0F172A]">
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
                  <p className="text-[11.5px] text-[#475569]">
                    No improved template-anchored patch found. Ensure a Template DNA sequence
                    (&ge;100 bp) is provided.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {trace.verifier.candidates.map((cand) => {
                      const isApplied = appliedCandidateId === cand.id;
                      const passedGate = cand.gateStatus === 'PASSED';
                      const beforeState = scoreToLabel(
                        cand.beforeMetrics.healthScore,
                        cand.beforeMetrics.worstDimerDG <= -5.0 && cand.beforeMetrics.healthScore < 80
                      );
                      const afterState = scoreToLabel(
                        cand.afterMetrics.healthScore,
                        cand.verified.worstDimer.isCritical3Prime
                      );
                      const healthImproved =
                        cand.afterMetrics.healthScore > cand.beforeMetrics.healthScore;

                      return (
                        <div
                          key={cand.id}
                          className={`rounded-md p-3 transition ${
                            isApplied
                              ? 'border border-[#047857] bg-[#ECFDF5]/40'
                              : passedGate
                                ? 'border border-[#E2E8F0] bg-[#F8FAFC]'
                                : 'border border-[#FECDD3] bg-[#FFF1F2]/40'
                          }`}
                        >
                          {/* Candidate header + technical uppercase gate tag */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-[#0F172A]">
                              {cand.label}
                            </span>
                            {passedGate ? (
                              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xs bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wider text-[#047857] uppercase">
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                PASSED
                              </span>
                            ) : (
                              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xs bg-[#FFF1F2] px-1.5 py-0.5 font-mono text-[9.5px] font-bold tracking-wider text-[#BE123C] uppercase">
                                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                REJECTED
                              </span>
                            )}
                          </div>

                          <p className="mt-1 font-mono text-[10.5px] text-[#475569] tabular-nums">
                            {cand.shiftSummary} ·{' '}
                            <span className="whitespace-nowrap">
                              Ta {cand.recommendedTa.toFixed(1)}°C
                            </span>
                          </p>

                          {/* HERO DEMO MOMENT: Critical -> Healthy Before/After Summary */}
                          <div
                            className={`mt-2.5 rounded-sm border-l-3 bg-white px-2.5 py-2 ${
                              passedGate && healthImproved
                                ? 'border-[#047857]'
                                : passedGate
                                  ? 'border-[#0F4C81]'
                                  : 'border-[#BE123C]'
                            }`}
                          >
                            {/* Status Transition Strip */}
                            <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[9.5px] tracking-wider uppercase">
                              <span className="text-[#64748B]">Outcome</span>
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <span
                                  className={`rounded-xs px-1.5 py-0.5 font-bold ${beforeState.cls}`}
                                >
                                  {beforeState.label}
                                </span>
                                <span className="text-[#64748B]" aria-hidden="true">
                                  &rarr;
                                </span>
                                <span
                                  className={`rounded-xs px-1.5 py-0.5 font-bold ${afterState.cls}`}
                                >
                                  {afterState.label}
                                </span>
                              </span>
                            </div>

                            {/* Primary Bold Metrics: Health & Dimer ΔG */}
                            <div className="grid grid-cols-2 gap-2 border-b border-[#F1F5F9] pb-1.5 font-mono tabular-nums">
                              <div>
                                <div className="text-[9.5px] font-semibold tracking-wider text-[#64748B] uppercase">
                                  Health Score
                                </div>
                                <div className="mt-0.5 flex items-baseline gap-1 text-[13.5px] font-bold whitespace-nowrap">
                                  <span className="text-[#64748B]">
                                    {cand.beforeMetrics.healthScore}
                                  </span>
                                  <span className="text-[#94A3B8]">&rarr;</span>
                                  <span
                                    className={
                                      cand.afterMetrics.healthScore >= 85
                                        ? 'text-[#047857]'
                                        : 'text-[#BE123C]'
                                    }
                                  >
                                    {cand.afterMetrics.healthScore}
                                  </span>
                                </div>
                              </div>
                              <div>
                                <div className="text-[9.5px] font-semibold tracking-wider text-[#64748B] uppercase">
                                  Dimer ΔG
                                </div>
                                <div className="mt-0.5 flex items-baseline gap-1 text-[13.5px] font-bold whitespace-nowrap">
                                  <span className="text-[#64748B]">
                                    {cand.beforeMetrics.worstDimerDG.toFixed(1)}
                                  </span>
                                  <span className="text-[#94A3B8]">&rarr;</span>
                                  <span
                                    className={
                                      !cand.verified.worstDimer.isCritical3Prime
                                        ? 'text-[#047857]'
                                        : 'text-[#BE123C]'
                                    }
                                  >
                                    {cand.afterMetrics.worstDimerDG.toFixed(1)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Secondary Metrics: ΔTm & Bands */}
                            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[10.5px] whitespace-nowrap tabular-nums">
                              <span>
                                <span className="text-[#64748B]">ΔTm: </span>
                                <span className="text-[#475569]">
                                  {cand.beforeMetrics.deltaTm.toFixed(1)}°
                                </span>
                                <span className="mx-0.5 text-[#94A3B8]">&rarr;</span>
                                <strong
                                  className={
                                    cand.afterMetrics.deltaTm <= 3.0
                                      ? 'text-[#047857]'
                                      : 'text-[#BE123C]'
                                  }
                                >
                                  {cand.afterMetrics.deltaTm.toFixed(1)}°
                                </strong>
                              </span>
                              <span>
                                <span className="text-[#64748B]">Bands: </span>
                                <span className="text-[#475569]">
                                  {cand.beforeMetrics.ampliconCount}
                                </span>
                                <span className="mx-0.5 text-[#94A3B8]">&rarr;</span>
                                <strong className="text-[#0F4C81]">
                                  {cand.afterMetrics.ampliconCount}
                                  {cand.afterMetrics.primaryAmpliconBp
                                    ? ` (${cand.afterMetrics.primaryAmpliconBp}bp)`
                                    : ''}
                                </strong>
                              </span>
                            </div>
                          </div>

                          {/* Technical Gate Checklist */}
                          <div className="mt-2 flex flex-wrap gap-1">
                            <GatePill ok={cand.gateChecks.tmBalanced} label="ΔTm≤3°C" />
                            <GatePill
                              ok={cand.gateChecks.noCritical3PrimeDimer}
                              label="No 3' Dimer"
                            />
                            <GatePill ok={cand.gateChecks.noSevereHairpin} label="No Hairpin" />
                            <GatePill ok={cand.gateChecks.singleAmplicon} label="1 Band" />
                          </div>

                          {/* Light-mode Green/Red Sequence Diff */}
                          <div className="mt-2 space-y-1 rounded-sm bg-white p-2">
                            <SequenceDiffLine label="FWD" segments={cand.fwdDiff} />
                            <SequenceDiffLine label="REV" segments={cand.revDiff} />
                          </div>

                          {/* Apply Patch CTA */}
                          <button
                            type="button"
                            onClick={() => onApplyPatch(cand, syncTa)}
                            className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                              isApplied
                                ? 'border-[#047857] bg-[#ECFDF5] text-[#047857]'
                                : passedGate
                                  ? 'border-[#0F4C81] bg-white text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white'
                                  : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#94A3B8] hover:text-[#0F172A]'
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
              <div className="flex items-center justify-between rounded-sm bg-[#F8FAFC] px-3 py-2 font-mono text-[10.5px] text-[#475569]">
                <span>3. Deterministic Verifier — SantaLucia gating...</span>
                <span className="font-semibold text-[#0F4C81]">QUEUED</span>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
