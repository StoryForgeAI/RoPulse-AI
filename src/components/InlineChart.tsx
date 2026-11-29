"use client";

import { useId } from "react";

export type ChartSpec = {
  type: "retention" | "ctr" | "comparison";
  title?: string;
  unit?: string;
  points?: Array<{ label: string; value: number }>;
  before?: number;
  after?: number;
  note?: string;
};

function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Lightweight SVG chart for structured ```chart blocks in AI responses. */
export function InlineChart({ spec }: { spec: ChartSpec }) {
  const id = useId().replace(/:/g, "");
  const title = spec.title || (spec.type === "comparison" ? "Before vs. After" : "Metric trend");
  const unit = spec.unit || "";

  if (spec.type === "comparison") {
    const before = validNumber(spec.before) ? spec.before : null;
    const after = validNumber(spec.after) ? spec.after : null;
    if (before === null || after === null) {
      return <div className="md-chart-unavailable">Chart unavailable — no real Before / After values were returned.</div>;
    }
    const max = Math.max(Math.abs(before), Math.abs(after), 1);
    return (
      <figure className="md-chart">
        <figcaption>{title}</figcaption>
        <svg viewBox="0 0 600 180" role="img" aria-label={`${title}: before ${before}${unit}, after ${after}${unit}`}>
          <defs>
            <linearGradient id={`bar-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3FD8E8" />
              <stop offset="100%" stopColor="#5B8CFF" />
            </linearGradient>
          </defs>
          {[36, 76, 116].map((y) => <line key={y} x1="48" y1={y} x2="576" y2={y} stroke="#232736" strokeWidth="1" />)}
          <rect x="150" y={136 - (before / max) * 100} width="120" height={(before / max) * 100} rx="8" fill="#394052" />
          <rect x="330" y={136 - (after / max) * 100} width="120" height={(after / max) * 100} rx="8" fill={`url(#bar-${id})`} />
          <text x="210" y="160" textAnchor="middle" className="md-chart-label">Before</text>
          <text x="390" y="160" textAnchor="middle" className="md-chart-label">After</text>
          <text x="210" y={128 - (before / max) * 100} textAnchor="middle" className="md-chart-value">{before}{unit}</text>
          <text x="390" y={128 - (after / max) * 100} textAnchor="middle" className="md-chart-value">{after}{unit}</text>
        </svg>
        {spec.note && <p>{spec.note}</p>}
      </figure>
    );
  }

  const points = (spec.points ?? []).filter((point) => point && validNumber(point.value));
  if (points.length < 2) {
    return <div className="md-chart-unavailable">Chart unavailable — no real numeric series was returned.</div>;
  }

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const low = min - span * 0.15;
  const high = max + span * 0.15;
  const x = (index: number) => 48 + (index / (points.length - 1)) * 528;
  const y = (value: number) => 136 - ((value - low) / (high - low)) * 100;
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)} 136 L48 136 Z`;
  const step = Math.max(1, Math.ceil(points.length / 6));

  return (
    <figure className="md-chart">
      <figcaption>{title}</figcaption>
      <svg viewBox="0 0 600 180" role="img" aria-label={`${title} trend chart`}>
        <defs>
          <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#5B8CFF" />
            <stop offset="55%" stopColor="#3FD8E8" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
          <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3FD8E8" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#3FD8E8" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[36, 76, 116].map((gridY) => <line key={gridY} x1="48" y1={gridY} x2="576" y2={gridY} stroke="#232736" strokeWidth="1" />)}
        <path d={area} fill={`url(#area-${id})`} />
        <path d={line} fill="none" stroke={`url(#line-${id})`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((point, index) => (
          index % step === 0 || index === points.length - 1 ? (
            <text key={`${point.label}-${index}`} x={x(index)} y="160" textAnchor="middle" className="md-chart-label">{point.label}</text>
          ) : null
        ))}
        <circle cx={x(points.length - 1)} cy={y(points[points.length - 1].value)} r="4" fill="#34D399" stroke="#11131C" strokeWidth="2" />
      </svg>
      {spec.note && <p>{spec.note}</p>}
    </figure>
  );
}
