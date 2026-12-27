import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { evaluateDuplexFraction } from '../bio/thermo';
import type { PCRAnalysis } from '../bio/structures';

interface VirtualGelProps {
  analysis: PCRAnalysis;
}

const LADDER_BANDS = [1500, 1000, 750, 500, 300, 200, 100];

/**
 * Map DNA fragment length (bp) to SVG Y coordinate using logarithmic electrophoresis mobility.
 * Range: ~35 bp (bottom) to ~1800 bp (top near wells).
 */
function bpToY(bp: number, topY: number, bottomY: number): number {
  const minLog = Math.log10(35);
  const maxLog = Math.log10(1800);
  const clamped = Math.max(35, Math.min(1800, bp));
  const frac = (maxLog - Math.log10(clamped)) / (maxLog - minLog);
  return topY + frac * (bottomY - topY);
}

interface HoveredBand {
  title: string;
  sizeBp: string;
  intensityPct: number;
  note: string;
  tone: 'emerald' | 'amber' | 'rose' | 'cobalt';
}

export const VirtualGel: React.FC<VirtualGelProps> = ({ analysis }) => {
  const [hovered, setHovered] = useState<HoveredBand | null>(null);

  const width = 330;
  const height = 264;
  const wellY = 28;
  const gelTopY = 48;
  const gelBottomY = 234;

  const ta = analysis.conditions.annealingTemp;
  const fwdAnnealed = evaluateDuplexFraction(analysis.forward.tm, analysis.forward.dH, ta);
  const revAnnealed = evaluateDuplexFraction(analysis.reverse.tm, analysis.reverse.dH, ta);
  const minTm = Math.min(analysis.forward.tm, analysis.reverse.tm);

  const annealingFactor = Math.min(fwdAnnealed, revAnnealed);
  const taPenalty =
    ta > minTm + 2.0
      ? Math.max(0.06, annealingFactor * 0.85)
      : Math.max(0.25, Math.min(1, annealingFactor * 1.15));

  const worstDimer = analysis.worstDimer;
  let dimerIntensity = 0;
  if (worstDimer.isCritical3Prime) {
    const strength = Math.min(1, 0.55 + Math.abs(worstDimer.dG + 5.0) * 0.12);
    const thermalFade = ta <= 56 ? 1.0 : Math.max(0.14, 1 - (ta - 56) * 0.055);
    dimerIntensity = Math.min(1, strength * thermalFade);
  } else if (worstDimer.dG <= -6.0) {
    const thermalFade = ta <= 54 ? 0.35 : Math.max(0.05, 0.35 - (ta - 54) * 0.025);
    dimerIntensity = thermalFade;
  }

  const dimerCompetition = dimerIntensity > 0.45 ? 1 - dimerIntensity * 0.62 : 1;
  const hairpinPenalty =
    analysis.worstHairpin && analysis.worstHairpin.dG <= -4.5 ? 0.72 : 1.0;

  const ampliconBands = analysis.templateScan.amplicons.map((amp) => {
    const rawIntensity = taPenalty * dimerCompetition * hairpinPenalty * amp.specificityWeight;
    const stringencyFade =
      !amp.isPrimary && ta > minTm - 1
        ? Math.max(0.15, 1 - (ta - (minTm - 1)) * 0.14)
        : 1.0;
    const intensity = Math.max(0.04, Math.min(1, rawIntensity * stringencyFade));
    return {
      amp,
      y: bpToY(amp.length, gelTopY, gelBottomY),
      intensity,
    };
  });

  const dimerY = bpToY(45, gelTopY, gelBottomY);

  const lane1X = 74;
  const lane2X = 186;
  const bandW = 68;

  return (
    <div className="focal-card flex flex-col rounded-md border border-[#E2E8F0] bg-white p-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
        <h2 className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
          Virtual Agarose Gel
        </h2>
        <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-[#64748B] tabular-nums">
          1.5% TAE · UV 302nm
        </span>
      </div>

      {/* Hero Deep Matte Obsidian UV-Transilluminator Chamber */}
      <div className="relative overflow-hidden rounded-md border border-[#1E232B] bg-[#0B0D10] shadow-[inset_0_2px_6px_rgba(0,0,0,0.75)]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Virtual agarose gel electrophoresis showing DNA ladder in Lane 1 and simulated PCR reaction products in Lane 2"
        >
          <defs>
            <filter id="uv-glow-cyan" x="-40%" y="-80%" width="180%" height="260%">
              <feGaussianBlur stdDeviation="2.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="uv-glow-emerald" x="-45%" y="-100%" width="190%" height="300%">
              <feGaussianBlur stdDeviation="3.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="uv-glow-dimer" x="-60%" y="-150%" width="220%" height="400%">
              <feGaussianBlur stdDeviation="5.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <linearGradient id="gel-obsidian" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#101318" />
              <stop offset="50%" stopColor="#0B0D10" />
              <stop offset="100%" stopColor="#12161C" />
            </linearGradient>
            <linearGradient id="lane-sheen" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(148,163,184,0.0)" />
              <stop offset="50%" stopColor="rgba(148,163,184,0.05)" />
              <stop offset="100%" stopColor="rgba(148,163,184,0.0)" />
            </linearGradient>
          </defs>

          {/* Matte obsidian agarose chamber */}
          <rect x="0" y="0" width={width} height={height} fill="url(#gel-obsidian)" />

          {/* Subtle migration ruler lines */}
          {LADDER_BANDS.map((bp) => {
            const y = bpToY(bp, gelTopY, gelBottomY);
            return (
              <line
                key={`grid-${bp}`}
                x1="46"
                y1={y}
                x2={width - 12}
                y2={y}
                stroke="#272D38"
                strokeOpacity="0.55"
                strokeDasharray="2 3"
              />
            );
          })}

          {/* Lane channels */}
          <rect
            x={lane1X - 6}
            y={wellY}
            width={bandW + 12}
            height={gelBottomY - wellY + 12}
            rx="3"
            fill="url(#lane-sheen)"
          />
          <rect
            x={lane2X - 6}
            y={wellY}
            width={bandW + 12}
            height={gelBottomY - wellY + 12}
            rx="3"
            fill="url(#lane-sheen)"
          />

          {/* Lane headers */}
          <text
            x={lane1X + bandW / 2}
            y="17"
            textAnchor="middle"
            className="fill-slate-400 font-mono text-[9.5px] font-semibold"
          >
            L1: LADDER
          </text>
          <text
            x={lane2X + bandW / 2}
            y="17"
            textAnchor="middle"
            className="fill-emerald-300 font-mono text-[9.5px] font-semibold"
          >
            L2: PCR RXN
          </text>

          {/* Loading Wells */}
          <rect
            x={lane1X}
            y={wellY}
            width={bandW}
            height="8"
            rx="1.5"
            fill="#050608"
            stroke="#363E4D"
            strokeWidth="1"
          />
          <rect
            x={lane2X}
            y={wellY}
            width={bandW}
            height="8"
            rx="1.5"
            fill="#050608"
            stroke="#363E4D"
            strokeWidth="1"
          />

          {/* Electrode polarity */}
          <text x="14" y={wellY + 7} className="fill-slate-500 font-mono text-[10.5px] font-bold">
            (−)
          </text>
          <text x="14" y={gelBottomY + 5} className="fill-slate-500 font-mono text-[10.5px] font-bold">
            (+)
          </text>

          {/* Lane 1: DNA Ladder Bands */}
          {LADDER_BANDS.map((bp) => {
            const y = bpToY(bp, gelTopY, gelBottomY);
            const isRef = bp === 500 || bp === 1000;
            return (
              <g
                key={bp}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHovered({
                    title: 'DNA Ladder Reference',
                    sizeBp: `${bp} bp`,
                    intensityPct: isRef ? 95 : 70,
                    note: isRef
                      ? 'High-intensity mass reference band'
                      : 'Standard 100 bp ladder marker',
                    tone: 'cobalt',
                  })
                }
                onMouseLeave={() => setHovered(null)}
              >
                <text
                  x={lane1X - 10}
                  y={y + 3}
                  textAnchor="end"
                  className={`font-mono text-[9.5px] ${
                    isRef ? 'fill-sky-300 font-semibold' : 'fill-slate-400'
                  }`}
                >
                  {bp}
                </text>
                <rect
                  x={lane1X + 4}
                  y={y - (isRef ? 2.3 : 1.6)}
                  width={bandW - 8}
                  height={isRef ? 4.6 : 3.2}
                  rx="1.5"
                  fill={isRef ? '#7DD3FC' : '#38BDF8'}
                  fillOpacity={isRef ? 0.94 : 0.7}
                  filter="url(#uv-glow-cyan)"
                />
              </g>
            );
          })}

          {/* Lane 2: Sample Reaction Amplicon Bands */}
          {ampliconBands.map(({ amp, y, intensity }) => {
            const isPrimary = amp.isPrimary;
            const bandColor = isPrimary ? '#34D399' : '#FBBF24';
            const coreColor = isPrimary ? '#D1FAE5' : '#FEF3C7';
            const pct = Math.round(intensity * 100);
            return (
              <g
                key={amp.id}
                className="cursor-pointer"
                onMouseEnter={() =>
                  setHovered({
                    title: isPrimary ? 'Expected Amplicon' : 'Off-Target Mispriming Band',
                    sizeBp: `${amp.length} bp`,
                    intensityPct: pct,
                    note: `Template ${amp.start + 1}..${amp.end} (${amp.fwdSite.mismatches + amp.revSite.mismatches} mm)`,
                    tone: isPrimary ? 'emerald' : 'amber',
                  })
                }
                onMouseLeave={() => setHovered(null)}
              >
                <rect
                  x={lane2X + 2}
                  y={y - 3.5}
                  width={bandW - 4}
                  height={7}
                  rx="3"
                  fill={bandColor}
                  fillOpacity={intensity * 0.9}
                  filter="url(#uv-glow-emerald)"
                />
                <rect
                  x={lane2X + 6}
                  y={y - 1.4}
                  width={bandW - 12}
                  height={2.8}
                  rx="1.4"
                  fill={coreColor}
                  fillOpacity={intensity * 0.95}
                />
                <line
                  x1={lane2X + bandW + 2}
                  y1={y}
                  x2={lane2X + bandW + 10}
                  y2={y}
                  stroke={bandColor}
                  strokeOpacity={Math.max(0.4, intensity)}
                  strokeWidth="1"
                />
                <text
                  x={lane2X + bandW + 13}
                  y={y + 3}
                  className={`font-mono text-[9.5px] font-semibold ${
                    isPrimary ? 'fill-emerald-300' : 'fill-amber-300'
                  }`}
                >
                  {amp.length}bp
                </text>
              </g>
            );
          })}

          {/* Lane 2: Fuzzy Primer-Dimer Cloud (~45 bp) */}
          {dimerIntensity > 0.04 && (
            <g
              className="cursor-pointer"
              onMouseEnter={() =>
                setHovered({
                  title: 'Primer-Dimer Artifact Cloud',
                  sizeBp: '~45 bp',
                  intensityPct: Math.round(dimerIntensity * 100),
                  note: `${worstDimer.label}: ΔG = ${worstDimer.dG.toFixed(1)} kcal/mol at Ta = ${ta.toFixed(1)}°C`,
                  tone: 'rose',
                })
              }
              onMouseLeave={() => setHovered(null)}
            >
              <ellipse
                cx={lane2X + bandW / 2}
                cy={dimerY}
                rx={bandW * 0.48}
                ry={9}
                fill="#FB7185"
                fillOpacity={dimerIntensity * 0.68}
                filter="url(#uv-glow-dimer)"
              />
              <ellipse
                cx={lane2X + bandW / 2}
                cy={dimerY}
                rx={bandW * 0.36}
                ry={4.2}
                fill="#FFE4E6"
                fillOpacity={dimerIntensity * 0.88}
                filter="url(#uv-glow-cyan)"
              />
              <text
                x={lane2X + bandW + 13}
                y={dimerY + 3}
                className="fill-rose-400 font-mono text-[9px] font-semibold"
              >
                ~45bp
              </text>
            </g>
          )}

          {ampliconBands.length === 0 && (
            <text
              x={lane2X + bandW / 2}
              y={135}
              textAnchor="middle"
              className="fill-slate-500 font-mono text-[9.5px]"
            >
              No target band
            </text>
          )}

          <text x="12" y={height - 7} className="fill-slate-400 font-mono text-[9px]">
            Ta: {ta.toFixed(1)}°C · Yield: {Math.round(taPenalty * dimerCompetition * 100)}%
          </text>
          <text
            x={width - 10}
            y={height - 7}
            textAnchor="end"
            className="fill-slate-400 font-mono text-[9px]"
          >
            {ampliconBands.length} band{ampliconBands.length === 1 ? '' : 's'}
            {dimerIntensity > 0.35 ? ' + dimer' : ''}
          </text>
        </svg>
      </div>

      {/* Light Swiss Lab Band Inspector Readout */}
      <div className="mt-2.5 min-h-[40px] rounded-md bg-[#F8FAFC] px-2.5 py-2 text-[11px]">
        {hovered ? (
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className={`font-semibold ${
                  hovered.tone === 'emerald'
                    ? 'text-[#047857]'
                    : hovered.tone === 'rose'
                      ? 'text-[#BE123C]'
                      : hovered.tone === 'amber'
                        ? 'text-[#B45309]'
                        : 'text-[#0F4C81]'
                }`}
              >
                {hovered.title}
              </span>
              <span className="ml-1.5 font-mono text-[#0F172A] tabular-nums">
                ({hovered.sizeBp})
              </span>
              <p className="text-[11px] text-[#475569]">{hovered.note}</p>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-xs bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0F172A] ring-1 ring-[#E2E8F0] tabular-nums">
              {hovered.intensityPct}% UV
            </span>
          </div>
        ) : ta > minTm + 2.0 ? (
          <div className="flex items-center gap-1.5 text-[#B45309]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Ta ({ta.toFixed(1)}°C) exceeds min Tm ({minTm.toFixed(1)}°C) by{' '}
              {(ta - minTm).toFixed(1)}°C — target band dimmed.
            </span>
          </div>
        ) : dimerIntensity > 0.45 ? (
          <div className="flex items-center gap-1.5 text-[#BE123C]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Bright ~45 bp primer-dimer cloud (ΔG {worstDimer.dG.toFixed(1)} kcal/mol). Raise Ta or
              optimize primers.
            </span>
          </div>
        ) : analysis.templateScan.amplicons.length > 1 ? (
          <div className="flex items-center gap-1.5 text-[#B45309]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Multiple gel bands (
              {analysis.templateScan.amplicons.map((a) => `${a.length} bp`).join(', ')}) from
              off-target mispriming.
            </span>
          </div>
        ) : (
          <p className="text-[#475569]">
            Hover any gel band to inspect fragment length, template locus, and UV intensity.
          </p>
        )}
      </div>
    </div>
  );
};
