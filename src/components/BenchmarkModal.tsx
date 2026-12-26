import React, { useEffect, useId, useRef } from 'react';
import { CheckCircle2, Clock, X } from 'lucide-react';
import benchmarkData from '../bio/benchmark.json';

interface BenchmarkModalProps {
  open: boolean;
  onClose: () => void;
}

interface MetricEntry {
  label: string;
  unit: string;
  r2: number | null;
  mae: number | null;
  rmse: number | null;
  target: string;
}

export const BenchmarkModal: React.FC<BenchmarkModalProps> = ({ open, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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

  const isPending = benchmarkData.status === 'pending';
  const metricList: MetricEntry[] = [
    benchmarkData.metrics.tm,
    benchmarkData.metrics.heteroDimerDG,
    benchmarkData.metrics.hairpinDG,
  ];

  const fmtVal = (v: number | null, decimals: number, suffix = '') =>
    v === null ? 'Pending' : `${v.toFixed(decimals)}${suffix}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="bio-dialog bio-dialog-wide"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Modal Header */}
      <div className="flex items-center justify-between border-b border-[#E4E4DE] px-5 py-3.5">
        <h1 id={titleId} className="text-sm font-semibold text-[#141619]">
          Thermodynamic Model Validation vs Primer3
        </h1>
        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label="Close validation modal"
          className="rounded-sm p-1 text-[#5C636E] transition hover:bg-[#F5F5F2] hover:text-[#141619]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="bio-scroller space-y-4 overflow-y-auto p-5">
        {/* Structured Benchmark Card */}
        <section className="rounded-md border border-[#E4E4DE] bg-[#FAFAF8] p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4DE] pb-2">
            <div>
              <h2 className="text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
                Primer3-py Benchmark Suite (N = {benchmarkData.sampleSize})
              </h2>
              <p className="mt-0.5 font-mono text-[10px] text-[#5C636E]">
                Reference: {benchmarkData.referenceEngine}
              </p>
            </div>

            {isPending ? (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#B45309]">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {benchmarkData.statusLabel}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#047857]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Validated ({benchmarkData.lastRunAt})
              </span>
            )}
          </div>

          <p className="mb-3 text-[11.5px] leading-relaxed text-[#5C636E]">
            {benchmarkData.datasetDescription}.
          </p>

          {/* Metrics Table */}
          <div className="overflow-x-auto rounded-md border border-[#E4E4DE] bg-white">
            <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
              <thead>
                <tr className="border-b border-[#E4E4DE] bg-[#FAFAF8] text-[10px] tracking-wider text-[#6B7280] uppercase">
                  <th className="px-3 py-2 font-semibold">Metric</th>
                  <th className="px-3 py-2 text-right font-semibold">R²</th>
                  <th className="px-3 py-2 text-right font-semibold">MAE</th>
                  <th className="px-3 py-2 text-right font-semibold">RMSE</th>
                  <th className="px-3 py-2 text-right font-semibold">Target Gate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4DE]">
                {metricList.map((m) => (
                  <tr key={m.label}>
                    <td className="px-3 py-2 font-sans text-xs font-medium text-[#141619]">
                      {m.label}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        m.r2 === null ? 'text-[#B45309]' : 'font-semibold text-[#047857]'
                      }`}
                    >
                      {fmtVal(m.r2, 4)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        m.mae === null ? 'text-[#B45309]' : 'font-semibold text-[#0F4C81]'
                      }`}
                    >
                      {fmtVal(m.mae, 2, ` ${m.unit}`)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        m.rmse === null ? 'text-[#B45309]' : 'font-semibold text-[#0F4C81]'
                      }`}
                    >
                      {fmtVal(m.rmse, 2, ` ${m.unit}`)}
                    </td>
                    <td className="px-3 py-2 text-right text-[10px] text-[#5C636E]">{m.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isPending && (
            <div className="mt-3 rounded-md border border-dashed border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#92400E]">
              <strong className="font-semibold text-[#B45309]">Ready for Colab drop-in:</strong>{' '}
              Update <code className="font-mono text-[#141619]">src/bio/benchmark.json</code> with
              real <code className="font-mono text-[#141619]">primer3-py</code> N=500 R², MAE, and
              RMSE values and set{' '}
              <code className="font-mono text-[#141619]">&quot;status&quot;: &quot;validated&quot;</code>.
            </div>
          )}
        </section>

        {/* Peer-Reviewed Thermodynamic References */}
        <section className="space-y-2">
          <h2 className="border-b border-[#E4E4DE] pb-1.5 text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
            Biophysical Model References
          </h2>

          <div className="grid grid-cols-1 gap-2">
            {benchmarkData.references.map((ref) => (
              <div
                key={ref.id}
                className="rounded-md border border-[#E4E4DE] bg-[#FAFAF8] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#0F4C81]">
                    {ref.short}
                  </span>
                  <span className="rounded-sm border border-[#E4E4DE] bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-[#5C636E]">
                    Deterministic
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[#141619]">{ref.role}</p>
                <p className="mt-1 text-[10px] leading-snug text-[#5C636E]">{ref.citation}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-[#E4E4DE] px-5 py-3">
        <span className="font-mono text-[10px] text-[#6B7280]">
          Loaded from src/bio/benchmark.json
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
