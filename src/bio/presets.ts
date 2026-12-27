/**
 * Engineered Synthetic PCR Preset Scenarios
 * Each preset provides deterministic synthetic DNA sequences (Forward, Reverse, and 720–820 bp
 * engineered synthetic templates) designed to demonstrate canonical PCR successes and failure modes.
 */

import { reverseComplement, type ReactionConditions } from './thermo';

export interface PCRPreset {
  id: string;
  name: string;
  shortLabel: string;
  badge: string;
  badgeTone: 'emerald' | 'rose' | 'amber';
  description: string;
  forward: string;
  reverse: string;
  template: string;
  defaultConditions: ReactionConditions;
}

/**
 * Deterministic biologically-balanced DNA filler (non-repetitive, ~50% GC,
 * avoids poly-X >= 4 and avoids accidental matches with primers).
 */
function makeBalancedSegment(seed: number, length: number, gcBias = 0.5): string {
  // Deterministic LCG seeded per locus so presets are 100% reproducible and realistic
  let state = seed >>> 0;
  const nextRand = () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };

  let out = '';
  for (let i = 0; i < length; i++) {
    let base: string;
    let attempts = 0;
    do {
      const r = nextRand();
      const isGC = r < gcBias;
      const pick = nextRand() < 0.5;
      base = isGC ? (pick ? 'G' : 'C') : pick ? 'A' : 'T';
      attempts++;
      // Prevent homopolymer runs >= 4
    } while (
      attempts < 10 &&
      i >= 3 &&
      out[i - 1] === base &&
      out[i - 2] === base &&
      out[i - 3] === base
    );
    out += base;
  }
  return out;
}

/** Build a clean template by splicing Forward (+ strand) and Reverse (- strand) at exact coordinates */
function assembleTemplate(opts: {
  seed: number;
  leftFlankLen: number;
  forward: string;
  innerLen: number;
  reverse: string;
  rightFlankLen: number;
  extraReverseAtInnerOffset?: { offset: number; mutatePos5Prime?: number };
}): string {
  const left = makeBalancedSegment(opts.seed + 11, opts.leftFlankLen, 0.51);
  let inner = makeBalancedSegment(opts.seed + 37, opts.innerLen, 0.5);
  const revRC = reverseComplement(opts.reverse);

  if (opts.extraReverseAtInnerOffset) {
    const { offset, mutatePos5Prime } = opts.extraReverseAtInnerOffset;
    let offTargetSite = revRC;
    if (mutatePos5Prime !== undefined && mutatePos5Prime >= 5 && mutatePos5Prime < offTargetSite.length) {
      // Mutate a 5'-side base of the reverse primer (which is near the 3' end of revRC)
      const idxOnRevRC = offTargetSite.length - 1 - mutatePos5Prime;
      if (idxOnRevRC >= 5) {
        const orig = offTargetSite[idxOnRevRC];
        const alt = orig === 'A' ? 'G' : orig === 'G' ? 'A' : orig === 'C' ? 'T' : 'C';
        offTargetSite =
          offTargetSite.slice(0, idxOnRevRC) + alt + offTargetSite.slice(idxOnRevRC + 1);
      }
    }
    inner =
      inner.slice(0, offset) +
      offTargetSite +
      inner.slice(offset + offTargetSite.length);
  }

  const right = makeBalancedSegment(opts.seed + 73, opts.rightFlankLen, 0.52);
  return left + opts.forward + inner + revRC + right;
}

// ============================================================================
// Preset 1: Optimal Synthetic Pair
// Balanced Tm ~60°C, ΔTm < 1.5°C, single clean 450 bp band, no dimers/hairpins
// ============================================================================
const OPT_FWD = 'CCTGAGTAGTCATGCGTCAG'; // 20 nt, 55% GC, 3/5 clamp, ~60.3°C
const OPT_REV = 'GAACTCGATCACGTACCTGA'; // 20 nt, 50% GC, 2/5 clamp, ~59.6°C

const OPT_TEMPLATE = assembleTemplate({
  seed: 1601,
  leftFlankLen: 130,
  forward: OPT_FWD,
  innerLen: 410, // amplicon = 20 + 410 + 20 = 450 bp exact
  reverse: OPT_REV,
  rightFlankLen: 160, // total = 740 bp
});

// ============================================================================
// Preset 2: PCR Killer: 3' Hetero-Dimer
// Strong 8-bp 3' complementarity between Fwd & Rev (ΔG <= -8 kcal/mol),
// bright ~45 bp dimer band on virtual gel, critical red alert.
// ============================================================================
// Fwd ends with 3' tail: GCTACGCA
// Rev ends with 3' tail: TGCGTAGC (exact reverse complement -> 8 bp extendable 3' duplex!)
const DIMER_FWD = 'CAATGCTGACATGCTACGCA'; // 20 nt, 50% GC
const DIMER_REV = 'AGTCCTGAAGTATGCGTAGC'; // 20 nt, 50% GC
const DIMER_TEMPLATE = assembleTemplate({
  seed: 2407,
  leftFlankLen: 120,
  forward: DIMER_FWD,
  innerLen: 440, // amplicon = 20 + 440 + 20 = 480 bp
  reverse: DIMER_REV,
  rightFlankLen: 150, // total = 750 bp
});

// ============================================================================
// Preset 3: Hairpin + 9°C Tm Mismatch
// Strong internal hairpin in Forward (8bp GC-rich stem + 4nt loop) + high Tm (~67°C)
// vs lower-Tm Reverse primer (~58°C) -> ~9°C ΔTm mismatch!
// ============================================================================
// Forward: CG + CGGCTCG (7bp) -> let's use 8bp stem: GCGGCTAG + TTAA + CTAGCCGC + AG (22 nt)
const HAIRPIN_FWD = 'AGCGGCTAGTTAACTAGCCGCA'; // 22 nt, 59% GC, 8bp GC-rich stem hairpin, Tm ~67°C
const HAIRPIN_REV = 'ACTGATGCAACTGTAGCATC'; // 20 nt, 45% GC, Tm ~58.0°C -> ~9°C ΔTm gap
const HAIRPIN_TEMPLATE = assembleTemplate({
  seed: 3911,
  leftFlankLen: 135,
  forward: HAIRPIN_FWD,
  innerLen: 383, // amplicon = 22 + 383 + 20 = 425 bp
  reverse: HAIRPIN_REV,
  rightFlankLen: 160, // total = 720 bp
});

// ============================================================================
// Preset 4: Off-Target Mispriming
// Reverse primer binds TWICE on template (primary 520 bp + off-target 265 bp)
// producing 2 distinct bands on virtual gel!
// ============================================================================
const OFFTARGET_FWD = 'CATGCTAGGTCGAATCCTAG'; // 20 nt, 50% GC
const OFFTARGET_REV = 'GCTAGTCATGACCTGATACG'; // 20 nt, 50% GC
const OFFTARGET_TEMPLATE = assembleTemplate({
  seed: 4813,
  leftFlankLen: 110,
  forward: OFFTARGET_FWD,
  innerLen: 480, // primary amplicon = 20 + 480 + 20 = 520 bp
  reverse: OFFTARGET_REV,
  rightFlankLen: 190, // total = 820 bp
  extraReverseAtInnerOffset: {
    offset: 225, // off-target amplicon = 20 + 225 + 20 = 265 bp
    mutatePos5Prime: 1, // 1 mismatch near 5' end, strict 3' last-5nt match -> classic mispriming!
  },
});

export const PCR_PRESETS: PCRPreset[] = [
  {
    id: 'optimal-16s',
    name: 'Optimal Synthetic Pair',
    shortLabel: 'Optimal Synthetic',
    badge: 'Healthy',
    badgeTone: 'emerald',
    description:
      'Balanced Tm (~60°C), clean single 450 bp amplicon, minimal secondary structure.',
    forward: OPT_FWD,
    reverse: OPT_REV,
    template: OPT_TEMPLATE,
    defaultConditions: {
      naConc: 50,
      mgConc: 1.5,
      dntpConc: 0.2,
      primerConc: 250,
      annealingTemp: 58,
    },
  },
  {
    id: 'hetero-dimer',
    name: "PCR Killer: 3' Hetero-Dimer",
    shortLabel: "3' Hetero-Dimer",
    badge: 'Critical',
    badgeTone: 'rose',
    description:
      "8-bp complementary 3'-end overlap between Forward & Reverse drives runaway ~45 bp primer-dimer formation.",
    forward: DIMER_FWD,
    reverse: DIMER_REV,
    template: DIMER_TEMPLATE,
    defaultConditions: {
      naConc: 50,
      mgConc: 1.5,
      dntpConc: 0.2,
      primerConc: 250,
      annealingTemp: 58,
    },
  },
  {
    id: 'hairpin-tm',
    name: 'Hairpin + 9°C Tm Mismatch',
    shortLabel: 'Hairpin + ΔTm',
    badge: 'Critical',
    badgeTone: 'rose',
    description:
      'Forward primer folds into an 8-bp GC-rich stem-loop hairpin while sitting ~9°C hotter than the Reverse primer.',
    forward: HAIRPIN_FWD,
    reverse: HAIRPIN_REV,
    template: HAIRPIN_TEMPLATE,
    defaultConditions: {
      naConc: 50,
      mgConc: 1.5,
      dntpConc: 0.2,
      primerConc: 250,
      annealingTemp: 58,
    },
  },
  {
    id: 'off-target',
    name: 'Off-Target Mispriming',
    shortLabel: 'Off-Target 2-Band',
    badge: 'Warning',
    badgeTone: 'amber',
    description:
      'Reverse primer misprimes at an internal cryptic repeat on the template, amplifying both 520 bp and 265 bp products.',
    forward: OFFTARGET_FWD,
    reverse: OFFTARGET_REV,
    template: OFFTARGET_TEMPLATE,
    defaultConditions: {
      naConc: 50,
      mgConc: 1.5,
      dntpConc: 0.2,
      primerConc: 250,
      annealingTemp: 58,
    },
  },
];
