import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, X } from 'lucide-react';
import { cleanSequence, type ReactionConditions } from '../bio/thermo';
import { analyzePCR, type PCRAnalysis } from '../bio/structures';

interface BatchQCModalProps {
  open: boolean;
  conditions: ReactionConditions;
  onLoadPair: (name: string, forward: string, reverse: string) => void;
  onClose: () => void;
}

export const SAMPLE_BATCH_CSV = [
  'Name,Forward,Reverse',
  '16S-rRNA-Opt,CCTGAGTAGTCATGCGTCAG,GAACTCGATCACGTACCTGA',
  'ACTB-Control,TCAGATCGATGCTAGACCTG,CTAGTCGATCGTAGTCAGTC',
  'GAPDH-3pDimer,CAATGCTGACATGCTACGCA,AGTCCTGAAGTATGCGTAGC',
  'BRCA1-Hairpin,AGCGGCTAGTTAACTAGCCGCA,ACTGATGCAACTGTAGCATC',
  'TP53-DeltaTm,CCGAGTAGTCATGCGAGGGG,GAACTCGATCACGTACCTGG',
  'MYC-InternalDimer,CGCGCGAAAACATGCTTAGC,CGACTCTAGTCGGGGCCATC',
].join('\n');

interface ParsedPair {
  id: string;
  name: string;
  forward: string;
  reverse: string;
}

interface BatchResultRow extends ParsedPair {
  analysis: PCRAnalysis;
  worstDG: number;
}

type SortKey = 'name' | 'tm' | 'deltaTm' | 'worstDG' | 'health' | 'status';
type SortDir = 'asc' | 'desc';

function parseBatchCsv(raw: string): { pairs: ParsedPair[]; skipped: number } {
  const lines = raw.split(/\r?\n/);
  const pairs: ParsedPair[] = [];
  let skipped = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Support comma or tab separation and strip surrounding quotes
    const parts = trimmed.split(/[,\t]/).map((p) => p.trim().replace(/^["']|["']$/g, ''));
    if (parts.length < 3) {
      skipped++;
      continue;
    }

    const [name, rawFwd, rawRev] = parts;
    const fwd = cleanSequence(rawFwd);
    const rev = cleanSequence(rawRev);

    // Skip optional header row cleanly (e.g., "Name,Forward,Reverse")
    if (i === 0 && (fwd.length < 8 || rev.length < 8)) {
      continue;
    }

    if (fwd.length < 8 || rev.length < 8) {
      skipped++;
      continue;
    }

    pairs.push({
      id: `pair-${i}-${name}`,
      name: name || `Pair ${pairs.length + 1}`,
      forward: fwd,
      reverse: rev,
    });
  }

  return { pairs, skipped };
}

function statusRank(status: PCRAnalysis['status']): number {
  if (status === 'critical') return 0;
  if (status === 'warning') return 1;
  return 2;
}

export const BatchQCModal: React.FC<BatchQCModalProps> = ({
  open,
  conditions,
  onLoadPair,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const inputId = useId();

  const [csvText, setCsvText] = useState<string>(SAMPLE_BATCH_CSV);
  const [sortKey, setSortKey] = useState<SortKey>('health');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Native close event sync + Safari closedby fallback
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    if (!supportsClosedBy) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const { rows, elapsedMs, skipped, summary } = useMemo(() => {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const { pairs, skipped: skippedCount } = parseBatchCsv(csvText);

    const evaluated: BatchResultRow[] = pairs.map((pair) => {
      // Evaluate primers at pair-appropriate Ta so batch ΔTm / dimer / hairpin screening isn't skewed by an unrelated Ta slider
      const preliminary = analyzePCR(pair.forward, pair.reverse, '', conditions);
      const pairAnalysis = analyzePCR(pair.forward, pair.reverse, '', {
        ...conditions,
        annealingTemp: preliminary.recommendedTa,
      });
      const hpDG = pairAnalysis.worstHairpin ? pairAnalysis.worstHairpin.dG : 0;
      const worstDG = Math.min(pairAnalysis.worstDimer.dG, hpDG);
      return {
        ...pair,
        analysis: pairAnalysis,
        worstDG,
      };
    });

    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const optimalCount = evaluated.filter((r) => r.analysis.status === 'optimal').length;
    const warningCount = evaluated.filter((r) => r.analysis.status === 'warning').length;
    const criticalCount = evaluated.filter((r) => r.analysis.status === 'critical').length;

    return {
      rows: evaluated,
      elapsedMs: Number((t1 - t0).toFixed(1)),
      skipped: skippedCount,
      summary: { optimalCount, warningCount, criticalCount },
    };
  }, [csvText, conditions]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'tm':
          cmp =
            Math.min(a.analysis.forward.tm, a.analysis.reverse.tm) -
            Math.min(b.analysis.forward.tm, b.analysis.reverse.tm);
          break;
        case 'deltaTm':
          cmp = a.analysis.deltaTm - b.analysis.deltaTm;
          break;
        case 'worstDG':
          cmp = a.worstDG - b.worstDG;
          break;
        case 'health':
          cmp = a.analysis.healthScore - b.analysis.healthScore;
          break;
        case 'status':
          cmp = statusRank(a.analysis.status) - statusRank(b.analysis.status);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'health' || key === 'worstDG' || key === 'status' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-[#0F4C81]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-[#0F4C81]" aria-hidden="true" />
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="bio-dialog bio-dialog-wide"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
        <div className="flex items-baseline gap-2.5">
          <h1 id={titleId} className="text-sm font-semibold text-[#0F172A]">
            Batch Primer Screening (Batch QC)
          </h1>
          <span className="font-mono text-[10px] text-[#475569] tabular-nums">
            {rows.length} pair{rows.length === 1 ? '' : 's'} · {elapsedMs.toFixed(1)} ms
          </span>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close Batch QC modal"
          className="rounded-sm p-1 text-[#475569] transition hover:bg-[#F5F5F2] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="bio-scroller space-y-3.5 overflow-y-auto p-5">
        {/* CSV Input Controls */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={inputId}
              className="text-[11px] font-semibold tracking-wider text-[#64748B] uppercase"
            >
              Paste CSV (Name, Forward, Reverse)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvText(SAMPLE_BATCH_CSV)}
                className="rounded-md border border-[#0F4C81]/35 bg-[#F0F6FB] px-2.5 py-1 text-[11px] font-semibold text-[#0F4C81] transition hover:border-[#0F4C81] hover:bg-[#0F4C81] hover:text-white"
              >
                Load Sample 6-Pair Lab Panel
              </button>
              <button
                type="button"
                onClick={() => setCsvText('')}
                className="rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#475569] transition hover:bg-[#F5F5F2] hover:text-[#0F172A]"
              >
                Clear
              </button>
            </div>
          </div>

          <textarea
            id={inputId}
            autoFocus
            rows={4}
            spellCheck={false}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={'Name,Forward,Reverse\nACTB-F1,TCACCCACACTGTGCCCATC,CAGCGGAACCGCTCATTGCC'}
            className="bio-scroller w-full resize-y rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 font-mono text-[11px] leading-relaxed text-[#0F172A] placeholder-[#9CA3AF] focus:border-[#0F4C81] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0F4C81]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#475569] tabular-nums">
            <span>
              Evaluated at [Na⁺] {conditions.naConc} mM · [Mg²⁺] {conditions.mgConc.toFixed(1)} mM ·
              [dNTP] {conditions.dntpConc.toFixed(2)} mM (auto Ta per pair)
            </span>
            <div className="flex items-center gap-2.5">
              <span className="font-semibold text-[#047857]">{summary.optimalCount} Healthy</span>
              <span className="font-semibold text-[#B45309]">{summary.warningCount} Warning</span>
              <span className="font-semibold text-[#BE123C]">{summary.criticalCount} Critical</span>
              {skipped > 0 && <span className="text-[#64748B]">{skipped} skipped</span>}
            </div>
          </div>
        </div>

        {/* Sortable Results Table */}
        <div className="overflow-x-auto rounded-md border border-[#E2E8F0] bg-white">
          <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10px] tracking-wider text-[#64748B] uppercase">
                <th className="px-3 py-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    Pair {renderSortIcon('name')}
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('tm')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    Tm F/R {renderSortIcon('tm')}
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('deltaTm')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    ΔTm {renderSortIcon('deltaTm')}
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('worstDG')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    Worst ΔG {renderSortIcon('worstDG')}
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-2 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('health')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    Health {renderSortIcon('health')}
                  </button>
                </th>
                <th className="whitespace-nowrap px-2.5 py-2 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                  >
                    Status {renderSortIcon('status')}
                  </button>
                </th>
                <th className="px-3 py-2 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DE]">
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center font-sans text-xs text-[#64748B]">
                    No valid primer pairs found. Paste CSV lines formatted as{' '}
                    <code className="font-mono text-[#0F172A]">Name, Forward, Reverse</code> (≥ 8 nt
                    each).
                  </td>
                </tr>
              ) : (
                sortedRows.map((row) => {
                  const st = row.analysis.status;
                  const statusBadge =
                    st === 'optimal'
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                      : st === 'warning'
                        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
                        : 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]';
                  const statusText =
                    st === 'optimal' ? 'Healthy' : st === 'warning' ? 'Warning' : 'Critical';
                  const isDeltaHigh = row.analysis.deltaTm > 3.0;
                  const isDGDanger =
                    row.analysis.worstDimer.isCritical3Prime ||
                    (row.analysis.worstHairpin !== null && row.analysis.worstHairpin.dG <= -4.5);

                  return (
                    <tr key={row.id} className="transition hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2">
                        <div className="font-sans text-xs font-semibold text-[#0F172A]">
                          {row.name}
                        </div>
                        <div className="max-w-[170px] truncate text-[9.5px] text-[#64748B]">
                          {row.forward.length}nt / {row.reverse.length}nt
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right text-[#0F172A]">
                        <span className="text-[#0F4C81]">{row.analysis.forward.tm.toFixed(1)}</span>
                        <span className="mx-0.5 text-[#9CA3AF]">/</span>
                        <span className="text-[#E11D48]">{row.analysis.reverse.tm.toFixed(1)}</span>
                        °
                      </td>
                      <td
                        className={`whitespace-nowrap px-2.5 py-2 text-right font-semibold ${
                          isDeltaHigh ? 'text-[#BE123C]' : 'text-[#0F172A]'
                        }`}
                      >
                        {row.analysis.deltaTm.toFixed(1)}°C
                      </td>
                      <td
                        className={`whitespace-nowrap px-2.5 py-2 text-right font-semibold ${
                          isDGDanger
                            ? 'text-[#BE123C]'
                            : row.worstDG <= -5.0
                              ? 'text-[#B45309]'
                              : 'text-[#047857]'
                        }`}
                      >
                        {row.worstDG.toFixed(1)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold text-[#0F172A]">
                        {row.analysis.healthScore}
                        <span className="font-normal text-[#64748B]">/100</span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2">
                        <span
                          className={`inline-flex rounded-sm border px-1.5 py-0.5 font-sans text-[10px] font-semibold ${statusBadge}`}
                        >
                          {statusText}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadPair(row.name, row.forward, row.reverse);
                            dialogRef.current?.close();
                          }}
                          className="rounded-md border border-[#0F4C81]/35 bg-white px-2 py-1 font-sans text-[11px] font-semibold text-[#0F4C81] transition hover:border-[#0F4C81] hover:bg-[#0F4C81] hover:text-white"
                        >
                          Debug in IDE
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-3">
        <span className="font-mono text-[10px] text-[#64748B]">
          Deterministic SantaLucia (1998) · 100% client-side
        </span>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          className="rounded-md bg-[#0F4C81] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B3A63]"
        >
          Close
        </button>
      </div>
    </dialog>
  );
};
