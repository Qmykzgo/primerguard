import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { PCRAnalysis } from '../bio/structures';

interface ThermocyclerProtocolProps {
  analysis: PCRAnalysis;
  onSyncTa?: (ta: number) => void;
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

  const buildMarkdownProtocol = (): string => {
    const cond = analysis.conditions;
    const freeMg = Math.max(0, cond.mgConc - cond.dntpConc).toFixed(2);
    return [
      `## PrimerGuard PCR Thermocycler Protocol`,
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
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col rounded-md border border-[#E4E4DE] bg-white p-3">
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#E4E4DE] pb-1.5">
        <h2 className="truncate text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
          PCR Protocol
        </h2>
        <span className="shrink-0 whitespace-nowrap font-mono text-[10px] font-medium text-[#0F4C81] tabular-nums">
          {cycles}× (30–35)
        </span>
      </div>

      {/* Compact Clinical Cycling Table */}
      <div className="overflow-hidden rounded-md border border-[#E4E4DE] bg-white">
        <table className="w-full border-collapse text-left font-mono text-[10.5px] tabular-nums">
          <thead>
            <tr className="border-b border-[#E4E4DE] bg-[#FAFAF8] text-[9.5px] tracking-wider text-[#6B7280] uppercase">
              <th className="px-2 py-1.5 font-semibold">Step</th>
              <th className="whitespace-nowrap px-1.5 py-1.5 text-right font-semibold">Temp</th>
              <th className="whitespace-nowrap px-1.5 py-1.5 text-right font-semibold">Time</th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">Cyc</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E4DE]">
            <tr>
              <td className="px-2 py-1 text-[#5C636E]">Init. Denat.</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#141619]">95.0°C</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#5C636E]">3 min</td>
              <td className="whitespace-nowrap px-2 py-1 text-right text-[#6B7280]">1×</td>
            </tr>
            <tr className="bg-[#FAFAF8]">
              <td className="border-l-2 border-[#0F4C81] px-2 py-1 text-[#141619]">Denaturation</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#141619]">95.0°C</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#5C636E]">30 s</td>
              <td
                rowSpan={3}
                className="whitespace-nowrap border-l border-[#E4E4DE] bg-white px-2 py-1 text-right align-middle font-bold text-[#0F4C81]"
              >
                {cycles}×
              </td>
            </tr>
            <tr className="bg-[#FAFAF8]">
              <td className="border-l-2 border-[#0F4C81] px-2 py-1 text-[#141619]">
                <span className="inline-flex items-center gap-1">
                  Annealing
                  {taDiffers && onSyncTa && (
                    <button
                      type="button"
                      onClick={() => onSyncTa(optimalTa)}
                      title={`Apply ${optimalTa.toFixed(1)}°C to Annealing Temp slider`}
                      className="rounded-sm border border-[#0F4C81]/30 bg-[#F0F6FB] px-1 py-0.2 text-[9px] font-semibold text-[#0F4C81] hover:bg-[#0F4C81] hover:text-white"
                    >
                      Sync
                    </button>
                  )}
                </span>
              </td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right font-semibold text-[#0F4C81]">
                {optimalTa.toFixed(1)}°C
              </td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#5C636E]">30 s</td>
            </tr>
            <tr className="bg-[#FAFAF8]">
              <td className="border-l-2 border-[#0F4C81] px-2 py-1 text-[#141619]">Extension</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#141619]">72.0°C</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right font-semibold text-[#141619]">
                {formatDuration(extensionSec)}
              </td>
            </tr>
            <tr>
              <td className="px-2 py-1 text-[#5C636E]">Final Ext.</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#141619]">72.0°C</td>
              <td className="whitespace-nowrap px-1.5 py-1 text-right text-[#5C636E]">5 min</td>
              <td className="whitespace-nowrap px-2 py-1 text-right text-[#6B7280]">1×</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono text-[9.5px] text-[#6B7280]">
        <span>
          Ta = min(Tm)−3°C · {ampliconLength > 0 ? `${ampliconLength}bp` : 'min 30s'}
        </span>
        <span>Hold 4°C ∞</span>
      </div>

      <button
        type="button"
        onClick={handleCopy}
        className={`mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
          copied
            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
            : 'border-[#0F4C81]/35 bg-white text-[#0F4C81] hover:border-[#0F4C81] hover:bg-[#0F4C81] hover:text-white'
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
