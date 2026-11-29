"use client";

import { useState } from "react";
import { CopyButton } from "@/components/CopyButton";

type Scenario = {
  id: string;
  tab: string;
  window: string;
  title: string;
  finding: string;
  before: number;
  after: number;
  delta: string;
  signal: string;
  prompt: string;
};

const scenarios: Scenario[] = [
  {
    id: "tutorial",
    tab: "Tutorial exit",
    window: "Day 1 → Day 7",
    title: "Players quit at step 3 of the tutorial",
    finding: "58% of new players never reach the first objective. The drop starts at the 90-second mark.",
    before: 38,
    after: 58,
    delta: "+20 pts",
    signal: "Tutorial completion",
    prompt: `Claude / Ropilot fix prompt — RoPulse AI (read-only analytics)

Window: Day 1 → Day 7 (tracking runs up to Day 30, depending on plan)
Finding: ${"58%"} of new players quit at tutorial step 3, around 90 seconds.
Before: 38% reach the first objective. Target After: 58%.

Task:
1. Identify the 3 most likely causes of this early drop-off.
2. Propose 3 concrete changes to the first 60 seconds (UI, pacing, reward).
3. Write a short 2-line changelog note for the game.

Rules: read-only diagnosis only. No bots, no scripts, no engagement manipulation. Keep it Roblox ToS-safe.`,
  },
  {
    id: "ads",
    tab: "Ad traffic mismatch",
    window: "Day 7 → Day 14",
    title: "Paid traffic bounces on the spawn island",
    finding: "Ad campaigns bring clicks, but 71% leave before interacting with the main lobby.",
    before: 42,
    after: 61,
    delta: "+19 pts",
    signal: "Ad click → lobby entry",
    prompt: `Claude / Ropilot fix prompt — RoPulse AI (read-only analytics)

Window: Day 7 → Day 14 (tracking runs up to Day 30, depending on plan)
Finding: ad click-through is healthy, but 71% of paid visitors bounce on the spawn island.
Before: 42% reach the main lobby. Target After: 61%.

Task:
1. Explain the likely mismatch between ad creative and the first in-game experience.
2. Suggest 3 fixes: creative alignment, spawn flow, and first-action clarity.
3. Give 3 metrics to watch over the next 7 days.

Rules: read-only diagnosis only. No bots, no scripts, no engagement manipulation. Keep it Roblox ToS-safe.`,
  },
  {
    id: "return",
    tab: "Return visits",
    window: "Day 14 → Day 30",
    title: "Returning players lose the daily quest loop",
    finding: "Day-14 retention holds, but session length drops sharply when daily quests finish early.",
    before: 31,
    after: 52,
    delta: "+21 pts",
    signal: "Day-14 returning players",
    prompt: `Claude / Ropilot fix prompt — RoPulse AI (read-only analytics)

Window: Day 14 → Day 30 (full 30-day tracking on Pro / Studio)
Finding: returning players finish daily quests quickly, then leave; session length falls.
Before: 31% return on Day 30. Target After: 52%.

Task:
1. Diagnose why the daily loop runs out of content.
2. Propose 3 lightweight retention changes with clear trade-offs.
3. Describe a Before vs. After check for Day 30.

Rules: read-only diagnosis only. No bots, no scripts, no engagement manipulation. Keep it Roblox ToS-safe.`,
  },
];

/** Interactive hero demo: pick a sample leak, see the diagnosis and copy the fix prompt. */
export function LeakDemo() {
  const [activeId, setActiveId] = useState(scenarios[0].id);
  const active = scenarios.find((scenario) => scenario.id === activeId) ?? scenarios[0];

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

      <div className="demo-scenarios" role="group" aria-label="Choose a sample leak">
        {scenarios.map((scenario) => (
          <button
            className={`demo-tab${scenario.id === active.id ? " is-active" : ""}`}
            type="button"
            key={scenario.id}
            aria-pressed={scenario.id === active.id}
            onClick={() => setActiveId(scenario.id)}
          >
            {scenario.tab}
          </button>
        ))}
      </div>

      <div className="demo-body">
        <div className="demo-diagnosis">
          <div className="demo-window">
            <span>Diagnosis window</span>
            <strong>{active.window}</strong>
          </div>
          <h3>{active.title}</h3>
          <p>{active.finding}</p>

          <div className="before-after" aria-label={`${active.signal}: Before ${active.before}%, After target ${active.after}%`}>
            <div className="compare-row">
              <span className="compare-label">Before</span>
              <div className="compare-track">
                <div className="compare-fill compare-fill--before" style={{ width: `${active.before}%` }} />
              </div>
              <strong>{active.before}%</strong>
            </div>
            <div className="compare-row">
              <span className="compare-label">After</span>
              <div className="compare-track">
                <div className="compare-fill compare-fill--after" style={{ width: `${active.after}%` }} />
              </div>
              <strong>{active.after}%</strong>
            </div>
            <div className="compare-foot">
              <span>{active.signal}</span>
              <span className="compare-delta">{active.delta} target</span>
            </div>
          </div>
        </div>

        <div className="demo-prompt">
          <div className="prompt-head">
            <span>Fix prompt · Claude / Ropilot ready</span>
            <CopyButton
              text={active.prompt}
              label="Copy prompt"
              copiedLabel="Copied"
              message="Prompt copied — paste it into Claude or Ropilot."
              className="prompt-copy"
            />
          </div>
          <pre>{active.prompt}</pre>
          <p className="prompt-note">Track the result daily, up to Day 30, then compare Before vs. After.</p>
        </div>
      </div>
    </div>
  );
}
