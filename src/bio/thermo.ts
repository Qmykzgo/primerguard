/**
 * Deterministic DNA Thermodynamics Engine
 * Implements Unified SantaLucia (1998) nearest-neighbor parameters
 * with Owczarzy (2004/2008) & von Ahsen (2001) Mg2+/dNTP salt corrections.
 */

export interface ReactionConditions {
  /** Monovalent cation concentration [Na+] in mM (10 - 200 mM) */
  naConc: number;
  /** Divalent magnesium concentration [Mg2+] in mM (0.5 - 5.0 mM) */
  mgConc: number;
  /** Total dNTP concentration in mM (0.1 - 1.0 mM) */
  dntpConc: number;
  /** Primer concentration in nM (default 250 nM) */
  primerConc: number;
  /** Annealing temperature Ta in °C (45 - 72 °C) */
  annealingTemp: number;
}

export const DEFAULT_CONDITIONS: ReactionConditions = {
  naConc: 50,
  mgConc: 1.5,
  dntpConc: 0.2,
  primerConc: 250,
  annealingTemp: 60,
};

export interface PolyXRun {
  base: string;
  length: number;
  startIndex: number;
}

export interface MeltPoint {
  temp: number;
  fractionDs: number; // 0.0 to 1.0
}

export interface PrimerThermoMetrics {
  sequence: string;
  length: number;
  gcPercent: number;
  gcClamp: number; // count of G/C in last 5 bases (3' end)
  threePrimeBase: string;
  polyXRuns: PolyXRun[];
  dH: number; // kcal/mol
  dS: number; // cal/(mol·K) at 1M Na+
  dSSalt: number; // cal/(mol·K) salt-adjusted
  dG37: number; // kcal/mol at 37°C (salt-adjusted)
  tm: number; // °C (Owczarzy/von Ahsen salt-adjusted)
  isSelfComplementary: boolean;
  meltCurve: MeltPoint[];
}

/** Gas constant in cal/(mol·K) */
export const R_CAL = 1.9872;
export const TEMP_37_K = 310.15;

/**
 * Unified SantaLucia (1998) nearest-neighbor parameters
 * Proc. Natl. Acad. Sci. USA 95(4):1460-1465, Table 2.
 * dH in kcal/mol, dS in cal/(mol·K).
 */
export const NN_PARAMS: Record<string, { dH: number; dS: number }> = {
  AA: { dH: -7.9, dS: -22.2 },
  TT: { dH: -7.9, dS: -22.2 },
  AT: { dH: -7.2, dS: -20.4 },
  TA: { dH: -7.2, dS: -21.3 },
  CA: { dH: -8.5, dS: -22.7 },
  TG: { dH: -8.5, dS: -22.7 },
  GT: { dH: -8.4, dS: -22.4 },
  AC: { dH: -8.4, dS: -22.4 },
  CT: { dH: -7.8, dS: -21.0 },
  AG: { dH: -7.8, dS: -21.0 },
  GA: { dH: -8.2, dS: -22.2 },
  TC: { dH: -8.2, dS: -22.2 },
  CG: { dH: -10.6, dS: -27.2 },
  GC: { dH: -9.8, dS: -24.4 },
  GG: { dH: -8.0, dS: -19.9 },
  CC: { dH: -8.0, dS: -19.9 },
};

/** SantaLucia (1998) helix initiation parameters */
export const INIT_GC = { dH: 0.1, dS: -2.8 };
export const INIT_AT = { dH: 2.3, dS: 4.1 };

/** Symmetry correction for self-complementary oligonucleotides */
export const SYMMETRY_DS = -1.4;

/** Clean a raw DNA input string to uppercase A/T/G/C only */
export function cleanSequence(raw: string): string {
  return raw.toUpperCase().replace(/[^ATGC]/g, '');
}

/** Return reverse complement of a DNA sequence (5'->3') */
export function reverseComplement(seq: string): string {
  const clean = cleanSequence(seq);
  let out = '';
  for (let i = clean.length - 1; i >= 0; i--) {
    const ch = clean[i];
    if (ch === 'A') out += 'T';
    else if (ch === 'T') out += 'A';
    else if (ch === 'G') out += 'C';
    else if (ch === 'C') out += 'G';
  }
  return out;
}

/**
 * Compute effective free Mg2+ (mM) accounting for dNTP chelation (von Ahsen et al., 2001)
 * and equivalent monovalent [Na+]_eq (M) for SantaLucia dS/dG salt adjustments.
 */
export function computeSaltEquivalents(conditions: ReactionConditions): {
  monovalentM: number;
  freeMgM: number;
  naEqM: number;
} {
  const monovalentM = Math.max(1e-4, conditions.naConc / 1000);
  // Each dNTP molecule chelates ~1 Mg2+ ion (von Ahsen et al. 2001)
  const freeMgMm = Math.max(0, conditions.mgConc - conditions.dntpConc);
  const freeMgM = freeMgMm / 1000;
  // von Ahsen / SantaLucia equivalent [Na+]_eq = [Na+] + 3.795 * sqrt([Mg2+]_free) (all in M)
  // (Equivalently in mM: [Na+] + 120 * sqrt([Mg2+]_free_mM), since 120 / sqrt(1000) = 3.7947)
  const naEqM = Math.max(1e-4, monovalentM + 3.795 * Math.sqrt(freeMgM));
  return { monovalentM, freeMgM, naEqM };
}

/** Find homopolymer runs of >= 4 identical bases */
export function findPolyXRuns(seq: string, minRun = 4): PolyXRun[] {
  const runs: PolyXRun[] = [];
  if (seq.length < minRun) return runs;
  let i = 0;
  while (i < seq.length) {
    let j = i + 1;
    while (j < seq.length && seq[j] === seq[i]) j++;
    const len = j - i;
    if (len >= minRun) {
      runs.push({ base: seq[i], length: len, startIndex: i });
    }
    i = j;
  }
  return runs;
}

/**
 * Sum SantaLucia (1998) nearest-neighbor dH (kcal/mol) and dS (cal/mol·K)
 * for a contiguous Watson-Crick duplex stem (5'->3' top strand).
 */
export function computeDuplexEnthalpyEntropy(
  seq: string,
  includeInitiation = true,
  checkSymmetry = true
): { dH: number; dS: number; isSelfComplementary: boolean } {
  const n = seq.length;
  if (n < 2) {
    return { dH: 0, dS: 0, isSelfComplementary: false };
  }

  let dH = 0;
  let dS = 0;

  for (let i = 0; i < n - 1; i++) {
    const dinuc = seq.slice(i, i + 2);
    const param = NN_PARAMS[dinuc];
    if (param) {
      dH += param.dH;
      dS += param.dS;
    }
  }

  if (includeInitiation) {
    const first = seq[0];
    const last = seq[n - 1];
    const init5 = first === 'G' || first === 'C' ? INIT_GC : INIT_AT;
    const init3 = last === 'G' || last === 'C' ? INIT_GC : INIT_AT;
    dH += init5.dH + init3.dH;
    dS += init5.dS + init3.dS;
  }

  const isSelfComplementary = checkSymmetry && seq === reverseComplement(seq);
  if (isSelfComplementary) {
    dS += SYMMETRY_DS;
  }

  return { dH, dS, isSelfComplementary };
}

/**
 * Compute salt-adjusted ΔG at 37°C (kcal/mol) for a contiguous Watson-Crick duplex.
 */
export function computeDuplexDG37(
  seq: string,
  conditions: ReactionConditions = DEFAULT_CONDITIONS,
  includeInitiation = true,
  checkSymmetry = false
): number {
  const clean = cleanSequence(seq);
  if (clean.length < 2) return 0;
  const { dH, dS } = computeDuplexEnthalpyEntropy(clean, includeInitiation, checkSymmetry);
  const { naEqM } = computeSaltEquivalents(conditions);
  // SantaLucia (1998) salt correction for entropy: dS(salt) = dS(1M) + 0.368 * (N - 1) * ln([Na+]_eq)
  const dSSalt = dS + 0.368 * (clean.length - 1) * Math.log(naEqM);
  return dH - (TEMP_37_K * dSSalt) / 1000;
}

/**
 * Compute Owczarzy (2004/2008) & von Ahsen (2001) salt-adjusted Tm (°C).
 */
export function calculateTm(
  rawSeq: string,
  conditions: ReactionConditions = DEFAULT_CONDITIONS
): {
  tm: number;
  dH: number;
  dS: number;
  dSSalt: number;
  dG37: number;
  isSelfComplementary: boolean;
} {
  const seq = cleanSequence(rawSeq);
  const n = seq.length;
  if (n < 2) {
    return { tm: 0, dH: 0, dS: 0, dSSalt: 0, dG37: 0, isSelfComplementary: false };
  }

  const { dH, dS, isSelfComplementary } = computeDuplexEnthalpyEntropy(seq, true, true);
  const ctM = Math.max(1e-12, (conditions.primerConc || 250) * 1e-9);
  const concFactor = isSelfComplementary ? ctM : ctM / 4;

  // Baseline 1M Na+ Tm in Kelvin (SantaLucia 1998)
  const denom1M = dS + R_CAL * Math.log(concFactor);
  const tm1MK = (dH * 1000) / denom1M;

  // GC fraction
  let gcCount = 0;
  for (let i = 0; i < n; i++) {
    if (seq[i] === 'G' || seq[i] === 'C') gcCount++;
  }
  const fGC = gcCount / n;

  const { monovalentM, freeMgM, naEqM } = computeSaltEquivalents(conditions);
  const lnMon = Math.log(monovalentM);

  // Owczarzy et al. (2008) regime selection based on R = sqrt([Mg2+]) / [Monovalent+]
  const ratio = monovalentM > 0 ? Math.sqrt(freeMgM) / monovalentM : Infinity;

  let invTmK: number;

  if (freeMgM <= 1e-9 || ratio < 0.22) {
    // Monovalent-dominated regime (Owczarzy et al., 2004)
    invTmK =
      1 / tm1MK +
      (4.29 * fGC - 3.95) * 1e-5 * lnMon +
      9.4e-6 * lnMon * lnMon;
  } else {
    const lnMg = Math.log(freeMgM);
    const b = -9.11e-6;
    const c = 6.26e-5;
    const e = -4.82e-4;
    const f = 5.25e-4;

    let a = 3.92e-5;
    let d = 1.42e-5;
    let g = 8.31e-5;

    if (ratio < 6.0) {
      // Mixed monovalent + Mg2+ regime (Owczarzy et al., 2008, Eq. 18-20)
      const sqrtMon = Math.sqrt(monovalentM);
      a = 3.92e-5 * (0.843 - 0.352 * sqrtMon * lnMon);
      d = 1.42e-5 * (1.279 - 4.03e-3 * lnMon - 8.03e-3 * lnMon * lnMon);
      g = 8.31e-5 * (0.486 - 0.258 * lnMon + 5.25e-3 * lnMon * lnMon * lnMon);
    }

    // Owczarzy et al. (2008), Eq. 16
    invTmK =
      1 / tm1MK +
      a +
      b * lnMg +
      fGC * (c + d * lnMg) +
      (1 / (2 * (n - 1))) * (e + f * lnMg + g * lnMg * lnMg);
  }

  const tmC = 1 / invTmK - 273.15;

  // Salt-adjusted dS and dG37 using equivalent [Na+]_eq
  const dSSalt = dS + 0.368 * (n - 1) * Math.log(naEqM);
  const dG37 = dH - (TEMP_37_K * dSSalt) / 1000;

  return {
    tm: Number.isFinite(tmC) ? tmC : 0,
    dH,
    dS,
    dSSalt,
    dG37,
    isSelfComplementary,
  };
}

/**
 * Generate a two-state van 't Hoff / Boltzmann melting curve from 40°C to 90°C.
 * Fraction of double-stranded duplex θ(T) transitions sigmoidally through 0.5 at Tm.
 */
export function generateMeltingCurve(
  tmC: number,
  dHKcal: number,
  minTemp = 40,
  maxTemp = 90,
  step = 1
): MeltPoint[] {
  const points: MeltPoint[] = [];
  if (!Number.isFinite(tmC) || tmC <= 0 || dHKcal >= 0) {
    for (let t = minTemp; t <= maxTemp + 1e-6; t += step) {
      points.push({ temp: Number(t.toFixed(1)), fractionDs: 0 });
    }
    return points;
  }

  const tmK = tmC + 273.15;
  const dHCal = dHKcal * 1000; // negative value

  for (let t = minTemp; t <= maxTemp + 1e-6; t += step) {
    const tK = t + 273.15;
    // Two-state Boltzmann transition:
    // θ(T) = 1 / (1 + exp((-ΔH / R) * (1/Tm - 1/T)))
    const exponent = (-dHCal / R_CAL) * (1 / tmK - 1 / tK);
    const clampedExp = Math.max(-60, Math.min(60, exponent));
    const fractionDs = 1 / (1 + Math.exp(clampedExp));
    points.push({
      temp: Number(t.toFixed(1)),
      fractionDs,
    });
  }
  return points;
}

/** Evaluate fraction double-stranded at an arbitrary temperature T (°C) */
export function evaluateDuplexFraction(tmC: number, dHKcal: number, tempC: number): number {
  if (!Number.isFinite(tmC) || tmC <= 0 || dHKcal >= 0) return 0;
  const tmK = tmC + 273.15;
  const tK = tempC + 273.15;
  const exponent = (-(dHKcal * 1000) / R_CAL) * (1 / tmK - 1 / tK);
  const clamped = Math.max(-60, Math.min(60, exponent));
  return 1 / (1 + Math.exp(clamped));
}

/** Full thermodynamic & sequence analysis of a single primer */
export function analyzePrimer(
  rawSeq: string,
  conditions: ReactionConditions = DEFAULT_CONDITIONS
): PrimerThermoMetrics {
  const sequence = cleanSequence(rawSeq);
  const length = sequence.length;

  let gcCount = 0;
  for (let i = 0; i < length; i++) {
    if (sequence[i] === 'G' || sequence[i] === 'C') gcCount++;
  }
  const gcPercent = length > 0 ? (gcCount / length) * 100 : 0;

  // 3'-end GC clamp: number of G/C bases in last 5 bases
  const tail = sequence.slice(-5);
  let gcClamp = 0;
  for (let i = 0; i < tail.length; i++) {
    if (tail[i] === 'G' || tail[i] === 'C') gcClamp++;
  }

  const threePrimeBase = length > 0 ? sequence[length - 1] : '';
  const polyXRuns = findPolyXRuns(sequence, 4);
  const { tm, dH, dS, dSSalt, dG37, isSelfComplementary } = calculateTm(sequence, conditions);
  const meltCurve = generateMeltingCurve(tm, dH, 40, 90, 1);

  return {
    sequence,
    length,
    gcPercent,
    gcClamp,
    threePrimeBase,
    polyXRuns,
    dH,
    dS,
    dSSalt,
    dG37,
    tm,
    isSelfComplementary,
    meltCurve,
  };
}
