import { describe, it, expect } from 'vitest';
import {
  analyzePrimer,
  calculateTm,
  DEFAULT_CONDITIONS,
  evaluateDuplexFraction,
  NN_PARAMS,
  reverseComplement,
} from './thermo';
import { analyzePCR, scanDimer, scanHairpin } from './structures';
import { PCR_PRESETS } from './presets';
import { computeSequenceDiff, runClosedLoopOptimizer, verifyProposals } from './optimizer';

describe('SantaLucia (1998) Thermodynamics Engine', () => {
  it('contains all 16 dinucleotide nearest-neighbor parameters', () => {
    expect(Object.keys(NN_PARAMS)).toHaveLength(16);
  });

  it('computes reverse complement accurately', () => {
    expect(reverseComplement('ATGCGTAC')).toBe('GTACGCAT');
    expect(reverseComplement('GCTACGCA')).toBe('TGCGTAGC');
  });

  it('detects self-complementary symmetry correction', () => {
    const pal = calculateTm('GCGCGCGCGC', DEFAULT_CONDITIONS);
    const nonPal = calculateTm('GCGCGCGCGA', DEFAULT_CONDITIONS);
    expect(pal.isSelfComplementary).toBe(true);
    expect(nonPal.isSelfComplementary).toBe(false);
  });

  it('responds monotonically to [Na+], [Mg2+], and [dNTP] chelation', () => {
    const seq = 'TGACGTCAATCCTAGCGATG';
    const lowNa = calculateTm(seq, { ...DEFAULT_CONDITIONS, naConc: 10 }).tm;
    const highNa = calculateTm(seq, { ...DEFAULT_CONDITIONS, naConc: 200 }).tm;
    expect(highNa).toBeGreaterThan(lowNa);

    const lowMg = calculateTm(seq, { ...DEFAULT_CONDITIONS, mgConc: 0.5 }).tm;
    const highMg = calculateTm(seq, { ...DEFAULT_CONDITIONS, mgConc: 5.0 }).tm;
    expect(highMg).toBeGreaterThan(lowMg);

    // Higher dNTP chelates free Mg2+, lowering Tm
    const lowDntp = calculateTm(seq, { ...DEFAULT_CONDITIONS, mgConc: 1.5, dntpConc: 0.1 }).tm;
    const highDntp = calculateTm(seq, { ...DEFAULT_CONDITIONS, mgConc: 1.5, dntpConc: 1.0 }).tm;
    expect(lowDntp).toBeGreaterThan(highDntp);
  });

  it('generates an exact two-state Boltzmann melt curve passing through 0.5 at Tm', () => {
    const primer = analyzePrimer('TGACGTCAATCCTAGCGATG', DEFAULT_CONDITIONS);
    expect(primer.meltCurve.length).toBe(51); // 40..90°C step 1
    expect(primer.meltCurve[0].fractionDs).toBeGreaterThan(0.95);
    expect(primer.meltCurve[primer.meltCurve.length - 1].fractionDs).toBeLessThan(0.05);
    expect(evaluateDuplexFraction(primer.tm, primer.dH, primer.tm)).toBeCloseTo(0.5, 5);
  });

  it('computes GC%, 3-prime GC clamp, and poly-X runs accurately', () => {
    const p = analyzePrimer('AAAACCCCGTGTACG', DEFAULT_CONDITIONS);
    expect(p.polyXRuns).toHaveLength(2);
    expect(p.polyXRuns[0]).toEqual({ base: 'A', length: 4, startIndex: 0 });
    expect(p.polyXRuns[1]).toEqual({ base: 'C', length: 4, startIndex: 4 });
    // Last 5 bases: GTACG -> G, C, G = 3
    expect(p.gcClamp).toBe(3);
  });
});

describe('Secondary Structures & 4 Synthetic Presets', () => {
  it('Preset 1 (Optimal Synthetic Pair) has balanced ~60°C Tm, clean 450bp band, no dimers', () => {
    const preset = PCR_PRESETS.find((p) => p.id === 'optimal-16s')!;
    const res = analyzePCR(preset.forward, preset.reverse, preset.template, preset.defaultConditions);
    console.log('[Preset 1]', {
      fwdTm: res.forward.tm.toFixed(1),
      revTm: res.reverse.tm.toFixed(1),
      deltaTm: res.deltaTm.toFixed(1),
      worstDimer: res.worstDimer.dG,
      worstHairpin: res.worstHairpin?.dG,
      amplicons: res.templateScan.amplicons.map((a) => a.length),
      score: res.healthScore,
      ms: res.computeTimeMs,
    });
    expect(res.forward.tm).toBeGreaterThan(57);
    expect(res.forward.tm).toBeLessThan(63);
    expect(res.deltaTm).toBeLessThan(2.0);
    expect(res.templateScan.amplicons).toHaveLength(1);
    expect(res.templateScan.amplicons[0].length).toBe(450);
    expect(res.worstDimer.isCritical3Prime).toBe(false);
    expect(res.healthScore).toBeGreaterThanOrEqual(90);
    expect(res.computeTimeMs).toBeLessThan(20);
  });

  it('Preset 2 (PCR Killer: 3-prime Hetero-Dimer) flags critical 3-prime dimer <= -5.0 kcal/mol', () => {
    const preset = PCR_PRESETS.find((p) => p.id === 'hetero-dimer')!;
    const res = analyzePCR(preset.forward, preset.reverse, preset.template, preset.defaultConditions);
    console.log('[Preset 2]', {
      heteroDG: res.heteroDimer.dG,
      isCrit3: res.heteroDimer.isCritical3Prime,
      maxBp: res.heteroDimer.maxContiguousBp,
      amplicons: res.templateScan.amplicons.map((a) => a.length),
      score: res.healthScore,
    });
    expect(res.heteroDimer.isCritical3Prime).toBe(true);
    expect(res.heteroDimer.dG).toBeLessThanOrEqual(-8.0);
    expect(res.heteroDimer.bondsLine).toContain('||||||||');
    expect(res.status).toBe('critical');
  });

  it('Preset 3 (Hairpin + 9°C Tm Mismatch) detects strong Forward hairpin and ~9°C ΔTm', () => {
    const preset = PCR_PRESETS.find((p) => p.id === 'hairpin-tm')!;
    const res = analyzePCR(preset.forward, preset.reverse, preset.template, preset.defaultConditions);
    console.log('[Preset 3]', {
      fwdTm: res.forward.tm.toFixed(1),
      revTm: res.reverse.tm.toFixed(1),
      deltaTm: res.deltaTm.toFixed(1),
      fwdHairpinDG: res.fwdHairpin?.dG,
      stemLen: res.fwdHairpin?.stemLength,
      loopLen: res.fwdHairpin?.loopLength,
      amplicons: res.templateScan.amplicons.map((a) => a.length),
      score: res.healthScore,
    });
    expect(res.fwdHairpin).not.toBeNull();
    expect(res.fwdHairpin!.dG).toBeLessThanOrEqual(-5.0);
    expect(res.deltaTm).toBeGreaterThanOrEqual(7.5);
    expect(res.deltaTm).toBeLessThanOrEqual(11.5);
    expect(res.status).toBe('critical');
  });

  it('Preset 4 (Off-Target Mispriming) detects 2 Reverse binding sites and 2 gel bands', () => {
    const preset = PCR_PRESETS.find((p) => p.id === 'off-target')!;
    const res = analyzePCR(preset.forward, preset.reverse, preset.template, preset.defaultConditions);
    console.log('[Preset 4]', {
      fwdSites: res.templateScan.forwardSites.length,
      revSites: res.templateScan.reverseSites.length,
      amplicons: res.templateScan.amplicons.map((a) => a.length),
      score: res.healthScore,
    });
    expect(res.templateScan.forwardSites).toHaveLength(1);
    expect(res.templateScan.reverseSites).toHaveLength(2);
    expect(res.templateScan.amplicons).toHaveLength(2);
    expect(res.templateScan.hasOffTarget).toBe(true);
  });

  it('Direct dimer & hairpin scanners handle edge cases cleanly', () => {
    const d = scanDimer('ATGC', 'GCAT', 'hetero', DEFAULT_CONDITIONS);
    expect(d.dG).toBeLessThan(0);
    const hp = scanHairpin('ACGTACGT', 'Forward', DEFAULT_CONDITIONS);
    expect(hp).toBeNull(); // < 9 nt
  });
});

describe('Closed-Loop Deterministic Optimizer', () => {
  it('fixes Preset 2 (3-prime Hetero-Dimer), Preset 3 (Hairpin + ΔTm), and Preset 4 (Off-Target) offline', async () => {
    for (const presetId of ['hetero-dimer', 'hairpin-tm', 'off-target']) {
      const preset = PCR_PRESETS.find((p) => p.id === presetId)!;
      const before = analyzePCR(
        preset.forward,
        preset.reverse,
        preset.template,
        preset.defaultConditions
      );
      const trace = await runClosedLoopOptimizer(before, preset.template);
      const top = trace.verifier.candidates[0];
      console.log(`[Optimizer ${presetId}]`, {
        elapsedMs: trace.elapsedMs,
        passed: trace.verifier.passedCount,
        scoreBefore: before.healthScore,
        scoreAfter: top?.afterMetrics.healthScore,
        deltaTmAfter: top?.afterMetrics.deltaTm,
        dimerAfter: top?.afterMetrics.worstDimerDG,
        ampliconsAfter: top?.afterMetrics.ampliconCount,
      });
      expect(trace.mode).toBe('offline-deterministic');
      expect(trace.verifier.candidates.length).toBeGreaterThanOrEqual(1);
      expect(top.verdict).toBe('verified-pass');
      expect(top.afterMetrics.healthScore).toBeGreaterThanOrEqual(90);
      expect(top.afterMetrics.ampliconCount).toBe(1);
      expect(top.verified.worstDimer.isCritical3Prime).toBe(false);
    }
  });

  it('computes clean sequence diffs', () => {
    const diff = computeSequenceDiff('ATGCGT', 'ATAGGT');
    expect(diff.some((s) => s.type === 'removed')).toBe(true);
    expect(diff.some((s) => s.type === 'added')).toBe(true);
  });

  it('rejects a mutated primer (2 bp off the template) via the exact template-match gate', () => {
    const preset = PCR_PRESETS.find((p) => p.id === 'optimal-16s')!;
    const current = analyzePCR(
      preset.forward,
      preset.reverse,
      preset.template,
      preset.defaultConditions
    );

    // Mutate 2 bases near the 5' end of Forward so scanTemplate still permits a 2-mismatch hit,
    // while the exact template-match gate must catch and reject the hallucinated primer.
    const flip = (b: string) => (b === 'A' ? 'T' : b === 'T' ? 'A' : b === 'G' ? 'C' : 'G');
    const mutatedForward =
      flip(preset.forward[0]) + flip(preset.forward[1]) + preset.forward.slice(2);

    const [result] = verifyProposals(current, preset.template, [
      {
        label: 'Mutated LLM Candidate',
        rationale: 'Contains 2 non-template 5-prime mutations',
        forward: mutatedForward,
        reverse: preset.reverse,
        shiftSummary: 'Fwd: 2 bp off-template',
        source: 'gemini-api',
      },
    ]);

    expect(result.verified.templateScan.amplicons).toHaveLength(1);
    expect(result.gateChecks.singleAmplicon).toBe(false);
    expect(result.gateStatus).toBe('REJECTED');
    expect(result.verdict).toBe('rejected');
  });
});
