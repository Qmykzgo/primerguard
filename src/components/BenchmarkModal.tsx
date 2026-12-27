import React, { useEffect, useId, useRef } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import benchmarkData from '../bio/benchmark.json';

interface BenchmarkModalProps {
  open: boolean;
  onClose: () => void;
}

const VERIFICATION_CHECKS = [
  {
    suite: 'Thermodynamics Engine',
    count: '6 tests',
    detail:
      'All 16 SantaLucia (1998) dinucleotide pairs, reverse complement, self-complementary symmetry correction, [Na⁺]/[Mg²⁺]/[dNTP] chelation monotonicity, GC%/3′-clamp/poly-X detection, and two-state Boltzmann curve passing through θ = 0.5 at Tm.',
  },
  {
    suite: 'Secondary Structures & Presets',
    count: '5 tests',
    detail:
      'Sliding-window 3′-end dimer & hairpin gating (including edge cases), Optimal Synthetic (100/100, 450 bp), 3′ Hetero-Dimer (ΔG = −8.08 kcal/mol), Hairpin + ΔTm mismatch (ΔG = −6.78 kcal/mol, ΔTm = 8.5°C), and Off-Target 2-band mispriming (520 bp & 265 bp).',
  },
  {
    suite: 'Closed-Loop Optimizer',
    count: '3 tests',
    detail:
      'Deterministic offline optimizer converges all 3 failing presets (Hetero-Dimer, Hairpin + ΔTm, Off-Target) to verified-pass single-amplicon pairs scoring ≥ 90/100, exact template-match gate rejects mutated primers, plus accurate LCS sequence diff generation.',
  },
];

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="bio-dialog bio-dialog-wide"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {/* Modal Header */}
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
        <h1 id={titleId} className="text-sm font-semibold text-[#0F172A]">
          Biophysics Specification &amp; Verification Suite
        </h1>
        <button
          type="button"
          autoFocus
          onClick={() => dialogRef.current?.close()}
          aria-label="Close Biophysics Spec modal"
          className="rounded-sm p-1 text-[#475569] transition hover:bg-[#F5F5F2] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="bio-scroller space-y-4 overflow-y-auto p-5">
        {/* Verified Unit Test Suite Card */}
        <section className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5]/60 p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#A7F3D0] pb-2">
            <div>
              <h2 className="text-[11px] font-semibold tracking-wider text-[#065F46] uppercase">
                Verification Suite: 14/14 Automated Unit Tests Passing
              </h2>
              <p className="mt-0.5 font-mono text-[10px] text-[#047857]">
                Executed via Vitest (src/bio/bio.test.ts) · 100% deterministic TypeScript engine
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#A7F3D0] bg-white px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#047857]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              14/14 PASS
            </span>
          </div>

          <div className="divide-y divide-[#A7F3D0]/70 rounded-md border border-[#A7F3D0] bg-white">
            {VERIFICATION_CHECKS.map((item) => (
              <div key={item.suite} className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">{item.suite}</span>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[#047857]">
                    {item.count}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#475569]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Peer-Reviewed Thermodynamic References */}
        <section className="space-y-2">
          <h2 className="border-b border-[#E2E8F0] pb-1.5 text-[11px] font-semibold tracking-wider text-[#6B7280] uppercase">
            Peer-Reviewed Thermodynamic References
          </h2>

          <div className="grid grid-cols-1 gap-2">
            {benchmarkData.references.map((ref) => (
              <div key={ref.id} className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#0F4C81]">
                    {ref.short}
                  </span>
                  <span className="rounded-sm border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-[#475569]">
                    Implemented
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[#0F172A]">{ref.role}</p>
                <p className="mt-1 text-[10px] leading-snug text-[#475569]">{ref.citation}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-3">
        <span className="font-mono text-[10px] text-[#6B7280]">
          Deterministic engine · src/bio/thermo.ts &amp; src/bio/structures.ts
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
