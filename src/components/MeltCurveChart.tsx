import React, { useRef, useState } from 'react';
import { evaluateDuplexFraction } from '../bio/thermo';
import type { PCRAnalysis } from '../bio/structures';

interface MeltCurveChartProps {
  analysis: PCRAnalysis;
  onAnnealingTempChange: (ta: number) => void;
}

const MIN_T = 40;
const MAX_T = 90;
const TA_MIN = 45;
const TA_MAX = 72;

export const MeltCurveChart: React.FC<MeltCurveChartProps> = ({
  analysis,
  onAnnealingTempChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const width = 460;
  const height = 212;
  const pad = { top: 20, right: 16, bottom: 28, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const tempToX = (t: number) => pad.left + ((t - MIN_T) / (MAX_T - MIN_T)) * plotW;
  const fracToY = (f: number) => pad.top + (1 - f) * plotH;

  const buildPath = (points: { temp: number; fractionDs: number }[]) =>
    points
      .map(
        (pt, i) =>
          `${i === 0 ? 'M' : 'L'} ${tempToX(pt.temp).toFixed(1)} ${fracToY(pt.fractionDs).toFixed(1)}`
      )
      .join(' ');

  const fwdPath = buildPath(analysis.forward.meltCurve);
  const revPath = buildPath(analysis.reverse.meltCurve);

  const ta = analysis.conditions.annealingTemp;
  const taX = tempToX(ta);
  const fwdTmX = tempToX(Math.max(MIN_T, Math.min(MAX_T, analysis.forward.tm)));
  const revTmX = tempToX(Math.max(MIN_T, Math.min(MAX_T, analysis.reverse.tm)));

  const fwdAtTa = evaluateDuplexFraction(analysis.forward.tm, analysis.forward.dH, ta);
  const revAtTa = evaluateDuplexFraction(analysis.reverse.tm, analysis.reverse.dH, ta);

  const updateFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * width;
    const rawTemp = MIN_T + ((relX - pad.left) / plotW) * (MAX_T - MIN_T);
    const clamped = Math.max(TA_MIN, Math.min(TA_MAX, Math.round(rawTemp * 2) / 2));
    onAnnealingTempChange(clamped);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const xTicks = [40, 50, 60, 70, 80, 90];
  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const tmGapHigh = analysis.deltaTm > 3.0;

  return (
    <div className="focal-card flex flex-col rounded-md border border-[#E2E8F0] bg-white p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
        <h2 className="text-[11px] font-semibold tracking-wider text-[#475569] uppercase">
          Two-State Melting Curves
        </h2>

        <div className="flex items-center gap-3 font-mono text-[10.5px] whitespace-nowrap tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0F4C81]">
            <span className="h-0.5 w-3 bg-[#0F4C81]" />
            Fwd ({Math.round(fwdAtTa * 100)}%)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-[#E11D48]">
            <span className="h-0.5 w-3 bg-[#E11D48]" />
            Rev ({Math.round(revAtTa * 100)}%)
          </span>
          <span className="inline-flex items-center gap-1 text-[#475569]">
            <span className="h-2.5 w-0.5 border-l border-dashed border-[#0F172A]" />
            Drag Ta
          </span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-md bg-[#F8FAFC]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className={`h-auto w-full touch-none select-none ${
            dragging ? 'cursor-grabbing' : 'cursor-ew-resize'
          }`}
          role="img"
          aria-label="Primer melting curves from 40 to 90 degrees Celsius with draggable annealing temperature line"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Plot background */}
          <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="#FFFFFF" />

          {/* Shaded ΔTm gap band */}
          {Math.abs(fwdTmX - revTmX) > 2 && (
            <rect
              x={Math.min(fwdTmX, revTmX)}
              y={pad.top}
              width={Math.abs(fwdTmX - revTmX)}
              height={plotH}
              fill={tmGapHigh ? '#BE123C' : '#0F4C81'}
              fillOpacity={tmGapHigh ? 0.09 : 0.06}
            />
          )}

          {/* Horizontal Hairline Grid & Y-axis labels */}
          {yTicks.map((yt) => {
            const y = fracToY(yt);
            const isHalf = yt === 0.5;
            return (
              <g key={yt}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke={isHalf ? '#94A3B8' : '#E2E8F0'}
                  strokeDasharray={isHalf ? '4 3' : undefined}
                  strokeWidth={isHalf ? 1 : 0.8}
                />
                <text
                  x={pad.left - 7}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#475569] font-mono text-[9.5px]"
                >
                  {Math.round(yt * 100)}%
                </text>
              </g>
            );
          })}

          {/* Vertical Hairline Grid & X-axis labels */}
          {xTicks.map((xt) => {
            const x = tempToX(xt);
            return (
              <g key={xt}>
                <line
                  x1={x}
                  y1={pad.top}
                  x2={x}
                  y2={pad.top + plotH}
                  stroke="#E2E8F0"
                  strokeWidth="0.8"
                />
                <text
                  x={x}
                  y={height - 9}
                  textAnchor="middle"
                  className="fill-[#475569] font-mono text-[9.5px]"
                >
                  {xt}°C
                </text>
              </g>
            );
          })}

          {/* Crisp Plot Frame */}
          <rect
            x={pad.left}
            y={pad.top}
            width={plotW}
            height={plotH}
            fill="none"
            stroke="#CBD5E1"
            strokeWidth="1"
          />

          {/* 50% Tm label */}
          <text
            x={width - pad.right - 5}
            y={fracToY(0.5) - 4}
            textAnchor="end"
            className="fill-[#6B7280] font-mono text-[8.5px]"
          >
            50% duplex (Tm)
          </text>

          {/* Forward Melt Curve — Cobalt Blue */}
          <path
            d={fwdPath}
            fill="none"
            stroke="#0F4C81"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Reverse Melt Curve — Coral Rose */}
          <path
            d={revPath}
            fill="none"
            stroke="#E11D48"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Tm Markers at 50% */}
          <circle
            cx={fwdTmX}
            cy={fracToY(0.5)}
            r="3.3"
            fill="#0F4C81"
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          <circle
            cx={revTmX}
            cy={fracToY(0.5)}
            r="3.3"
            fill="#E11D48"
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />

          {/* Draggable Annealing Temp (Ta) vertical dashed line */}
          <line
            x1={taX}
            y1={pad.top}
            x2={taX}
            y2={pad.top + plotH}
            stroke="#141619"
            strokeWidth="1.4"
            strokeDasharray="3.5 3"
          />

          {/* Intersection dots at Ta */}
          <circle
            cx={taX}
            cy={fracToY(fwdAtTa)}
            r="3.8"
            fill="#0F4C81"
            stroke="#FFFFFF"
            strokeWidth="1.4"
          />
          <circle
            cx={taX}
            cy={fracToY(revAtTa)}
            r="3.8"
            fill="#E11D48"
            stroke="#FFFFFF"
            strokeWidth="1.4"
          />

          {/* Ta draggable handle tag */}
          <g
            transform={`translate(${Math.max(
              pad.left + 28,
              Math.min(width - pad.right - 28, taX)
            )}, ${pad.top - 2})`}
          >
            <rect x="-27" y="-14" width="54" height="15" rx="3" fill="#0F4C81" />
            <text
              x="0"
              y="-3.5"
              textAnchor="middle"
              className="fill-white font-mono text-[9.5px] font-semibold"
            >
              Ta {ta.toFixed(1)}°
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
};
