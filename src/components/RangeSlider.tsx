import React, { useId } from 'react';

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  sublabel?: string;
  onChange: (value: number) => void;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  sublabel,
  onChange,
}) => {
  const id = useId();
  const formatted = step < 1 ? value.toFixed(1) : value.toFixed(0);

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[12px] font-medium text-[#0F172A]">
          {label}
          {sublabel && (
            <span className="ml-1.5 font-mono text-[10.5px] font-normal text-[#475569] tabular-nums">
              {sublabel}
            </span>
          )}
        </label>
        <span className="shrink-0 whitespace-nowrap font-mono text-[11.5px] font-semibold text-[#0F4C81] tabular-nums">
          {formatted} {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={`${formatted} ${unit}`}
        className="bio-slider"
        style={
          {
            '--attr-min': String(min),
            '--attr-max': String(max),
            '--control-value': String(value),
          } as React.CSSProperties
        }
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
      <div className="flex justify-between font-mono text-[10px] text-[#64748B] tabular-nums">
        <span>
          {min} {unit}
        </span>
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  );
};
