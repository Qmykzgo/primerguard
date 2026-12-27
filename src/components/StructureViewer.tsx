import React, { useState } from 'react';
import { AlertOctagon, CheckCircle2 } from 'lucide-react';
import type { DimerResult, HairpinResult, PCRAnalysis } from '../bio/structures';

interface StructureViewerProps {
  analysis: PCRAnalysis;
}

type StructureTab = 'worst' | 'hetero' | 'fwd-self' | 'rev-self' | 'fwd-hp' | 'rev-hp';

/** Classic bioinformatics nucleotide color mapping on light surfaces */
function baseColorClass(base: string): string {
  switch (base) {
    case 'A':
      return 'text-emerald-700';
    case 'T':
      return 'text-rose-700';
    case 'G':
      return 'text-amber-700';
    case 'C':
      return 'text-blue-700';
    default:
      return 'text-[#5C636E]';
  }
}

export const StructureViewer: React.FC<StructureViewerProps> = ({ analysis }) => {
  const [selectedTab, setSelectedTab] = useState<StructureTab>('worst');

  const worstIsHairpin =
    !analysis.worstDimer.isCritical3Prime &&
    analysis.worstHairpin !== null &&
    analysis.worstHairpin.dG <= -3.0 &&
    analysis.worstHairpin.dG < analysis.worstDimer.dG + 1.0;

  let activeDimer: DimerResult | null = null;
  let activeHairpin: HairpinResult | null = null;

  if (selectedTab === 'worst') {
    if (worstIsHairpin && analysis.worstHairpin) {
      activeHairpin = analysis.worstHairpin;
    } else {
      activeDimer = analysis.worstDimer;
    }
  } else if (selectedTab === 'hetero') {
    activeDimer = analysis.heteroDimer;
  } else if (selectedTab === 'fwd-self') {
    activeDimer = analysis.fwdSelfDimer;
  } else if (selectedTab === 'rev-self') {
    activeDimer = analysis.revSelfDimer;
  } else if (selectedTab === 'fwd-hp') {
    activeHairpin = analysis.fwdHairpin;
  } else if (selectedTab === 'rev-hp') {
    activeHairpin = analysis.revHairpin;
  }

  const tabs: { id: StructureTab; label: string; dg: number | null; danger: boolean }[] = [
    {
      id: 'worst',
      label: 'Worst',
      dg: worstIsHairpin ? (analysis.worstHairpin?.dG ?? 0) : analysis.worstDimer.dG,
      danger:
        analysis.worstDimer.isCritical3Prime ||
        Boolean(analysis.worstHairpin && analysis.worstHairpin.dG <= -3.5),
    },
    {
      id: 'hetero',
      label: 'Hetero',
      dg: analysis.heteroDimer.dG,
      danger: analysis.heteroDimer.isCritical3Prime,
    },
    {
      id: 'fwd-self',
      label: 'Fwd Self',
      dg: analysis.fwdSelfDimer.dG,
      danger: analysis.fwdSelfDimer.isCritical3Prime,
    },
    {
      id: 'rev-self',
      label: 'Rev Self',
      dg: analysis.revSelfDimer.dG,
      danger: analysis.revSelfDimer.isCritical3Prime,
    },
    {
      id: 'fwd-hp',
      label: 'Fwd Hairpin',
      dg: analysis.fwdHairpin ? analysis.fwdHairpin.dG : null,
      danger: Boolean(analysis.fwdHairpin && analysis.fwdHairpin.isCritical),
    },
    {
      id: 'rev-hp',
      label: 'Rev Hairpin',
      dg: analysis.revHairpin ? analysis.revHairpin.dG : null,
      danger: Boolean(analysis.revHairpin && analysis.revHairpin.isCritical),
    },
  ];

  return (
    <div className="flex flex-col rounded-md border border-[#E2E8F0] bg-white p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
        <h2 className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
          Base-by-Base Structure Alignment
        </h2>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10.5px]">
          <span className="inline-flex items-center gap-1 text-[#475569]">
            <span className="font-bold text-emerald-700">A</span>
            <span className="font-bold text-rose-700">T</span>
            <span className="font-bold text-amber-700">G</span>
            <span className="font-bold text-blue-700">C</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#475569]">
            <span className="inline-block h-2 w-2 rounded-xs bg-[#FFE4E6] ring-1 ring-[#FDA4AF]" />
            3&apos; danger (5 nt)
          </span>
        </div>
      </div>

      {/* Flat Technical Segmented Tabs */}
      <div className="mb-2.5 flex flex-wrap gap-1">
        {tabs.map((tab) => {
          const isActive = selectedTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedTab(tab.id)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-xs px-2 py-1 text-[11px] font-medium transition ${
                isActive
                  ? 'bg-[#EFF6FF] text-[#0F4C81] ring-1 ring-[#0F4C81]/40'
                  : 'bg-[#F8FAFC] text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[10.5px] tabular-nums ${
                  tab.danger
                    ? 'font-semibold text-[#BE123C]'
                    : tab.dg !== null && tab.dg <= -5
                      ? 'font-semibold text-[#B45309]'
                      : isActive
                        ? 'text-[#0F4C81]'
                        : 'text-[#64748B]'
                }`}
              >
                {tab.dg !== null ? `${tab.dg.toFixed(1)}` : '—'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Alignment Viewport */}
      {activeDimer ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {activeDimer.isCritical3Prime ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-[#FFF1F2] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#BE123C] uppercase">
                  <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                  Critical 3&apos; Dimer
                </span>
              ) : activeDimer.dG <= -6.0 ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#B45309] uppercase">
                  Internal Dimer
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#047857] uppercase">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Low Dimer Risk
                </span>
              )}
              <span className="text-[11px] text-[#475569]">{activeDimer.label}</span>
            </div>
            <div className="flex items-center gap-3 whitespace-nowrap font-mono text-[11px] tabular-nums">
              <span className="text-[#475569]">
                Stem: <strong className="text-[#0F172A]">{activeDimer.maxContiguousBp} bp</strong>
              </span>
              <span
                className={`font-semibold ${
                  activeDimer.isCritical3Prime
                    ? 'text-[#BE123C]'
                    : activeDimer.dG <= -6.0
                      ? 'text-[#B45309]'
                      : 'text-[#047857]'
                }`}
              >
                ΔG = {activeDimer.dG.toFixed(2)} kcal/mol
              </span>
            </div>
          </div>

          <div className="bio-scroller overflow-x-auto rounded-md bg-[#F8FAFC] p-2.5 font-mono text-xs leading-6">
            <div className="inline-block min-w-max">
              {/* Top strand 5' -> 3' */}
              <div className="flex items-center">
                <span className="mr-2 w-14 shrink-0 text-right text-[10px] font-medium text-[#6B7280]">
                  {activeDimer.topName} 5&apos;
                </span>
                <div className="flex">
                  {activeDimer.columns.map((col, idx) => {
                    const isDangerMatch = col.isMatched && col.topIn3PrimeZone;
                    const cls =
                      col.topChar === ' '
                        ? 'text-transparent'
                        : isDangerMatch
                          ? 'rounded-xs bg-[#FFE4E6] font-bold text-[#9F1239] ring-1 ring-[#FDA4AF]'
                          : col.topIn3PrimeZone
                            ? `${baseColorClass(col.topChar)} font-semibold underline decoration-[#BE123C] decoration-2 underline-offset-4`
                            : col.isMatched
                              ? `${baseColorClass(col.topChar)} font-bold`
                              : `${baseColorClass(col.topChar)} opacity-65`;
                    return (
                      <span
                        key={`t-${idx}`}
                        className={`inline-flex w-[1.2ch] justify-center ${cls}`}
                      >
                        {col.topChar === ' ' ? '\u00A0' : col.topChar}
                      </span>
                    );
                  })}
                </div>
                <span className="ml-2 text-[10px] font-semibold text-[#BE123C]">3&apos;</span>
              </div>

              {/* Watson-Crick bonds '|' */}
              <div className="flex items-center">
                <span className="mr-2 w-14 shrink-0" />
                <div className="flex">
                  {activeDimer.columns.map((col, idx) => {
                    const in3Prime = col.topIn3PrimeZone || col.bottomIn3PrimeZone;
                    return (
                      <span
                        key={`b-${idx}`}
                        className={`inline-flex w-[1.2ch] justify-center font-bold ${
                          col.isMatched
                            ? in3Prime
                              ? 'text-[#BE123C]'
                              : 'text-[#0F4C81]'
                            : 'text-transparent'
                        }`}
                      >
                        {col.bondChar === '|' ? '|' : '\u00A0'}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Bottom strand 3' <- 5' */}
              <div className="flex items-center">
                <span className="mr-2 w-14 shrink-0 text-right text-[10px] font-semibold text-[#BE123C]">
                  {activeDimer.bottomName} 3&apos;
                </span>
                <div className="flex">
                  {activeDimer.columns.map((col, idx) => {
                    const isDangerMatch = col.isMatched && col.bottomIn3PrimeZone;
                    const cls =
                      col.bottomChar === ' '
                        ? 'text-transparent'
                        : isDangerMatch
                          ? 'rounded-xs bg-[#FFE4E6] font-bold text-[#9F1239] ring-1 ring-[#FDA4AF]'
                          : col.bottomIn3PrimeZone
                            ? `${baseColorClass(col.bottomChar)} font-semibold underline decoration-[#BE123C] decoration-2 underline-offset-4`
                            : col.isMatched
                              ? `${baseColorClass(col.bottomChar)} font-bold`
                              : `${baseColorClass(col.bottomChar)} opacity-65`;
                    return (
                      <span
                        key={`d-${idx}`}
                        className={`inline-flex w-[1.2ch] justify-center ${cls}`}
                      >
                        {col.bottomChar === ' ' ? '\u00A0' : col.bottomChar}
                      </span>
                    );
                  })}
                </div>
                <span className="ml-2 text-[10px] font-medium text-[#6B7280]">5&apos;</span>
              </div>
            </div>
          </div>
        </div>
      ) : activeHairpin ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {activeHairpin.isCritical ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-[#FFF1F2] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#BE123C] uppercase">
                  <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                  Stable Hairpin Fold
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-xs bg-[#ECFDF5] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#047857] uppercase">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Weak Hairpin
                </span>
              )}
              <span className="text-[11px] text-[#475569]">
                {activeHairpin.primerName} ({activeHairpin.stemLength} bp stem ·{' '}
                {activeHairpin.loopLength} nt loop)
              </span>
            </div>
            <div className="flex items-center gap-3 whitespace-nowrap font-mono text-[11px] tabular-nums">
              <span className="text-[#475569]">
                Est. Tm: <strong className="text-[#0F172A]">{activeHairpin.tm.toFixed(1)}°C</strong>
              </span>
              <span
                className={`font-semibold ${
                  activeHairpin.dG <= -4.5
                    ? 'text-[#BE123C]'
                    : activeHairpin.dG <= -3.0
                      ? 'text-[#B45309]'
                      : 'text-[#047857]'
                }`}
              >
                ΔG = {activeHairpin.dG.toFixed(2)} kcal/mol
              </span>
            </div>
          </div>

          <div className="bio-scroller overflow-x-auto rounded-md bg-[#F8FAFC] p-2.5 font-mono text-xs leading-6">
            <div className="inline-flex min-w-max items-center">
              <div>
                {/* 5' Arm */}
                <div className="flex items-center">
                  <span className="mr-2 w-10 text-right text-[10px] font-medium text-[#6B7280]">
                    5&apos;
                  </span>
                  {activeHairpin.columns.map((col, idx) => (
                    <span
                      key={`ht-${idx}`}
                      className={`inline-flex w-[1.2ch] justify-center ${
                        col.topChar === ' '
                          ? 'text-transparent'
                          : col.isMatched
                            ? `${baseColorClass(col.topChar)} font-bold`
                            : `${baseColorClass(col.topChar)} opacity-65`
                      }`}
                    >
                      {col.topChar === ' ' ? '\u00A0' : col.topChar}
                    </span>
                  ))}
                  <span className="ml-1 text-[#0F4C81]">─┐</span>
                </div>

                {/* Stem bonds */}
                <div className="flex items-center">
                  <span className="mr-2 w-10" />
                  {activeHairpin.columns.map((col, idx) => (
                    <span
                      key={`hb-${idx}`}
                      className={`inline-flex w-[1.2ch] justify-center font-bold ${
                        col.isMatched
                          ? col.bottomIn3PrimeZone
                            ? 'text-[#BE123C]'
                            : 'text-[#0F4C81]'
                          : 'text-transparent'
                      }`}
                    >
                      {col.bondChar === '|' ? '|' : '\u00A0'}
                    </span>
                  ))}
                  <span className="ml-2 rounded-sm border border-[#E4E4DE] bg-white px-1.5 py-0.2 text-[10px] font-semibold text-[#141619]">
                    loop:{' '}
                    {activeHairpin.loopSeq.split('').map((b, i) => (
                      <span key={i} className={baseColorClass(b)}>
                        {b}
                      </span>
                    ))}
                  </span>
                </div>

                {/* 3' Arm */}
                <div className="flex items-center">
                  <span className="mr-2 w-10 text-right text-[10px] font-semibold text-[#BE123C]">
                    3&apos;
                  </span>
                  {activeHairpin.columns.map((col, idx) => {
                    const isDanger = col.isMatched && col.bottomIn3PrimeZone;
                    const cls =
                      col.bottomChar === ' '
                        ? 'text-transparent'
                        : isDanger
                          ? 'rounded-xs bg-[#FFE4E6] font-bold text-[#9F1239] ring-1 ring-[#FDA4AF]'
                          : col.bottomIn3PrimeZone
                            ? `${baseColorClass(col.bottomChar)} font-semibold underline decoration-[#BE123C] decoration-2 underline-offset-4`
                            : col.isMatched
                              ? `${baseColorClass(col.bottomChar)} font-bold`
                              : `${baseColorClass(col.bottomChar)} opacity-65`;
                    return (
                      <span
                        key={`hd-${idx}`}
                        className={`inline-flex w-[1.2ch] justify-center ${cls}`}
                      >
                        {col.bottomChar === ' ' ? '\u00A0' : col.bottomChar}
                      </span>
                    );
                  })}
                  <span className="ml-1 text-[#0F4C81]">─┘</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-center rounded-md bg-[#F8FAFC] py-5 text-xs text-[#475569]">
          <CheckCircle2 className="mr-2 h-4 w-4 text-[#047857]" aria-hidden="true" />
          No valid hairpin stem (≥ 3 bp, loop 3–9 nt) detected in this primer.
        </div>
      )}
    </div>
  );
};
