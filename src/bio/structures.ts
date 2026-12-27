/**
 * Secondary Structure Scanner, Template Binding Scanner & PCR Health Analyzer
 * - Self-Dimers (Fwd-Fwd, Rev-Rev) & Hetero-Dimer (Fwd-Rev) with SantaLucia NN stacking ΔG
 * - Hairpins (stem >= 3bp, loop 3-9nt) with SantaLucia & Hicks (2004) DNA loop penalties
 * - Template binding scanner (strict 3' 5nt match, <=2 mismatches on 5' side)
 * - Overall PCR Health Score (0-100) & Diagnostic Issue list
 */

import {
  cleanSequence,
  computeDuplexDG37,
  computeDuplexEnthalpyEntropy,
  computeSaltEquivalents,
  DEFAULT_CONDITIONS,
  analyzePrimer,
  reverseComplement,
  TEMP_37_K,
  type PrimerThermoMetrics,
  type ReactionConditions,
} from './thermo';

export type DimerType = 'hetero' | 'fwd-self' | 'rev-self';

export interface AlignmentColumn {
  topChar: string;
  bondChar: '|' | ' ';
  bottomChar: string;
  /** 0-based index in top primer (5'->3'), or -1 if gap/overhang */
  topIndex: number;
  /** 0-based index in bottom primer (5'->3'), or -1 if gap/overhang */
  bottomIndex: number;
  /** True if top base is within the last 5 bases of top primer's 3' end */
  topIn3PrimeZone: boolean;
  /** True if bottom base is within the last 5 bases of bottom primer's 3' end */
  bottomIn3PrimeZone: boolean;
  isMatched: boolean;
}

export interface DimerResult {
  type: DimerType;
  label: string;
  topName: string;
  bottomName: string;
  dG: number; // kcal/mol at 37°C (most negative = worst)
  maxContiguousBp: number;
  totalMatchedBp: number;
  involves3Prime: boolean;
  isCritical3Prime: boolean; // involves last 5nt of 3' end AND dG <= -5.0 kcal/mol
  topLine: string; // 5'->3' aligned string
  bondsLine: string; // '|' for WC match
  bottomLine: string; // 3'->5' aligned string
  columns: AlignmentColumn[];
}

export interface HairpinResult {
  primerName: 'Forward' | 'Reverse';
  sequence: string;
  dG: number; // kcal/mol at 37°C
  tm: number; // estimated hairpin Tm in °C
  stemLength: number;
  loopLength: number;
  stemStart: number; // 0-based index of 5' arm start
  loopStart: number;
  stem3PrimeStart: number; // 0-based index of 3' arm start
  involves3Prime: boolean;
  isCritical: boolean; // dG <= -3.0 or 3'-involved with dG <= -2.0
  topLine: string; // 5' arm + flanking
  bondsLine: string; // '|' stem bonds
  bottomLine: string; // 3' arm (3'<-5') + flanking
  loopSeq: string;
  columns: AlignmentColumn[];
}

export interface BindingSite {
  primer: 'Forward' | 'Reverse';
  strand: '+' | '-';
  /** 0-based inclusive start coordinate on template (5'->3' sense strand) */
  start: number;
  /** 0-based exclusive end coordinate on template */
  end: number;
  mismatches: number;
  mismatchPositions: number[]; // positions along primer (0 = 5' end)
  isExact: boolean;
  matchedTemplateSlice: string;
}

export interface Amplicon {
  id: string;
  length: number;
  start: number;
  end: number;
  fwdSite: BindingSite;
  revSite: BindingSite;
  isPrimary: boolean;
  /** Relative yield factor (0..1) based on mismatches & primer sites */
  specificityWeight: number;
}

export interface TemplateScanResult {
  templateLength: number;
  forwardSites: BindingSite[];
  reverseSites: BindingSite[];
  amplicons: Amplicon[];
  hasOffTarget: boolean;
}

export interface DiagnosticIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'dimer' | 'hairpin' | 'tm' | 'specificity' | 'sequence' | 'annealing';
  title: string;
  detail: string;
  metric: string;
}

export interface PCRAnalysis {
  conditions: ReactionConditions;
  forward: PrimerThermoMetrics;
  reverse: PrimerThermoMetrics;
  deltaTm: number;
  recommendedTa: number;
  heteroDimer: DimerResult;
  fwdSelfDimer: DimerResult;
  revSelfDimer: DimerResult;
  worstDimer: DimerResult;
  fwdHairpin: HairpinResult | null;
  revHairpin: HairpinResult | null;
  worstHairpin: HairpinResult | null;
  templateScan: TemplateScanResult;
  healthScore: number; // 0 - 100
  status: 'optimal' | 'warning' | 'critical';
  issues: DiagnosticIssue[];
  computeTimeMs: number;
}

export function isWatsonCrick(a: string, b: string): boolean {
  return (
    (a === 'A' && b === 'T') ||
    (a === 'T' && b === 'A') ||
    (a === 'G' && b === 'C') ||
    (a === 'C' && b === 'G')
  );
}

/**
 * SantaLucia & Hicks (2004) DNA hairpin loop initiation ΔG_37 (kcal/mol)
 * Annual Review of Biophysics and Biomolecular Structure 33:415-440.
 */
const DNA_HAIRPIN_LOOP_DG37: Record<number, number> = {
  3: 3.5,
  4: 3.5,
  5: 3.3,
  6: 4.0,
  7: 4.2,
  8: 4.3,
  9: 4.5,
};

/** Penalty (kcal/mol) for bridging a single internal mismatch between two adjacent stacked stems */
const SINGLE_MISMATCH_BRIDGE_PENALTY = 2.4;

/**
 * Score a specific alignment offset between topSeq (5'->3') and bottomSeq (5'->3', oriented 3'->5').
 * Uses SantaLucia NN stacking over contiguous Watson-Crick stems, optionally bridging a single
 * internal mismatch if thermodynamically favorable.
 */
function evaluateDimerOffset(
  topSeq: string,
  bottomSeq: string,
  offset: number,
  conditions: ReactionConditions
): {
  dG: number;
  maxContiguousBp: number;
  totalMatchedBp: number;
  involves3Prime: boolean;
  activeMatchMask: boolean[]; // indexed by position along alignment span
  spanStart: number;
  spanLen: number;
} {
  // Bottom sequence reversed (3'->5'): index k in bottomRev corresponds to original index (bottomLen - 1 - k)
  const topLen = topSeq.length;
  const botLen = bottomSeq.length;
  const botRev = bottomSeq.split('').reverse().join('');

  // Alignment coordinate system: top sits at [0, topLen), botRev sits at [offset, offset + botLen)
  const overlapStart = Math.max(0, offset);
  const overlapEnd = Math.min(topLen, offset + botLen);

  if (overlapEnd - overlapStart < 2) {
    return {
      dG: 0,
      maxContiguousBp: 0,
      totalMatchedBp: 0,
      involves3Prime: false,
      activeMatchMask: [],
      spanStart: Math.min(0, offset),
      spanLen: Math.max(topLen, offset + botLen) - Math.min(0, offset),
    };
  }

  // Identify contiguous Watson-Crick runs within the overlap
  interface Run {
    start: number; // coordinate in topSeq
    end: number; // exclusive coordinate in topSeq
    seq: string;
    dG: number;
    involves3Prime: boolean;
  }

  const runs: Run[] = [];
  let totalMatchedBp = 0;
  let maxContiguousBp = 0;

  let i = overlapStart;
  while (i < overlapEnd) {
    const tChar = topSeq[i];
    const bChar = botRev[i - offset];
    if (isWatsonCrick(tChar, bChar)) {
      const start = i;
      let runSeq = '';
      let run3Prime = false;
      while (i < overlapEnd && isWatsonCrick(topSeq[i], botRev[i - offset])) {
        runSeq += topSeq[i];
        const origBotIdx = botLen - 1 - (i - offset);
        if (i >= topLen - 5 || origBotIdx >= botLen - 5) {
          run3Prime = true;
        }
        i++;
      }
      const len = i - start;
      totalMatchedBp += len;
      if (len > maxContiguousBp) maxContiguousBp = len;
      if (len >= 2) {
        const runDG = computeDuplexDG37(runSeq, conditions, true, false);
        runs.push({
          start,
          end: i,
          seq: runSeq,
          dG: runDG,
          involves3Prime: run3Prime,
        });
      }
    } else {
      i++;
    }
  }

  if (runs.length === 0) {
    const spanStart = Math.min(0, offset);
    const spanEnd = Math.max(topLen, offset + botLen);
    return {
      dG: 0,
      maxContiguousBp,
      totalMatchedBp,
      involves3Prime: false,
      activeMatchMask: new Array(spanEnd - spanStart).fill(false),
      spanStart,
      spanLen: spanEnd - spanStart,
    };
  }

  // Evaluate single runs and merged chains of runs separated by 1 mismatch
  let bestDG = 0;
  let bestInvolves3Prime = false;
  let bestRunRange: [number, number] = [0, 0];

  for (let rIdx = 0; rIdx < runs.length; rIdx++) {
    let accDG = runs[rIdx].dG;
    let acc3Prime = runs[rIdx].involves3Prime;

    if (accDG < bestDG) {
      bestDG = accDG;
      bestInvolves3Prime = acc3Prime;
      bestRunRange = [runs[rIdx].start, runs[rIdx].end];
    }

    // Try extending across 1-base internal mismatches
    for (let next = rIdx + 1; next < runs.length; next++) {
      const gap = runs[next].start - runs[next - 1].end;
      if (gap !== 1) break;
      // Add next stem stacking minus duplicate initiation plus mismatch penalty
      const stemOnlyDG = computeDuplexDG37(runs[next].seq, conditions, false, false);
      accDG += stemOnlyDG + SINGLE_MISMATCH_BRIDGE_PENALTY;
      acc3Prime = acc3Prime || runs[next].involves3Prime;
      if (accDG < bestDG) {
        bestDG = accDG;
        bestInvolves3Prime = acc3Prime;
        bestRunRange = [runs[rIdx].start, runs[next].end];
      }
    }
  }

  const spanStart = Math.min(0, offset);
  const spanEnd = Math.max(topLen, offset + botLen);
  const spanLen = spanEnd - spanStart;
  const activeMatchMask = new Array<boolean>(spanLen).fill(false);

  // Mark all WC matches in overlap, prioritizing bestRunRange for 3'-involvement check
  for (let pos = overlapStart; pos < overlapEnd; pos++) {
    if (isWatsonCrick(topSeq[pos], botRev[pos - offset])) {
      activeMatchMask[pos - spanStart] = true;
    }
  }

  // Verify if any matched base inside the thermodynamic duplex touches the last 5 bases of either 3' end
  let involves3Prime = bestInvolves3Prime;
  if (!involves3Prime) {
    for (let pos = bestRunRange[0]; pos < bestRunRange[1]; pos++) {
      if (isWatsonCrick(topSeq[pos], botRev[pos - offset])) {
        const origBotIdx = botLen - 1 - (pos - offset);
        if (pos >= topLen - 5 || origBotIdx >= botLen - 5) {
          involves3Prime = true;
          break;
        }
      }
    }
  }

  return {
    dG: bestDG,
    maxContiguousBp,
    totalMatchedBp,
    involves3Prime,
    activeMatchMask,
    spanStart,
    spanLen,
  };
}

/**
 * Scan all sliding alignments between two primers (self-dimer or hetero-dimer)
 * and return the worst-case (most negative ΔG) dimer structure with visual alignment.
 */
export function scanDimer(
  rawTop: string,
  rawBottom: string,
  type: DimerType,
  conditions: ReactionConditions = DEFAULT_CONDITIONS
): DimerResult {
  const topSeq = cleanSequence(rawTop);
  const bottomSeq = cleanSequence(rawBottom);
  const labelMap: Record<DimerType, { label: string; top: string; bot: string }> = {
    hetero: { label: 'Hetero-Dimer (Fwd × Rev)', top: 'Fwd', bot: 'Rev' },
    'fwd-self': { label: 'Self-Dimer (Fwd × Fwd)', top: 'Fwd', bot: 'Fwd' },
    'rev-self': { label: 'Self-Dimer (Rev × Rev)', top: 'Rev', bot: 'Rev' },
  };
  const meta = labelMap[type];

  if (topSeq.length < 3 || bottomSeq.length < 3) {
    return {
      type,
      label: meta.label,
      topName: meta.top,
      bottomName: meta.bot,
      dG: 0,
      maxContiguousBp: 0,
      totalMatchedBp: 0,
      involves3Prime: false,
      isCritical3Prime: false,
      topLine: topSeq,
      bondsLine: '',
      bottomLine: bottomSeq.split('').reverse().join(''),
      columns: [],
    };
  }

  let bestOffset = 0;
  let bestScore = Infinity;
  let bestEval = evaluateDimerOffset(topSeq, bottomSeq, 0, conditions);

  const minOffset = -(bottomSeq.length - 2);
  const maxOffset = topSeq.length - 2;

  for (let offset = minOffset; offset <= maxOffset; offset++) {
    const res = evaluateDimerOffset(topSeq, bottomSeq, offset, conditions);
    // Prioritize critical 3' dimers slightly on tie-breakers; primary criterion is lowest ΔG
    const tieAdjusted = res.dG - (res.involves3Prime && res.dG <= -4.5 ? 0.15 : 0);
    if (tieAdjusted < bestScore) {
      bestScore = tieAdjusted;
      bestOffset = offset;
      bestEval = res;
    }
  }

  const botRev = bottomSeq.split('').reverse().join('');
  const spanStart = Math.min(0, bestOffset);
  const spanEnd = Math.max(topSeq.length, bestOffset + bottomSeq.length);

  let topLine = '';
  let bondsLine = '';
  let bottomLine = '';
  const columns: AlignmentColumn[] = [];

  for (let pos = spanStart; pos < spanEnd; pos++) {
    const hasTop = pos >= 0 && pos < topSeq.length;
    const botRevIdx = pos - bestOffset;
    const hasBot = botRevIdx >= 0 && botRevIdx < botRev.length;

    const topChar = hasTop ? topSeq[pos] : ' ';
    const bottomChar = hasBot ? botRev[botRevIdx] : ' ';
    const isMatched = hasTop && hasBot && isWatsonCrick(topChar, bottomChar);
    const bondChar: '|' | ' ' = isMatched ? '|' : ' ';

    const topIndex = hasTop ? pos : -1;
    const bottomIndex = hasBot ? bottomSeq.length - 1 - botRevIdx : -1;

    topLine += topChar;
    bondsLine += bondChar;
    bottomLine += bottomChar;

    columns.push({
      topChar,
      bondChar,
      bottomChar,
      topIndex,
      bottomIndex,
      topIn3PrimeZone: hasTop && topIndex >= topSeq.length - 5,
      bottomIn3PrimeZone: hasBot && bottomIndex >= bottomSeq.length - 5,
      isMatched,
    });
  }

  const dG = Number(bestEval.dG.toFixed(2));
  const isCritical3Prime = bestEval.involves3Prime && dG <= -5.0;

  return {
    type,
    label: meta.label,
    topName: meta.top,
    bottomName: meta.bot,
    dG,
    maxContiguousBp: bestEval.maxContiguousBp,
    totalMatchedBp: bestEval.totalMatchedBp,
    involves3Prime: bestEval.involves3Prime,
    isCritical3Prime,
    topLine,
    bondsLine,
    bottomLine,
    columns,
  };
}

/**
 * Scan a single primer for intramolecular Hairpin structures
 * Constraints: contiguous stem >= 3 bp, loop length 3 to 9 nt.
 */
export function scanHairpin(
  rawSeq: string,
  primerName: 'Forward' | 'Reverse',
  conditions: ReactionConditions = DEFAULT_CONDITIONS
): HairpinResult | null {
  const seq = cleanSequence(rawSeq);
  const n = seq.length;
  if (n < 9) return null; // min 3bp stem + 3nt loop + 3bp stem = 9nt

  const { naEqM } = computeSaltEquivalents(conditions);

  let best: HairpinResult | null = null;

  for (let loopLen = 3; loopLen <= 9; loopLen++) {
    const loopDG = DNA_HAIRPIN_LOOP_DG37[loopLen] ?? 4.5;

    for (let loopStart = 3; loopStart <= n - loopLen - 3; loopStart++) {
      // Extend contiguous Watson-Crick stem outward from loop boundaries
      let stemLen = 0;
      while (
        loopStart - 1 - stemLen >= 0 &&
        loopStart + loopLen + stemLen < n &&
        isWatsonCrick(seq[loopStart - 1 - stemLen], seq[loopStart + loopLen + stemLen])
      ) {
        stemLen++;
      }

      if (stemLen < 3) continue;

      const stemStart = loopStart - stemLen;
      const stem3PrimeStart = loopStart + loopLen;
      const stem5Seq = seq.slice(stemStart, loopStart); // 5'->3' arm

      // Unimolecular hairpin fold: loop initiation ΔG replaces bimolecular helix initiation;
      // apply SantaLucia & Hicks (2004) terminal A-T penalty (+0.5 kcal/mol) on outer stem pair if A/T.
      const { dH, dS } = computeDuplexEnthalpyEntropy(stem5Seq, false, false);
      const dSSalt = dS + 0.368 * (stemLen - 1) * Math.log(naEqM);
      const terminalATPenalty =
        stem5Seq[0] === 'A' || stem5Seq[0] === 'T' ? 0.5 : 0;
      const stemDG37 = dH - (TEMP_37_K * dSSalt) / 1000;
      const totalDG = Number((stemDG37 + loopDG + terminalATPenalty).toFixed(2));

      // Unimolecular hairpin Tm: ΔG(Tm) = 0 -> Tm = ΔH / (ΔS_stem + ΔS_loop)
      const loopDS = -((loopDG + terminalATPenalty) * 1000) / TEMP_37_K;
      const totalDS = dSSalt + loopDS;
      const hairpinTm = totalDS < 0 ? (dH * 1000) / totalDS - 273.15 : 0;

      if (!best || totalDG < best.dG) {
        // Build visual folded alignment:
        // Top (5'->3'): 5' overhang + 5' stem arm -> loop
        // Bottom (3'<-5'): 3' overhang (reversed) + 3' stem arm (reversed) <- loop
        const fiveFlank = seq.slice(0, stemStart);
        const threeFlankRev = seq
          .slice(stem3PrimeStart + stemLen)
          .split('')
          .reverse()
          .join('');
        const arm3Rev = seq
          .slice(stem3PrimeStart, stem3PrimeStart + stemLen)
          .split('')
          .reverse()
          .join('');
        const loopSeq = seq.slice(loopStart, loopStart + loopLen);

        const maxFlank = Math.max(fiveFlank.length, threeFlankRev.length);
        const topPad = ' '.repeat(maxFlank - fiveFlank.length);
        const botPad = ' '.repeat(maxFlank - threeFlankRev.length);

        const topLine = topPad + fiveFlank + stem5Seq;
        const bottomLine = botPad + threeFlankRev + arm3Rev;
        const bondsLine = ' '.repeat(maxFlank) + '|'.repeat(stemLen);

        const columns: AlignmentColumn[] = [];
        for (let col = 0; col < maxFlank + stemLen; col++) {
          const topChar = topLine[col];
          const bottomChar = bottomLine[col];
          const isStem = col >= maxFlank;
          const bondChar: '|' | ' ' = isStem ? '|' : ' ';

          const topIndex =
            topChar !== ' ' ? col - (maxFlank - fiveFlank.length) : -1;
          // In bottomLine, rightmost base of stem is stem3PrimeStart (index in seq), moving left increases index in seq!
          let bottomIndex = -1;
          if (bottomChar !== ' ') {
            const distFromLoopEnd = maxFlank + stemLen - 1 - col;
            bottomIndex = stem3PrimeStart + distFromLoopEnd;
          }

          columns.push({
            topChar,
            bondChar,
            bottomChar,
            topIndex,
            bottomIndex,
            topIn3PrimeZone: topIndex >= n - 5,
            bottomIn3PrimeZone: bottomIndex >= n - 5,
            isMatched: isStem,
          });
        }

        const involves3Prime = stem3PrimeStart + stemLen - 1 >= n - 5;
        const isCritical = totalDG <= -3.0 || (involves3Prime && totalDG <= -2.0);

        best = {
          primerName,
          sequence: seq,
          dG: totalDG,
          tm: Number.isFinite(hairpinTm) ? Number(hairpinTm.toFixed(1)) : 0,
          stemLength: stemLen,
          loopLength: loopLen,
          stemStart,
          loopStart,
          stem3PrimeStart,
          involves3Prime,
          isCritical,
          topLine,
          bondsLine,
          bottomLine,
          loopSeq,
          columns,
        };
      }
    }
  }

  return best;
}

/**
 * Scan template DNA for Forward (+) and Reverse (-) primer binding sites.
 * Rule: Strict 3' last-5nt exact match; <= 2 mismatches allowed on the 5' side.
 */
export function scanTemplate(
  rawForward: string,
  rawReverse: string,
  rawTemplate: string
): TemplateScanResult {
  const fwd = cleanSequence(rawForward);
  const rev = cleanSequence(rawReverse);
  const template = cleanSequence(rawTemplate);

  const forwardSites: BindingSite[] = [];
  const reverseSites: BindingSite[] = [];

  if (template.length < 30 || fwd.length < 8 || rev.length < 8) {
    return {
      templateLength: template.length,
      forwardSites,
      reverseSites,
      amplicons: [],
      hasOffTarget: false,
    };
  }

  // Forward binds directly to sense (+) template strand: 3' end is last 5 chars of fwd
  const fwdLen = fwd.length;
  const fwd3Tail = fwd.slice(-5);
  for (let i = 0; i <= template.length - fwdLen; i++) {
    // Fast 3' 5nt strict pre-check
    if (template.slice(i + fwdLen - 5, i + fwdLen) !== fwd3Tail) continue;

    const mismatchPositions: number[] = [];
    for (let j = 0; j < fwdLen - 5; j++) {
      if (template[i + j] !== fwd[j]) {
        mismatchPositions.push(j);
        if (mismatchPositions.length > 2) break;
      }
    }
    if (mismatchPositions.length <= 2) {
      forwardSites.push({
        primer: 'Forward',
        strand: '+',
        start: i,
        end: i + fwdLen,
        mismatches: mismatchPositions.length,
        mismatchPositions,
        isExact: mismatchPositions.length === 0,
        matchedTemplateSlice: template.slice(i, i + fwdLen),
      });
    }
  }

  // Reverse primer binds antisense (-) strand, so revComp(rev) aligns to sense (+) template.
  // The 3' end of rev corresponds to the 5' start (first 5 bases) of revComp(rev)!
  const revRC = reverseComplement(rev);
  const revLen = revRC.length;
  const rev3TailOnSense = revRC.slice(0, 5);

  for (let i = 0; i <= template.length - revLen; i++) {
    // Fast 3' 5nt strict pre-check (first 5 bases of revRC on template)
    if (template.slice(i, i + 5) !== rev3TailOnSense) continue;

    const mismatchPositions: number[] = [];
    for (let j = 5; j < revLen; j++) {
      if (template[i + j] !== revRC[j]) {
        // Convert coordinate on revRC back to 5'->3' position on rev primer
        const revPos = revLen - 1 - j;
        mismatchPositions.push(revPos);
        if (mismatchPositions.length > 2) break;
      }
    }
    if (mismatchPositions.length <= 2) {
      reverseSites.push({
        primer: 'Reverse',
        strand: '-',
        start: i,
        end: i + revLen,
        mismatches: mismatchPositions.length,
        mismatchPositions: mismatchPositions.sort((a, b) => a - b),
        isExact: mismatchPositions.length === 0,
        matchedTemplateSlice: template.slice(i, i + revLen),
      });
    }
  }

  // Pair Forward (+) and Reverse (-) binding sites into amplicons
  const rawAmplicons: Amplicon[] = [];
  for (const fSite of forwardSites) {
    for (const rSite of reverseSites) {
      if (rSite.end > fSite.start + Math.max(fwdLen, revLen)) {
        const length = rSite.end - fSite.start;
        if (length >= 50 && length <= 5000) {
          const totalMm = fSite.mismatches + rSite.mismatches;
          const specificityWeight = totalMm === 0 ? 1.0 : totalMm === 1 ? 0.78 : 0.55;
          rawAmplicons.push({
            id: `amp-${fSite.start}-${rSite.end}`,
            length,
            start: fSite.start,
            end: rSite.end,
            fwdSite: fSite,
            revSite: rSite,
            isPrimary: false,
            specificityWeight,
          });
        }
      }
    }
  }

  // Sort amplicons: highest specificity (fewest mismatches) first, then longest canonical amplicon
  rawAmplicons.sort((a, b) => {
    const mmA = a.fwdSite.mismatches + a.revSite.mismatches;
    const mmB = b.fwdSite.mismatches + b.revSite.mismatches;
    if (mmA !== mmB) return mmA - mmB;
    return b.length - a.length;
  });

  if (rawAmplicons.length > 0) {
    rawAmplicons[0].isPrimary = true;
  }

  const hasOffTarget =
    rawAmplicons.length > 1 || forwardSites.length > 1 || reverseSites.length > 1;

  return {
    templateLength: template.length,
    forwardSites,
    reverseSites,
    amplicons: rawAmplicons,
    hasOffTarget,
  };
}

/**
 * Full deterministic PCR analysis combining thermodynamics, dimers, hairpins,
 * template scanning, diagnostics, and 0-100 health score.
 */
export function analyzePCR(
  rawForward: string,
  rawReverse: string,
  rawTemplate: string,
  conditions: ReactionConditions = DEFAULT_CONDITIONS
): PCRAnalysis {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const forward = analyzePrimer(rawForward, conditions);
  const reverse = analyzePrimer(rawReverse, conditions);

  const deltaTm = Math.abs(forward.tm - reverse.tm);
  const minTm = Math.min(forward.tm, reverse.tm);
  const recommendedTa = Number(Math.max(45, Math.min(72, minTm - 3)).toFixed(1));

  const heteroDimer = scanDimer(forward.sequence, reverse.sequence, 'hetero', conditions);
  const fwdSelfDimer = scanDimer(forward.sequence, forward.sequence, 'fwd-self', conditions);
  const revSelfDimer = scanDimer(reverse.sequence, reverse.sequence, 'rev-self', conditions);

  const allDimers = [heteroDimer, fwdSelfDimer, revSelfDimer];
  // Worst dimer: prioritize critical 3' dimers, then lowest ΔG
  const worstDimer = allDimers.reduce((worst, cur) => {
    if (cur.isCritical3Prime && !worst.isCritical3Prime) return cur;
    if (!cur.isCritical3Prime && worst.isCritical3Prime) return worst;
    return cur.dG < worst.dG ? cur : worst;
  });

  const fwdHairpin = scanHairpin(forward.sequence, 'Forward', conditions);
  const revHairpin = scanHairpin(reverse.sequence, 'Reverse', conditions);
  let worstHairpin: HairpinResult | null = null;
  if (fwdHairpin && revHairpin) {
    worstHairpin = fwdHairpin.dG <= revHairpin.dG ? fwdHairpin : revHairpin;
  } else {
    worstHairpin = fwdHairpin || revHairpin;
  }

  const templateScan = scanTemplate(forward.sequence, reverse.sequence, rawTemplate);

  // Scoring & diagnostics
  let score = 100;
  const issues: DiagnosticIssue[] = [];

  if (forward.length < 15 || reverse.length < 15) {
    score -= 25;
    issues.push({
      id: 'short-primer',
      severity: 'critical',
      category: 'sequence',
      title: 'Primer Length Too Short',
      detail: `Primers should be 18–26 nt for reliable specificity (Fwd: ${forward.length} nt, Rev: ${reverse.length} nt).`,
      metric: `${Math.min(forward.length, reverse.length)} nt`,
    });
  }

  // 1. Dimer penalties
  if (worstDimer.isCritical3Prime) {
    const extra = Math.min(18, Math.round(Math.abs(worstDimer.dG + 5.0) * 3));
    score -= 38 + extra;
    issues.push({
      id: 'critical-3prime-dimer',
      severity: 'critical',
      category: 'dimer',
      title: `Critical 3'-End ${worstDimer.label}`,
      detail: `Strong 3'-end complementarity (ΔG = ${worstDimer.dG.toFixed(1)} kcal/mol, ${worstDimer.maxContiguousBp} contiguous bp) allows Taq polymerase extension into primer-dimers (~45 bp artifact), depleting reagents.`,
      metric: `${worstDimer.dG.toFixed(1)} kcal/mol`,
    });
  } else if (worstDimer.dG <= -6.5) {
    score -= 14;
    issues.push({
      id: 'moderate-dimer',
      severity: 'warning',
      category: 'dimer',
      title: `Internal ${worstDimer.label}`,
      detail: `Internal dimerization (ΔG = ${worstDimer.dG.toFixed(1)} kcal/mol) may reduce effective primer concentration at lower annealing temperatures.`,
      metric: `${worstDimer.dG.toFixed(1)} kcal/mol`,
    });
  }

  // 2. Hairpin penalties
  if (worstHairpin && worstHairpin.dG <= -3.0) {
    const isSevere = worstHairpin.dG <= -4.5 || worstHairpin.involves3Prime;
    score -= isSevere ? 24 : 12;
    issues.push({
      id: 'strong-hairpin',
      severity: isSevere ? 'critical' : 'warning',
      category: 'hairpin',
      title: `${worstHairpin.primerName} Primer Hairpin (${worstHairpin.stemLength}bp stem)`,
      detail: `Intramolecular fold with ΔG = ${worstHairpin.dG.toFixed(1)} kcal/mol (est. Tm ${worstHairpin.tm.toFixed(1)}°C, ${worstHairpin.loopLength}nt loop)${worstHairpin.involves3Prime ? ' locks the 3\'-end' : ''} and competes with template annealing.`,
      metric: `${worstHairpin.dG.toFixed(1)} kcal/mol`,
    });
  }

  // 3. ΔTm mismatch
  if (deltaTm > 3.0) {
    const tmPenalty = Math.min(30, Math.round((deltaTm - 1.5) * 3.5));
    score -= tmPenalty;
    issues.push({
      id: 'delta-tm-high',
      severity: deltaTm >= 5.0 ? 'critical' : 'warning',
      category: 'tm',
      title: `Large ΔTm Mismatch (${deltaTm.toFixed(1)}°C)`,
      detail: `Forward Tm (${forward.tm.toFixed(1)}°C) and Reverse Tm (${reverse.tm.toFixed(1)}°C) differ by ${deltaTm.toFixed(1)}°C (target ≤ 3.0°C), causing asymmetric annealing efficiency.`,
      metric: `Δ${deltaTm.toFixed(1)}°C`,
    });
  }

  // 4. Annealing temperature Ta check
  if (conditions.annealingTemp > minTm + 2.0) {
    const over = conditions.annealingTemp - (minTm + 2.0);
    score -= Math.min(25, Math.round(8 + over * 3));
    issues.push({
      id: 'ta-too-high',
      severity: over > 3.5 ? 'critical' : 'warning',
      category: 'annealing',
      title: `Annealing Temp Exceeds Primer Tm`,
      detail: `Ta (${conditions.annealingTemp.toFixed(1)}°C) is ${(conditions.annealingTemp - minTm).toFixed(1)}°C above the lower primer Tm (${minTm.toFixed(1)}°C), sharply suppressing amplicon yield.`,
      metric: `Ta ${conditions.annealingTemp.toFixed(1)}°C`,
    });
  } else if (conditions.annealingTemp < minTm - 8.0) {
    score -= 8;
    issues.push({
      id: 'ta-too-low',
      severity: 'warning',
      category: 'annealing',
      title: 'Low Annealing Temperature Risk',
      detail: `Ta (${conditions.annealingTemp.toFixed(1)}°C) is ${(minTm - conditions.annealingTemp).toFixed(1)}°C below lower Tm (${minTm.toFixed(1)}°C), increasing non-specific mispriming and dimerization.`,
      metric: `Ta ${conditions.annealingTemp.toFixed(1)}°C`,
    });
  }

  // 5. Template specificity / off-target
  if (templateScan.templateLength >= 50) {
    if (templateScan.amplicons.length === 0) {
      score -= 35;
      issues.push({
        id: 'no-amplicon',
        severity: 'critical',
        category: 'specificity',
        title: 'No Expected Amplicon Found',
        detail: `Template scan found ${templateScan.forwardSites.length} Forward and ${templateScan.reverseSites.length} Reverse valid binding site(s) but no convergent amplicon.`,
        metric: '0 bands',
      });
    } else if (templateScan.amplicons.length > 1) {
      score -= 28;
      const sizes = templateScan.amplicons.map((a) => `${a.length} bp`).join(', ');
      issues.push({
        id: 'off-target-amplicons',
        severity: 'warning',
        category: 'specificity',
        title: `Off-Target Mispriming (${templateScan.amplicons.length} Bands)`,
        detail: `Multiple amplicons detected on template (${sizes}). Forward sites: ${templateScan.forwardSites.length}, Reverse sites: ${templateScan.reverseSites.length}.`,
        metric: `${templateScan.amplicons.length} bands`,
      });
    }
  }

  // 6. GC%, GC clamp, Poly-X runs
  for (const [name, p] of [
    ['Forward', forward],
    ['Reverse', reverse],
  ] as const) {
    if (p.length >= 10 && (p.gcPercent < 38 || p.gcPercent > 65)) {
      score -= 5;
      issues.push({
        id: `gc-${name.toLowerCase()}`,
        severity: 'warning',
        category: 'sequence',
        title: `${name} GC% Out of Ideal Range`,
        detail: `${name} primer has ${p.gcPercent.toFixed(1)}% GC (optimal 40–60%).`,
        metric: `${p.gcPercent.toFixed(0)}% GC`,
      });
    }
    if (p.length >= 10 && p.gcClamp >= 4) {
      score -= 5;
      issues.push({
        id: `gc-clamp-high-${name.toLowerCase()}`,
        severity: 'warning',
        category: 'sequence',
        title: `Excessive 3' GC Clamp (${name})`,
        detail: `${p.gcClamp}/5 G/C bases in the 3' terminal 5 nt increases non-specific mispriming risk.`,
        metric: `${p.gcClamp}/5 GC`,
      });
    }
    if (p.polyXRuns.length > 0) {
      score -= 4;
      const runDesc = p.polyXRuns.map((r) => `${r.base.repeat(r.length)}`).join(', ');
      issues.push({
        id: `polyx-${name.toLowerCase()}`,
        severity: 'info',
        category: 'sequence',
        title: `Homopolymer Run in ${name}`,
        detail: `Detected poly-X run (${runDesc}), which can cause polymerase slippage.`,
        metric: runDesc,
      });
    }
  }

  const healthScore = Math.max(0, Math.min(100, Math.round(score)));
  const hasCritical = issues.some((iss) => iss.severity === 'critical');
  const status: 'optimal' | 'warning' | 'critical' =
    healthScore >= 80 && !hasCritical
      ? 'optimal'
      : healthScore >= 55 && !hasCritical
        ? 'warning'
        : 'critical';

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    conditions,
    forward,
    reverse,
    deltaTm,
    recommendedTa,
    heteroDimer,
    fwdSelfDimer,
    revSelfDimer,
    worstDimer,
    fwdHairpin,
    revHairpin,
    worstHairpin,
    templateScan,
    healthScore,
    status,
    issues,
    computeTimeMs: Number((t1 - t0).toFixed(2)),
  };
}
