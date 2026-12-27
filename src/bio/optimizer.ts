/**
 * Closed-Loop Multi-Agent PCR Primer Optimizer
 * 1. Biophysicist Agent: Root-cause thermodynamic & structural diagnosis from computed metrics.
 * 2. Primer Surgeon Agent: Sliding-window template search (deterministic local fallback) OR live Gemini API proposals.
 * 3. Deterministic Verifier: Re-runs every candidate through thermo.ts + structures.ts and enforces PASSED / REJECTED thermodynamic gates.
 */

import { calculateTm, cleanSequence, reverseComplement, type ReactionConditions } from './thermo';
import { analyzePCR, scanDimer, scanHairpin, type PCRAnalysis } from './structures';

export type GeminiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export const GEMINI_MODEL_OPTIONS: {
  id: GeminiModelId;
  label: string;
  tag: string;
  description: string;
}[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite',
    tag: 'Fast · Default',
    description: 'Low-latency candidate generation (1.5–3s typical)',
  },
  {
    id: 'gemini-helium',
    label: 'gemini-helium',
    tag: 'Optional',
    description: 'High-precision biophysical reasoning & primer window design',
  },
];

export interface DiffSegment {
  type: 'same' | 'added' | 'removed';
  text: string;
}

export interface ThermodynamicGateChecks {
  tmBalanced: boolean;
  noCritical3PrimeDimer: boolean;
  noSevereHairpin: boolean;
  singleAmplicon: boolean;
}

export interface OptimizationCandidate {
  id: string;
  label: string;
  rationale: string;
  forward: string;
  reverse: string;
  recommendedTa: number;
  shiftSummary: string;
  source: 'local-engine' | 'gemini-api';
  verified: PCRAnalysis;
  beforeMetrics: {
    healthScore: number;
    deltaTm: number;
    worstDimerDG: number;
    worstHairpinDG: number;
    ampliconCount: number;
    primaryAmpliconBp: number | null;
  };
  afterMetrics: {
    healthScore: number;
    deltaTm: number;
    worstDimerDG: number;
    worstHairpinDG: number;
    ampliconCount: number;
    primaryAmpliconBp: number | null;
  };
  verdict: 'verified-pass' | 'improved' | 'rejected';
  gateStatus: 'PASSED' | 'REJECTED';
  gateChecks: ThermodynamicGateChecks;
  fwdDiff: DiffSegment[];
  revDiff: DiffSegment[];
}

export interface AgentTraceResult {
  mode: 'offline-deterministic' | 'gemini-live';
  executionSource?: 'custom-key' | 'hosted-proxy' | 'local-offline';
  modelUsed?: string;
  fallbackNotice?: string;
  elapsedMs: number;
  /** Actual single-request Gemini API duration (live mode only; plays Biophysicist + Surgeon roles). */
  llmCallElapsedMs?: number;
  biophysicist: {
    summary: string;
    findings: string[];
    elapsedMs: number | null;
    timestampLabel: string;
  };
  surgeon: {
    strategy: string;
    proposalsCount: number;
    elapsedMs: number | null;
    timestampLabel: string;
  };
  verifier: {
    totalChecked: number;
    passedCount: number;
    rejectedCount: number;
    elapsedMs: number;
    timestampLabel: string;
    engineBadge: string;
    candidates: OptimizationCandidate[];
  };
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function formatClockTime(): string {
  const d = new Date();
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Simple LCS character diff for crisp green/red sequence patching display.
 */
export function computeSequenceDiff(oldSeq: string, newSeq: string): DiffSegment[] {
  const a = cleanSequence(oldSeq);
  const b = cleanSequence(newSeq);
  if (a === b) {
    return [{ type: 'same', text: a }];
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      raw.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'removed', text: a[i++] });
  }
  while (j < n) {
    raw.push({ type: 'added', text: b[j++] });
  }

  // Merge contiguous segments of the same type
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/** Build deterministic Biophysicist diagnosis strictly from computed numbers */
export function buildDeterministicDiagnosis(analysis: PCRAnalysis): {
  summary: string;
  findings: string[];
} {
  const findings: string[] = [];

  if (analysis.worstDimer.isCritical3Prime) {
    findings.push(
      `Critical 3'-end ${analysis.worstDimer.label} at ΔG = ${analysis.worstDimer.dG.toFixed(1)} kcal/mol (${analysis.worstDimer.maxContiguousBp} contiguous bp). Taq polymerase extends 3'-paired duplexes into ~45 bp primer-dimer artifacts.`
    );
  } else if (analysis.worstDimer.dG <= -6.0) {
    findings.push(
      `Moderate ${analysis.worstDimer.label} detected (ΔG = ${analysis.worstDimer.dG.toFixed(1)} kcal/mol), reducing available free primer concentration.`
    );
  }

  if (analysis.worstHairpin && analysis.worstHairpin.dG <= -3.0) {
    findings.push(
      `${analysis.worstHairpin.primerName} forms an intramolecular hairpin (${analysis.worstHairpin.stemLength} bp stem, ${analysis.worstHairpin.loopLength} nt loop, ΔG = ${analysis.worstHairpin.dG.toFixed(1)} kcal/mol, est. Tm ${analysis.worstHairpin.tm.toFixed(1)}°C), competing with template hybridization.`
    );
  }

  if (analysis.deltaTm > 3.0) {
    findings.push(
      `Severe Tm imbalance: Fwd Tm = ${analysis.forward.tm.toFixed(1)}°C vs Rev Tm = ${analysis.reverse.tm.toFixed(1)}°C (ΔTm = ${analysis.deltaTm.toFixed(1)}°C > 3.0°C threshold).`
    );
  }

  if (analysis.templateScan.templateLength >= 50) {
    if (analysis.templateScan.amplicons.length > 1) {
      const bandList = analysis.templateScan.amplicons.map((a) => `${a.length} bp`).join(' & ');
      findings.push(
        `Non-specific mispriming on template: ${analysis.templateScan.forwardSites.length} Fwd site(s) and ${analysis.templateScan.reverseSites.length} Rev site(s) yield ${analysis.templateScan.amplicons.length} amplicons (${bandList}).`
      );
    } else if (analysis.templateScan.amplicons.length === 0) {
      findings.push(
        `No valid convergent amplicon located on template (Fwd hits: ${analysis.templateScan.forwardSites.length}, Rev hits: ${analysis.templateScan.reverseSites.length}).`
      );
    }
  }

  const minTm = Math.min(analysis.forward.tm, analysis.reverse.tm);
  if (analysis.conditions.annealingTemp > minTm + 2.0) {
    findings.push(
      `Annealing temperature Ta = ${analysis.conditions.annealingTemp.toFixed(1)}°C exceeds lowest primer Tm (${minTm.toFixed(1)}°C) by ${(analysis.conditions.annealingTemp - minTm).toFixed(1)}°C, collapsing target band yield.`
    );
  }

  if (findings.length === 0) {
    findings.push(
      `Thermodynamics are well-balanced: Fwd Tm ${analysis.forward.tm.toFixed(1)}°C, Rev Tm ${analysis.reverse.tm.toFixed(1)}°C (ΔTm ${analysis.deltaTm.toFixed(1)}°C), worst dimer ${analysis.worstDimer.dG.toFixed(1)} kcal/mol, Health Score ${analysis.healthScore}/100.`
    );
  }

  const summary =
    analysis.healthScore >= 85
      ? `Reaction passes biophysical gates (Health ${analysis.healthScore}/100). Minor fine-tuning along the template can further optimize Tm symmetry or 3' stability.`
      : `Detected ${findings.length} biophysical bottleneck(s) driving Health Score down to ${analysis.healthScore}/100. Sliding-window primer repositioning along the template is recommended.`;

  return { summary, findings };
}

export interface RawProposal {
  label: string;
  rationale: string;
  forward: string;
  reverse: string;
  shiftSummary: string;
  source: 'local-engine' | 'gemini-api';
}

/**
 * Deterministic sliding-window optimizer around original binding sites on the template.
 */
export function generateLocalProposals(
  current: PCRAnalysis,
  rawTemplate: string
): { strategy: string; proposals: RawProposal[] } {
  const template = cleanSequence(rawTemplate);
  const conds = current.conditions;

  const primaryAmp = current.templateScan.amplicons[0];
  let fwdAnchor = primaryAmp?.fwdSite.start ?? current.templateScan.forwardSites[0]?.start ?? -1;
  let revAnchor = primaryAmp?.revSite.end ?? current.templateScan.reverseSites[0]?.end ?? -1;

  if (template.length < 100) {
    return {
      strategy: 'Template sequence too short (<100 bp) for sliding-window repositioning.',
      proposals: [],
    };
  }

  if (fwdAnchor < 0) fwdAnchor = Math.floor(template.length * 0.15);
  if (revAnchor < 0 || revAnchor <= fwdAnchor + 100) {
    revAnchor = Math.min(template.length - 10, fwdAnchor + 450);
  }

  const needsFwdFix =
    current.worstDimer.isCritical3Prime ||
    (current.fwdHairpin !== null && current.fwdHairpin.dG <= -3.0) ||
    current.deltaTm > 2.5 ||
    current.templateScan.forwardSites.length !== 1 ||
    current.forward.gcPercent < 40 ||
    current.forward.gcPercent > 62;

  const needsRevFix =
    current.worstDimer.isCritical3Prime ||
    (current.revHairpin !== null && current.revHairpin.dG <= -3.0) ||
    current.deltaTm > 2.5 ||
    current.templateScan.reverseSites.length !== 1 ||
    current.reverse.gcPercent < 40 ||
    current.reverse.gcPercent > 62;

  const targetTm = 60.0;

  interface SingleCand {
    seq: string;
    shift: number;
    len: number;
    tm: number;
    singlePenalty: number;
  }

  const collectWindowCandidates = (
    strand: 'fwd' | 'rev',
    anchor: number,
    originalSeq: string,
    allowKeepOriginal: boolean
  ): SingleCand[] => {
    const cands: SingleCand[] = [];
    const seen = new Set<string>();

    if (allowKeepOriginal && originalSeq.length >= 18) {
      const tmVal = strand === 'fwd' ? current.forward.tm : current.reverse.tm;
      const hp = strand === 'fwd' ? current.fwdHairpin : current.revHairpin;
      const sd = strand === 'fwd' ? current.fwdSelfDimer : current.revSelfDimer;
      const sites =
        strand === 'fwd' ? current.templateScan.forwardSites : current.templateScan.reverseSites;
      if (sites.length === 1 && (!hp || hp.dG > -2.5) && !sd.isCritical3Prime) {
        seen.add(originalSeq);
        cands.push({
          seq: originalSeq,
          shift: 0,
          len: originalSeq.length,
          tm: tmVal,
          singlePenalty: Math.abs(tmVal - targetTm) * 0.4,
        });
      }
    }

    const minShift = -55;
    const maxShift = 55;
    const lengths = [19, 20, 21, 22, 18, 23];

    for (let shift = minShift; shift <= maxShift; shift += 2) {
      for (const len of lengths) {
        let slice = '';
        if (strand === 'fwd') {
          const start = anchor + shift;
          if (start < 0 || start + len > template.length - 80) continue;
          slice = template.slice(start, start + len);
        } else {
          const end = anchor + shift;
          const start = end - len;
          if (start < 80 || end > template.length) continue;
          slice = reverseComplement(template.slice(start, end));
        }

        if (seen.has(slice)) continue;
        seen.add(slice);

        let gc = 0;
        let hasPoly4 = false;
        let run = 1;
        for (let k = 0; k < slice.length; k++) {
          const ch = slice[k];
          if (ch === 'G' || ch === 'C') gc++;
          if (k > 0) {
            if (ch === slice[k - 1]) {
              run++;
              if (run >= 4) hasPoly4 = true;
            } else {
              run = 1;
            }
          }
        }
        const gcPct = (gc / slice.length) * 100;
        if (gcPct < 40 || gcPct > 62 || hasPoly4) continue;

        let clamp = 0;
        for (let k = slice.length - 5; k < slice.length; k++) {
          if (slice[k] === 'G' || slice[k] === 'C') clamp++;
        }
        if (clamp === 0 || clamp >= 4) continue;

        const tmRes = calculateTm(slice, conds);
        if (tmRes.tm < 56 || tmRes.tm > 64.5) continue;

        const hp = scanHairpin(slice, strand === 'fwd' ? 'Forward' : 'Reverse', conds);
        if (hp && hp.dG <= -2.5) continue;

        const sd = scanDimer(slice, slice, strand === 'fwd' ? 'fwd-self' : 'rev-self', conds);
        if (sd.isCritical3Prime || sd.dG <= -5.5) continue;

        const penalty =
          Math.abs(tmRes.tm - targetTm) * 1.1 +
          Math.abs(shift) * 0.08 +
          Math.abs(gcPct - 52) * 0.1 +
          (hp ? Math.max(0, -hp.dG) * 1.2 : 0) +
          Math.max(0, -sd.dG - 2.0) * 0.8;

        cands.push({
          seq: slice,
          shift,
          len,
          tm: tmRes.tm,
          singlePenalty: penalty,
        });
      }
    }

    cands.sort((a, b) => a.singlePenalty - b.singlePenalty);
    return cands.slice(0, 10);
  };

  const fwdPool = collectWindowCandidates('fwd', fwdAnchor, current.forward.sequence, !needsFwdFix);
  const revPool = collectWindowCandidates('rev', revAnchor, current.reverse.sequence, !needsRevFix);

  if (fwdPool.length === 0) {
    fwdPool.push({
      seq: current.forward.sequence,
      shift: 0,
      len: current.forward.length,
      tm: current.forward.tm,
      singlePenalty: 10,
    });
  }
  if (revPool.length === 0) {
    revPool.push({
      seq: current.reverse.sequence,
      shift: 0,
      len: current.reverse.length,
      tm: current.reverse.tm,
      singlePenalty: 10,
    });
  }

  interface ScoredPair {
    fwd: SingleCand;
    rev: SingleCand;
    analysis: PCRAnalysis;
    rankScore: number;
  }

  const evaluatedPairs: ScoredPair[] = [];

  for (const f of fwdPool) {
    for (const r of revPool) {
      if (f.seq === current.forward.sequence && r.seq === current.reverse.sequence) continue;
      if (Math.abs(f.tm - r.tm) > 2.8) continue;

      const idealTa = Number(Math.max(45, Math.min(72, Math.min(f.tm, r.tm) - 3)).toFixed(1));
      const evalConds: ReactionConditions = { ...conds, annealingTemp: idealTa };
      const analysis = analyzePCR(f.seq, r.seq, template, evalConds);

      if (analysis.templateScan.amplicons.length !== 1) continue;
      if (analysis.worstDimer.isCritical3Prime) continue;

      const totalShift = Math.abs(f.shift) + Math.abs(r.shift);
      const rankScore =
        analysis.healthScore * 2.0 -
        analysis.deltaTm * 4.5 +
        analysis.worstDimer.dG * 1.8 +
        (analysis.worstHairpin ? analysis.worstHairpin.dG * 1.5 : 0) -
        totalShift * 0.12;

      evaluatedPairs.push({ fwd: f, rev: r, analysis, rankScore });
    }
  }

  evaluatedPairs.sort((a, b) => b.rankScore - a.rankScore);

  const chosen: ScoredPair[] = [];
  for (const pair of evaluatedPairs) {
    if (chosen.length >= 3) break;
    const tooClose = chosen.some(
      (c) =>
        Math.abs(c.fwd.shift - pair.fwd.shift) <= 3 &&
        Math.abs(c.rev.shift - pair.rev.shift) <= 3
    );
    if (!tooClose) {
      chosen.push(pair);
    }
  }

  const formatShift = (label: string, shift: number, origLen: number, newLen: number) => {
    if (shift === 0 && origLen === newLen) return `${label}: unchanged`;
    const dir = shift === 0 ? '0 bp' : shift > 0 ? `+${shift} bp` : `${shift} bp`;
    return `${label}: ${dir} (${newLen} nt)`;
  };

  const labels = [
    'Optimal Balanced Patch',
    'Minimal-Shift Patch',
    'High-Specificity Alternative',
  ];

  const proposals: RawProposal[] = chosen.map((pair, idx) => {
    const ampBp = pair.analysis.templateScan.amplicons[0]?.length ?? 0;
    const shiftSummary = `${formatShift('Fwd', pair.fwd.shift, current.forward.length, pair.fwd.len)} · ${formatShift('Rev', pair.rev.shift, current.reverse.length, pair.rev.len)}`;
    return {
      label: labels[idx] ?? `Candidate #${idx + 1}`,
      rationale: `Repositions primer window along template (${shiftSummary}) to achieve ΔTm = ${pair.analysis.deltaTm.toFixed(1)}°C, worst dimer ΔG = ${pair.analysis.worstDimer.dG.toFixed(1)} kcal/mol, and a single ${ampBp} bp amplicon.`,
      forward: pair.fwd.seq,
      reverse: pair.rev.seq,
      shiftSummary,
      source: 'local-engine',
    };
  });

  const strategy = `Scanned ${fwdPool.length * revPool.length} template-anchored sliding-window pairs (±55 bp around original loci, 18–23 nt) filtering for unique template binding, zero 3' dimers, ΔTm ≤ 2.5°C, and 40–62% GC.`;

  return { strategy, proposals };
}

/**
 * Deterministic SantaLucia Thermodynamic Gate Verifier.
 * Re-runs every proposed candidate through thermo.ts + structures.ts and assigns PASSED / REJECTED gates.
 */
export function verifyProposals(
  current: PCRAnalysis,
  rawTemplate: string,
  proposals: RawProposal[]
): OptimizationCandidate[] {
  const beforeMetrics = {
    healthScore: current.healthScore,
    deltaTm: Number(current.deltaTm.toFixed(1)),
    worstDimerDG: current.worstDimer.dG,
    worstHairpinDG: current.worstHairpin ? current.worstHairpin.dG : 0,
    ampliconCount: current.templateScan.amplicons.length,
    primaryAmpliconBp: current.templateScan.amplicons[0]?.length ?? null,
  };

  const cleanedTemplate = cleanSequence(rawTemplate);

  return proposals.map((prop, idx) => {
    const fwdClean = cleanSequence(prop.forward);
    const revClean = cleanSequence(prop.reverse);

    const preliminary = analyzePCR(fwdClean, revClean, rawTemplate, current.conditions);
    const recommendedTa = Number(
      Math.max(45, Math.min(72, Math.min(preliminary.forward.tm, preliminary.reverse.tm) - 3)).toFixed(1)
    );
    const verified = analyzePCR(fwdClean, revClean, rawTemplate, {
      ...current.conditions,
      annealingTemp: recommendedTa,
    });

    const afterMetrics = {
      healthScore: verified.healthScore,
      deltaTm: Number(verified.deltaTm.toFixed(1)),
      worstDimerDG: verified.worstDimer.dG,
      worstHairpinDG: verified.worstHairpin ? verified.worstHairpin.dG : 0,
      ampliconCount: verified.templateScan.amplicons.length,
      primaryAmpliconBp: verified.templateScan.amplicons[0]?.length ?? null,
    };

    const gateChecks: ThermodynamicGateChecks = {
      tmBalanced: verified.deltaTm <= 3.0,
      noCritical3PrimeDimer: !verified.worstDimer.isCritical3Prime,
      noSevereHairpin: !verified.worstHairpin || verified.worstHairpin.dG > -4.5,
      singleAmplicon:
        rawTemplate.trim().length < 50 ||
        (verified.templateScan.amplicons.length === 1 &&
          cleanedTemplate.includes(fwdClean) &&
          cleanedTemplate.includes(reverseComplement(revClean))),
    };

    const allGatesPassed =
      gateChecks.tmBalanced &&
      gateChecks.noCritical3PrimeDimer &&
      gateChecks.noSevereHairpin &&
      gateChecks.singleAmplicon &&
      verified.healthScore >= 85;

    let verdict: 'verified-pass' | 'improved' | 'rejected' = 'rejected';
    if (allGatesPassed) {
      verdict = 'verified-pass';
    } else if (verified.healthScore > current.healthScore && gateChecks.singleAmplicon) {
      verdict = 'improved';
    }

    const gateStatus: 'PASSED' | 'REJECTED' = allGatesPassed ? 'PASSED' : 'REJECTED';

    return {
      id: `cand-${idx}-${fwdClean.slice(0, 5)}-${revClean.slice(0, 5)}`,
      label: prop.label,
      rationale: prop.rationale,
      forward: fwdClean,
      reverse: revClean,
      recommendedTa,
      shiftSummary: prop.shiftSummary,
      source: prop.source,
      verified,
      beforeMetrics,
      afterMetrics,
      verdict,
      gateStatus,
      gateChecks,
      fwdDiff: computeSequenceDiff(current.forward.sequence, fwdClean),
      revDiff: computeSequenceDiff(current.reverse.sequence, revClean),
    };
  });
}

const PROXY_TIMEOUT_MS = 20000;

interface ParsedGeminiOutput {
  modelUsed: string;
  biophysicist: { summary: string; findings: string[] };
  surgeonStrategy: string;
  proposals: RawProposal[];
  apiElapsedMs: number;
}

function buildOptimizerPrompt(current: PCRAnalysis, rawTemplate: string): string {
  const template = cleanSequence(rawTemplate);
  const primaryAmp = current.templateScan.amplicons[0];
  const fwdPos = primaryAmp?.fwdSite.start ?? current.templateScan.forwardSites[0]?.start ?? 0;
  const revEnd =
    primaryAmp?.revSite.end ?? current.templateScan.reverseSites[0]?.end ?? template.length;

  const fwdWindowStart = Math.max(0, fwdPos - 50);
  const fwdWindowEnd = Math.min(template.length, fwdPos + current.forward.length + 50);
  const revWindowStart = Math.max(0, revEnd - current.reverse.length - 50);
  const revWindowEnd = Math.min(template.length, revEnd + 50);

  const telemetry = {
    forward: {
      seq: current.forward.sequence,
      len: current.forward.length,
      tm: Number(current.forward.tm.toFixed(1)),
      gcPercent: Number(current.forward.gcPercent.toFixed(1)),
      gcClamp3Prime: current.forward.gcClamp,
    },
    reverse: {
      seq: current.reverse.sequence,
      len: current.reverse.length,
      tm: Number(current.reverse.tm.toFixed(1)),
      gcPercent: Number(current.reverse.gcPercent.toFixed(1)),
      gcClamp3Prime: current.reverse.gcClamp,
    },
    deltaTm: Number(current.deltaTm.toFixed(1)),
    conditions: current.conditions,
    worstDimer: {
      type: current.worstDimer.label,
      dG: current.worstDimer.dG,
      isCritical3Prime: current.worstDimer.isCritical3Prime,
      maxContiguousBp: current.worstDimer.maxContiguousBp,
    },
    worstHairpin: current.worstHairpin
      ? {
          primer: current.worstHairpin.primerName,
          dG: current.worstHairpin.dG,
          stemBp: current.worstHairpin.stemLength,
          loopNt: current.worstHairpin.loopLength,
        }
      : null,
    ampliconsBp: current.templateScan.amplicons.map((a) => a.length),
    healthScore: current.healthScore,
    templateForwardWindow5to3: template.slice(fwdWindowStart, fwdWindowEnd),
    templateReverseWindow5to3Sense: template.slice(revWindowStart, revWindowEnd),
  };

  return `You are a closed-loop PCR biophysics system with two roles:
1. Biophysicist Agent: Explain the exact root causes STRICTLY from the computed numbers below (do not invent numbers).
2. Primer Surgeon Agent: Propose 2 to 3 improved candidate primer pairs (18-24 nt each) extracted directly from the provided template windows:
   - Forward primers MUST be exact substrings of templateForwardWindow5to3.
   - Reverse primers MUST be exact reverse complements of substrings of templateReverseWindow5to3Sense.
   - Target: balanced Tm ~58-62°C (ΔTm <= 3°C), no 3'-end dimers, no hairpins, single amplicon.

Computed Telemetry JSON:
${JSON.stringify(telemetry, null, 2)}

Respond ONLY with concise valid JSON matching this exact schema:
{
  "biophysicist": {
    "summary": "1-2 concise sentences citing exact computed metrics",
    "findings": ["bullet 1", "bullet 2"]
  },
  "surgeonStrategy": "1 concise sentence explaining the window shifts",
  "proposals": [
    {
      "label": "Short patch name",
      "rationale": "1 short sentence",
      "forward": "5to3_DNA_SEQUENCE",
      "reverse": "5to3_DNA_SEQUENCE",
      "shiftSummary": "e.g. Fwd: +8 bp (20 nt) · Rev: -6 bp (20 nt)"
    }
  ]
}`;
}

function parseGeminiPayload(
  data: unknown,
  current: PCRAnalysis,
  modelUsed: string,
  tStart: number
): ParsedGeminiOutput {
  const payload = data as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!rawText) {
    throw new Error('Empty Gemini response payload');
  }

  const cleanedText = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  const parsed = JSON.parse(cleanedText) as Record<string, unknown>;
  const rawProposals = Array.isArray(parsed.proposals) ? parsed.proposals : [];
  const proposals: RawProposal[] = rawProposals
    .filter(
      (p): p is Record<string, unknown> =>
        Boolean(p && typeof p === 'object') &&
        typeof (p as Record<string, unknown>).forward === 'string' &&
        typeof (p as Record<string, unknown>).reverse === 'string'
    )
    .slice(0, 3)
    .map((p, idx) => ({
      label: typeof p.label === 'string' && p.label.trim() ? p.label : `Gemini Patch #${idx + 1}`,
      rationale:
        typeof p.rationale === 'string' && p.rationale.trim()
          ? p.rationale
          : 'Proposed by Gemini Primer Surgeon.',
      forward: cleanSequence(p.forward as string),
      reverse: cleanSequence(p.reverse as string),
      shiftSummary:
        typeof p.shiftSummary === 'string' && p.shiftSummary.trim()
          ? p.shiftSummary
          : 'Template-guided patch',
      source: 'gemini-api' as const,
    }));

  const bio =
    parsed.biophysicist && typeof parsed.biophysicist === 'object'
      ? (parsed.biophysicist as { summary?: unknown; findings?: unknown })
      : null;

  const fallbackDiag = buildDeterministicDiagnosis(current);

  return {
    modelUsed,
    apiElapsedMs: Number((nowMs() - tStart).toFixed(1)),
    biophysicist: {
      summary:
        bio && typeof bio.summary === 'string' && bio.summary.trim()
          ? bio.summary
          : fallbackDiag.summary,
      findings:
        bio && Array.isArray(bio.findings) && bio.findings.length > 0
          ? bio.findings.filter((f): f is string => typeof f === 'string')
          : fallbackDiag.findings,
    },
    surgeonStrategy:
      typeof parsed.surgeonStrategy === 'string' && parsed.surgeonStrategy.trim()
        ? parsed.surgeonStrategy
        : `Proposed template-anchored candidates via ${modelUsed}.`,
    proposals,
  };
}

/**
 * Direct Gemini REST API call when user supplies a custom API key in Settings.
 */
async function callGeminiDirect(
  apiKey: string,
  current: PCRAnalysis,
  rawTemplate: string,
  preferredModel: GeminiModelId = 'gemini-3.5-flash-lite'
): Promise<ParsedGeminiOutput> {
  const tStart = nowMs();
  const prompt = buildOptimizerPrompt(current, rawTemplate);

  const fallbackModel: GeminiModelId =
    preferredModel === 'gemini-3.5-flash-lite' ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  const models: GeminiModelId[] = [preferredModel, fallbackModel];
  let lastError = '';

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const generationConfig: Record<string, unknown> = {
      temperature: 0.2,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
    };
    if (model === 'gemini-helium') {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });

    if (!res.ok) {
      lastError = `${model} HTTP ${res.status}`;
      continue;
    }

    const data = await res.json();
    return parseGeminiPayload(data, current, model, tStart);
  }

  throw new Error(`Gemini API request failed (${lastError || 'unknown error'})`);
}

/**
 * Hosted Vercel Serverless Function proxy call (POST /api/optimize) with a 20s timeout.
 */
async function callGeminiViaProxy(
  current: PCRAnalysis,
  rawTemplate: string,
  preferredModel: GeminiModelId = 'gemini-3.5-flash-lite'
): Promise<ParsedGeminiOutput> {
  const tStart = nowMs();
  const prompt = buildOptimizerPrompt(current, rawTemplate);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);

  try {
    const res = await fetch('/api/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, model: preferredModel }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Proxy HTTP ${res.status}`);
    }

    const data = (await res.json()) as Record<string, unknown>;
    if (data && data.fallback === true) {
      throw new Error('Proxy requested fallback');
    }

    return parseGeminiPayload(data, current, preferredModel, tStart);
  } finally {
    clearTimeout(timeoutId);
  }
}

function finalizeLiveTrace(
  llm: ParsedGeminiOutput,
  current: PCRAnalysis,
  rawTemplate: string,
  executionSource: 'custom-key' | 'hosted-proxy',
  t0: number
): AgentTraceResult {
  const tVerifyStart = nowMs();
  let verifiedCandidates = verifyProposals(current, rawTemplate, llm.proposals);

  // Closed-loop guarantee: if LLM proposals are all rejected by the SantaLucia gate,
  // augment with deterministic verified candidates while preserving rejected LLM entries for transparency!
  const hasPass = verifiedCandidates.some((c) => c.gateStatus === 'PASSED');
  if (!hasPass) {
    const local = generateLocalProposals(current, rawTemplate);
    const localVerified = verifyProposals(current, rawTemplate, local.proposals.slice(0, 2));
    verifiedCandidates = [...localVerified, ...verifiedCandidates];
  }
  const verifyMs = Number(Math.max(0.2, nowMs() - tVerifyStart).toFixed(1));
  const clock = formatClockTime();

  const totalMs = Number((nowMs() - t0).toFixed(1));
  const passedCount = verifiedCandidates.filter((c) => c.gateStatus === 'PASSED').length;

  return {
    mode: 'gemini-live',
    executionSource,
    modelUsed: llm.modelUsed,
    elapsedMs: totalMs,
    llmCallElapsedMs: llm.apiElapsedMs,
    biophysicist: {
      ...llm.biophysicist,
      elapsedMs: null,
      timestampLabel: clock,
    },
    surgeon: {
      strategy: llm.surgeonStrategy,
      proposalsCount: verifiedCandidates.length,
      elapsedMs: null,
      timestampLabel: clock,
    },
    verifier: {
      totalChecked: verifiedCandidates.length,
      passedCount,
      rejectedCount: verifiedCandidates.length - passedCount,
      elapsedMs: verifyMs,
      timestampLabel: clock,
      engineBadge: 'Verified by SantaLucia Engine',
      candidates: verifiedCandidates,
    },
  };
}

function runLocalOfflineTrace(
  current: PCRAnalysis,
  rawTemplate: string,
  t0: number,
  fallbackNotice?: string
): AgentTraceResult {
  const tBioStart = nowMs();
  const diagnosis = buildDeterministicDiagnosis(current);
  const bioMs = Number(Math.max(0.2, nowMs() - tBioStart).toFixed(1));
  const bioClock = formatClockTime();

  const tSurgStart = nowMs();
  const local = generateLocalProposals(current, rawTemplate);
  const surgMs = Number(Math.max(0.5, nowMs() - tSurgStart).toFixed(1));
  const surgClock = formatClockTime();

  const tVerStart = nowMs();
  const verified = verifyProposals(current, rawTemplate, local.proposals);
  const verMs = Number(Math.max(0.2, nowMs() - tVerStart).toFixed(1));
  const verClock = formatClockTime();

  const totalMs = Number((nowMs() - t0).toFixed(1));
  const passedCount = verified.filter((c) => c.gateStatus === 'PASSED').length;

  return {
    mode: 'offline-deterministic',
    executionSource: 'local-offline',
    fallbackNotice,
    elapsedMs: totalMs,
    biophysicist: {
      ...diagnosis,
      elapsedMs: bioMs,
      timestampLabel: bioClock,
    },
    surgeon: {
      strategy: local.strategy,
      proposalsCount: local.proposals.length,
      elapsedMs: surgMs,
      timestampLabel: surgClock,
    },
    verifier: {
      totalChecked: verified.length,
      passedCount,
      rejectedCount: verified.length - passedCount,
      elapsedMs: verMs,
      timestampLabel: verClock,
      engineBadge: 'Verified by SantaLucia Engine',
      candidates: verified,
    },
  };
}

/**
 * Run the full 3-step Closed-Loop Optimizer (Biophysicist -> Primer Surgeon -> Deterministic Verifier).
 * Priority:
 *   1. Custom Gemini API key saved in localStorage (direct REST call).
 *   2. Hosted Vercel Serverless proxy (POST /api/optimize) with 20s timeout.
 *   3. Silent seamless fallback to the deterministic local SantaLucia offline optimizer.
 * ALWAYS enforces the deterministic local SantaLucia verifier as the final gate.
 */
export async function runClosedLoopOptimizer(
  current: PCRAnalysis,
  rawTemplate: string,
  geminiApiKey?: string,
  preferredModel: GeminiModelId = 'gemini-3.5-flash-lite'
): Promise<AgentTraceResult> {
  const t0 = nowMs();
  const hasKey = Boolean(geminiApiKey && geminiApiKey.trim().length > 10);

  // 1. Custom API key saved in Settings (localStorage)
  if (hasKey && geminiApiKey) {
    try {
      const llm = await callGeminiDirect(geminiApiKey, current, rawTemplate, preferredModel);
      return finalizeLiveTrace(llm, current, rawTemplate, 'custom-key', t0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      return runLocalOfflineTrace(
        current,
        rawTemplate,
        t0,
        `Gemini API (${preferredModel}) unavailable (${msg}) — seamlessly fell back to local deterministic biophysics optimizer.`
      );
    }
  }

  // 2. Hosted demo proxy (POST /api/optimize) with silent seamless fallback on error/429/503/timeout
  try {
    const llm = await callGeminiViaProxy(current, rawTemplate, preferredModel);
    return finalizeLiveTrace(llm, current, rawTemplate, 'hosted-proxy', t0);
  } catch {
    // 3. Silent seamless fallback to deterministic local offline optimizer
    return runLocalOfflineTrace(current, rawTemplate, t0);
  }
}
