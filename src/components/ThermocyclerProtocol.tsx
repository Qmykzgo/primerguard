import React, { useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import type { PCRAnalysis } from '../bio/structures';

interface ThermocyclerProtocolProps {
  analysis: PCRAnalysis;
  onSyncTa?: (ta: number) => void;
}

type ProtocolTab = 'cycler' | 'mastermix';

interface ReagentRow {
  name: string;
  spec: string;
  perRxn: number;
  total: number;
  isWater?: boolean;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins} min` : `${mins}m ${rem}s`;
}

export const ThermocyclerProtocol: React.FC<ThermocyclerProtocolProps> = ({
  analysis,
  onSyncTa,
}) => {
  const [activeTab, setActiveTab] = useState<ProtocolTab>('cycler');
  const [reactions, setReactions] = useState<number>(8);
  const [includeOverage, setIncludeOverage] = useState<boolean>(true);
  const [rxnVolume, setRxnVolume] = useState<25 | 50>(25);
  const [copied, setCopied] = useState(false);

  const primaryAmp = analysis.templateScan.amplicons[0];
  const ampliconLength = primaryAmp?.length ?? 0;
  const minTm = Math.min(analysis.forward.tm, analysis.reverse.tm);
  const optimalTa = Number(Math.max(45, Math.min(72, minTm - 3)).toFixed(1));
  const extensionSec = Math.max(30, Math.ceil((ampliconLength / 1000) * 60));
  const cycles =
    ampliconLength > 1000 || analysis.healthScore < 65
      ? 35
      : ampliconLength > 600
        ? 32
        : 30;

  const taDiffers = Math.abs(analysis.conditions.annealingTemp - optimalTa) >= 0.4;

  // Dynamic Master Mix calculations synced to [Mg2+], [dNTP], and [Primer]
  const cond = analysis.conditions;
  const scale = rxnVolume / 25;
  const safeN = Math.max(1, Math.min(96, Math.round(reactions || 1)));
  const effectiveN = includeOverage ? safeN * 1.1 : safeN;

  const bufferVol = 2.5 * scale;
  const mgCl2Vol = (cond.mgConc * rxnVolume) / 25; // 25 mM stock -> target mM
  const dntpVol = (cond.dntpConc * rxnVolume) / 10; // 10 mM stock -> target mM
  const fwdVol = ((cond.primerConc / 1000) * rxnVolume) / 10; // 10 µM stock -> 0.625 µL for 250 nM @ 25 µL
  const revVol = ((cond.primerConc / 1000) * rxnVolume) / 10;
  const taqVol = 0.25 * scale;
  const templateVol = 1.0 * scale;

  const reagentsSum = bufferVol + mgCl2Vol + dntpVol + fwdVol + revVol + taqVol + templateVol;
  const waterVol = rxnVolume - reagentsSum;
  const isOverflow = waterVol < -0.001;
  const safeWaterVol = isOverflow ? 0 : Math.max(0, waterVol);

  const reagents: ReagentRow[] = [
    { name: '10× Taq Buffer', spec: 'Mg-free', perRxn: bufferVol, total: bufferVol * effectiveN },
    {
      name: '25 mM MgCl₂',
      spec: `${cond.mgConc.toFixed(1)} mM`,
      perRxn: mgCl2Vol,
      total: mgCl2Vol * effectiveN,
    },
    {
      name: '10 mM dNTP Mix',
      spec: `${cond.dntpConc.toFixed(2)} mM`,
      perRxn: dntpVol,
      total: dntpVol * effectiveN,
    },
    {
      name: '10 µM Fwd Primer',
      spec: `${cond.primerConc} nM`,
      perRxn: fwdVol,
      total: fwdVol * effectiveN,
    },
    {
      name: '10 µM Rev Primer',
      spec: `${cond.primerConc} nM`,
      perRxn: revVol,
      total: revVol * effectiveN,
    },
    { name: 'Taq Polymerase', spec: '5 U/µL', perRxn: taqVol, total: taqVol * effectiveN },
    { name: 'Template DNA', spec: '10–50 ng', perRxn: templateVol, total: templateVol * effectiveN },
    {
      name: 'Nuclease-free H₂O',
      spec: `to ${rxnVolume}µL`,
      perRxn: safeWaterVol,
      total: safeWaterVol * effectiveN,
      isWater: true,
    },
  ];

  const totalPerRxn = isOverflow ? reagentsSum : rxnVolume;
  const totalMixVol = totalPerRxn * effectiveN;

  const buildMarkdownProtocol = (): string => {
    const freeMg = Math.max(0, cond.mgConc - cond.dntpConc).toFixed(2);
    const overageLabel = includeOverage ? ` + 10% overage = ${effectiveN.toFixed(1)}×` : '';
    const mixLines = reagents.map(
      (r) => `| ${r.name} (${r.spec}) | ${r.perRxn.toFixed(1)} µL | ${r.total.toFixed(1)} µL |`
    );

    return [
      `## PrimerGuard PCR Lab Protocol`,
      ``,
      `- **Forward Primer (5'→3')**: \`${analysis.forward.sequence}\` (${analysis.forward.length} nt, Tm ${analysis.forward.tm.toFixed(1)}°C, ${analysis.forward.gcPercent.toFixed(0)}% GC)`,
      `- **Reverse Primer (5'→3')**: \`${analysis.reverse.sequence}\` (${analysis.reverse.length} nt, Tm ${analysis.reverse.tm.toFixed(1)}°C, ${analysis.reverse.gcPercent.toFixed(0)}% GC)`,
      `- **Expected Amplicon**: ${ampliconLength > 0 ? `${ampliconLength} bp` : 'N/A (no convergent binding on template)'}`,
      `- **Reaction Buffer**: [Na⁺] ${cond.naConc} mM · [Mg²⁺] ${cond.mgConc.toFixed(1)} mM (free ${freeMg} mM) · [dNTP] ${cond.dntpConc.toFixed(2)} mM · [Primer] ${cond.primerConc} nM`,
      ``,
      `### Cycling Conditions`,
      ``,
      `| Step | Temp | Time | Cycles |`,
      `| :--- | :---: | :---: | :---: |`,
      `| Initial Denaturation | 95.0°C | 3 min | 1× |`,
      `| Denaturation | 95.0°C | 30 s | ${cycles}× (30–35) |`,
      `| Annealing (\`min(Tm) − 3°C\`) | ${optimalTa.toFixed(1)}°C | 30 s | ${cycles}× (30–35) |`,
      `| Extension (1 min/kb, min 30 s) | 72.0°C | ${formatDuration(extensionSec)} | ${cycles}× (30–35) |`,
      `| Final Extension | 72.0°C | 5 min | 1× |`,
      `| Hold | 4.0°C | ∞ | — |`,
      ``,
      `### Master Mix (${safeN} rxn × ${rxnVolume} µL${overageLabel})`,
      ``,
      ...(isOverflow
        ? [
            `> **Warning:** Reagent volumes sum to ${reagentsSum.toFixed(1)} µL and exceed ${rxnVolume} µL reaction volume.`,
            ``,
          ]
        : []),
      `| Component | 1× (µL) | Total (µL) |`,
      `| :--- | :---: | :---: |`,
      ...mixLines,
      `| **Total Volume** | **${totalPerRxn.toFixed(1)} µL** | **${totalMixVol.toFixed(1)} µL** |`,
    ].join('\n');
  };

  const handleCopy = async () => {
    const md = buildMarkdownProtocol();
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      window.getSelection()?.removeAllRanges();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col rounded-md border border-[#E2E8F0] bg-white p-3.5">
      {/* Header */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
        <h2 className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
          PCR Protocol
        </h2>
        <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] font-semibold text-[#0F4C81] tabular-nums">
          {activeTab === 'cycler'
            ? `${cycles}× (30–35)`
            : `${effectiveN.toFixed(includeOverage ? 1 : 0)}× ${rxnVolume} µL`}
        </span>
      </div>

      {/* Full-Width Segmented Tab Toggle: Thermocycler | Master Mix (µL) */}
      <div
        role="tablist"
        aria-label="PCR protocol views"
        className="mb-2.5 grid grid-cols-2 rounded-sm bg-[#F1F5F9] p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cycler'}
          onClick={() => setActiveTab('cycler')}
          className={`rounded-xs px-2 py-1 text-[11px] font-semibold transition ${
            activeTab === 'cycler'
              ? 'bg-white text-[#0F4C81] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Thermocycler
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mastermix'}
          onClick={() => setActiveTab('mastermix')}
          className={`rounded-xs px-2 py-1 text-[11px] font-semibold transition ${
            activeTab === 'mastermix'
              ? 'bg-white text-[#0F4C81] shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Master Mix (µL)
        </button>
      </div>

      {activeTab === 'cycler' ? (
        <>
          {/* Compact Clinical Cycling Table */}
          <div className="overflow-x-auto rounded-sm bg-[#F8FAFC]">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[9.5px] tracking-wide text-[#64748B] uppercase">
                  <th className="px-1.5 py-1.5 font-semibold">Step</th>
                  <th className="whitespace-nowrap px-1 py-1.5 text-right font-semibold">Temp</th>
                  <th className="whitespace-nowrap px-1 py-1.5 text-right font-semibold">Time</th>
                  <th className="whitespace-nowrap px-1.5 py-1.5 text-right font-semibold">Cyc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                <tr className="bg-white">
                  <td className="px-1.5 py-1.5 text-[#475569]">Init. Denat.</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#0F172A]">95.0°C</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#475569]">3 min</td>
                  <td className="whitespace-nowrap px-1.5 py-1.5 text-right text-[#64748B]">1×</td>
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="border-l-2 border-[#0F4C81] px-1.5 py-1.5 text-[#0F172A]">
                    Denaturation
                  </td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#0F172A]">95.0°C</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#475569]">30 s</td>
                  <td
                    rowSpan={3}
                    className="whitespace-nowrap border-l border-[#E2E8F0] bg-white px-1.5 py-1.5 text-right align-middle font-bold text-[#0F4C81]"
                  >
                    {cycles}×
                  </td>
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="border-l-2 border-[#0F4C81] px-1.5 py-1.5 text-[#0F172A]">
                    <span className="inline-flex items-center gap-1">
                      Annealing
                      {taDiffers && onSyncTa && (
                        <button
                          type="button"
                          onClick={() => onSyncTa(optimalTa)}
                          title={`Apply ${optimalTa.toFixed(1)}°C to Annealing Temp slider`}
                          className="rounded-xs bg-[#EFF6FF] px-1 py-0.2 font-mono text-[9px] font-semibold text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white"
                        >
                          SYNC
                        </button>
                      )}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right font-semibold text-[#0F4C81]">
                    {optimalTa.toFixed(1)}°C
                  </td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#475569]">30 s</td>
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="border-l-2 border-[#0F4C81] px-1.5 py-1.5 text-[#0F172A]">
                    Extension
                  </td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#0F172A]">72.0°C</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right font-semibold text-[#0F172A]">
                    {formatDuration(extensionSec)}
                  </td>
                </tr>
                <tr className="bg-white">
                  <td className="px-1.5 py-1.5 text-[#475569]">Final Ext.</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#0F172A]">72.0°C</td>
                  <td className="whitespace-nowrap px-1 py-1.5 text-right text-[#475569]">5 min</td>
                  <td className="whitespace-nowrap px-1.5 py-1.5 text-right text-[#64748B]">1×</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px] text-[#64748B] tabular-nums">
            <span>
              Ta = min(Tm)−3°C · {ampliconLength > 0 ? `${ampliconLength}bp` : 'min 30s'}
            </span>
            <span>Hold 4°C ∞</span>
          </div>
        </>
      ) : (
        <div className="space-y-2">
          {/* Compact Controls Row: Reactions (N), Volume, +10% Overage */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-sm bg-[#F8FAFC] px-2 py-1.5 text-[11px]">
            <label className="inline-flex items-center gap-1.5 font-medium text-[#0F172A]">
              <span>Rxns (N)</span>
              <input
                type="number"
                min={1}
                max={96}
                step={1}
                value={reactions}
                onChange={(e) => {
                  const raw = parseInt(e.target.value, 10);
                  if (Number.isNaN(raw)) {
                    setReactions(1);
                  } else {
                    setReactions(Math.max(1, Math.min(96, raw)));
                  }
                }}
                className="w-11 rounded-xs border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-[#0F172A] tabular-nums focus:border-[#0F4C81] focus:outline-none"
              />
            </label>

            <div className="inline-flex rounded-xs bg-[#E2E8F0]/70 p-0.5 font-mono text-[10px]">
              <button
                type="button"
                onClick={() => setRxnVolume(25)}
                className={`rounded-xs px-1.5 py-0.5 font-semibold transition ${
                  rxnVolume === 25
                    ? 'bg-white text-[#0F4C81]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                25 µL
              </button>
              <button
                type="button"
                onClick={() => setRxnVolume(50)}
                className={`rounded-xs px-1.5 py-0.5 font-semibold transition ${
                  rxnVolume === 50
                    ? 'bg-white text-[#0F4C81]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                50 µL
              </button>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10.5px] text-[#475569] select-none">
              <input
                type="checkbox"
                checked={includeOverage}
                onChange={(e) => setIncludeOverage(e.target.checked)}
                className="h-3 w-3 rounded border-[#CBD5E1] accent-[#0F4C81]"
              />
              <span>+10%</span>
            </label>
          </div>

          {isOverflow && (
            <div className="flex items-start gap-1.5 rounded-sm border-l-2 border-[#BE123C] bg-[#FFF1F2] px-2 py-1.5 text-[11px] text-[#881337]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Volumes ({reagentsSum.toFixed(1)} µL) exceed {rxnVolume} µL rxn by{' '}
                {Math.abs(waterVol).toFixed(1)} µL. Lower [Mg²⁺]/[dNTP] or pick 50 µL.
              </span>
            </div>
          )}

          {/* Master Mix Table */}
          <div className="overflow-x-auto rounded-sm">
            <table className="w-full border-collapse text-left font-mono text-[10.5px] tabular-nums">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[9.5px] tracking-wider text-[#64748B]">
                  <th className="px-1.5 py-1 font-semibold uppercase">Reagent</th>
                  <th className="whitespace-nowrap px-1.5 py-1 text-right font-semibold normal-case tracking-normal">
                    1× µL
                  </th>
                  <th className="whitespace-nowrap px-1.5 py-1 text-right font-semibold normal-case tracking-normal">
                    {effectiveN.toFixed(includeOverage ? 1 : 0)}× µL
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {reagents.map((r) => (
                  <tr key={r.name} className={r.isWater && isOverflow ? 'bg-[#FFF1F2]' : ''}>
                    <td className="px-1.5 py-0.5 font-sans text-[10.5px] leading-tight text-[#0F172A]">
                      {r.name}{' '}
                      <span className="font-mono text-[9.5px] text-[#64748B]">({r.spec})</span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-1.5 py-0.5 text-right ${
                        r.isWater && isOverflow
                          ? 'font-semibold text-[#BE123C]'
                          : 'text-[#475569]'
                      }`}
                    >
                      {r.perRxn.toFixed(1)}
                    </td>
                    <td className="whitespace-nowrap px-1.5 py-0.5 text-right font-semibold text-[#0F172A]">
                      {r.total.toFixed(1)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-[#CBD5E1] bg-[#F8FAFC]">
                  <td className="px-1.5 py-1 font-sans text-[11px] font-semibold text-[#0F172A]">
                    Total Volume
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-right font-bold text-[#0F4C81]">
                    {totalPerRxn.toFixed(1)}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-right font-bold text-[#0F4C81]">
                    {totalMixVol.toFixed(1)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[#64748B]">
            <span>Synced to [Mg²⁺] &amp; [dNTP]</span>
            <span>{includeOverage ? '+10% overage' : 'exact N'}</span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={handleCopy}
        className={`mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
          copied
            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
            : 'border-[#CBD5E1] bg-white text-[#0F4C81] hover:border-[#0F4C81] hover:bg-[#0F4C81] hover:text-white'
        }`}
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Copied Lab Protocol (Markdown)
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Copy Lab Protocol (Markdown)
          </>
        )}
      </button>
    </div>
  );
};
