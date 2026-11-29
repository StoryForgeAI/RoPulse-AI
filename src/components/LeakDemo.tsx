"use client";

import { CopyButton } from "@/components/CopyButton";

const fixPrompt =
  "RoPulse AI fix prompt — Claude / Ropilot ready\nRead-only analytics: retention falls to 38% at tutorial step 3 (Day 1 → Day 7).\nTask: explain the likely cause and suggest 3 first-60-second changes.\nThen track Before vs. After daily, up to Day 30.\nRules: ToS-safe analytics only. No bots or engagement manipulation.";

/** Single-focus analytics card: one curve, one insight, one compact Before/After badge. */
export function LeakDemo() {
  return (
    <div className="leak-demo" id="leak-demo">
      <div className="leak-demo-bar">
        <span className="demo-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="demo-title">Sample leak diagnosis</span>
        <span className="demo-badge">Read-only</span>
      </div>

      <div className="demo-card">
        <div className="demo-metric">
          <div className="demo-metric-head">
            <span className="demo-kicker">Early retention · Day 1 → Day 7</span>
            <span className="demo-metric-value">
              38<span>%</span>
            </span>
          </div>

          <svg className="demo-curve" viewBox="0 0 420 130" preserveAspectRatio="none" role="img" aria-label="Retention curve dropping sharply in the first week">
            <defs>
              <linearGradient id="demoArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3FD8E8" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#3FD8E8" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="demoLine" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#5B8CFF" />
                <stop offset="55%" stopColor="#3FD8E8" />
                <stop offset="100%" stopColor="#34D399" />
              </linearGradient>
            </defs>
            <path d="M0 34 C50 36 78 42 112 58 C146 74 168 92 214 96 C268 100 330 94 420 88 L420 130 L0 130 Z" fill="url(#demoArea)" />
            <path d="M0 34 C50 36 78 42 112 58 C146 74 168 92 214 96 C268 100 330 94 420 88" fill="none" stroke="url(#demoLine)" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="112" cy="58" r="4.5" fill="#3FD8E8" stroke="#11131C" strokeWidth="2" />
            <circle cx="112" cy="58" r="9" fill="#3FD8E8" fillOpacity="0.12" />
          </svg>

          <div className="demo-curve-labels" aria-hidden="true">
            <span>Day 1</span>
            <span>Day 7</span>
            <span>Day 14</span>
            <span>Day 30</span>
          </div>

          <p className="demo-insight">
            Players drop off at tutorial step 3 — about 58% never reach the first objective.
          </p>
        </div>

        <div className="demo-side">
          <div className="demo-before-after">
            <span className="demo-side-label">Before / After</span>
            <strong>
              38% <span>→</span> 58%
            </strong>
            <span className="demo-delta">+20 pts · up to Day 30</span>
          </div>

          <CopyButton
            text={fixPrompt}
            label="Copy fix prompt"
            copiedLabel="Copied"
            message="Prompt copied — paste it into Claude or Ropilot."
            className="btn btn-secondary demo-copy"
          />
          <p className="demo-footnote">Claude / Ropilot ready · read-only analytics</p>
        </div>
      </div>
    </div>
  );
}
