import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { LeakDemo } from "@/components/LeakDemo";
import { Pricing } from "@/components/Pricing";
import { NON_AFFILIATION } from "@/lib/site";

const sparkBars = [38, 41, 39, 44, 46, 43, 48, 50, 49, 53, 55, 54, 57, 58];

const simpleSteps = [
  {
    number: "1",
    title: "Spot the Leak",
    text: "See exactly where players drop off — by day, by source, by experience.",
  },
  {
    number: "2",
    title: "Copy the Fix Prompt",
    text: "Grab a ready-made prompt for Claude or Ropilot. No prompt engineering needed.",
  },
  {
    number: "3",
    title: "Track Up to 30 Days",
    text: "Watch Before vs. After daily, for 7, 14, or up to 30 days depending on plan.",
  },
];

const howSteps = [
  {
    number: "01",
    title: "Connect Roblox — read-only",
    text: "Choose a personal account or a Roblox Group. We only read analytics, ad campaigns, monetization, and thumbnail impressions.",
  },
  {
    number: "02",
    title: "Pick a leak, copy the prompt",
    text: "RoPulse AI explains the drop-off in plain English and gives you a copyable fix prompt for Claude or Ropilot.",
  },
  {
    number: "03",
    title: "Compare Before vs. After",
    text: "Track daily up to Day 30 and watch the numbers move. No bots, no manipulation — just better decisions.",
  },
];

export default function HomePage() {
  const samplePrompt =
    "Claude / Ropilot fix prompt — RoPulse AI\nWindow: Day 1 → Day 30 (Before vs. After)\nFinding: 58% of new players quit at tutorial step 3.\nTask: identify likely causes, propose 3 concrete first-60-second changes, and list 3 metrics to watch.\nRules: read-only diagnosis. ToS-safe. No bots or engagement manipulation.";

  return (
    <main>
      {/* ---------------- HERO ---------------- */}
      <section className="section hero-section">
        <div className="container hero-grid">
          <div className="hero-copy reveal">
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              Read-only Roblox analytics · ToS-safe
            </span>
            <h1 className="hero-title">
              Stop guessing why your Roblox game <span className="text-gradient wave">drops players.</span>
            </h1>
            <p className="hero-sub">
              RoPulse AI spots the leak, hands you a ready-to-copy AI fix prompt, and tracks Before vs. After
              every single day — up to 30 days, depending on your plan.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-lg" href="/login">
                <svg className="btn-icon" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 2.4 17.3 6.6v6.8L10 17.6 2.7 13.4V6.6L10 2.4Zm0 2.9L5.1 8.1v3.8L10 14.7l4.9-2.8V8.1L10 5.3Z" />
                </svg>
                Sign in with Roblox
              </Link>
              <Link className="btn btn-secondary btn-lg" href="#day-1-30">
                See the 30-day view
                <svg className="btn-arrow" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M4 10h11m-4.5-4.5L15 10l-4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
            <div className="hero-proof">
              <span>
                <span className="check-dot">✓</span> Day 1 → Day 30 clarity
              </span>
              <span>
                <span className="check-dot">✓</span> Copy-ready prompts
              </span>
              <span>
                <span className="check-dot">✓</span> No write access
              </span>
            </div>
          </div>

          <div className="hero-visual reveal">
            <LeakDemo />
          </div>
        </div>
      </section>

      {/* ---------------- SIMPLE DAILY LOOP ---------------- */}
      <section className="section" id="daily-loop">
        <div className="container">
          <div className="section-head reveal">
            <span className="section-kicker">The daily loop</span>
            <h2>From leak to fix, every single day.</h2>
            <p>Three clear steps. No complexity, no guesswork.</p>
          </div>
          <div className="simple-steps">
            {simpleSteps.map((step) => (
              <article className="simple-card reveal" key={step.number}>
                <span className="simple-num">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
          <p className="simple-note reveal">
            Tracking window depends on your plan: Free 7 days · Starter 14 days · Pro &amp; Studio up to 30 days.
            Thumbnail &amp; Icon Generate <span className="inline-beta">BETA</span> unlocks on Pro and Studio.
          </p>
        </div>
      </section>

      {/* ---------------- BENTO FEATURES ---------------- */}
      <section className="section" id="features">
        <div className="container">
          <div className="section-head reveal">
            <span className="section-kicker">Everything in one view</span>
            <h2>Signals that turn into fixes.</h2>
            <p>Read-only data from the tools you already use — organized around what to do next.</p>
          </div>

          <div className="bento-grid">
            <article className="bento-card span-7 reveal" id="day-1-30">
              <div className="bento-label">Day 1 → Day 30</div>
              <h3>Before vs. After, day by day</h3>
              <p>Watch retention climb as your fixes ship. Daily snapshots, up to 30 days on higher plans.</p>
              <div className="sparkline" aria-hidden="true">
                {sparkBars.map((value, index) => (
                  <span key={index} style={{ height: `${value}%` }} />
                ))}
              </div>
              <div className="sparkline-labels">
                <span>Day 1 · 38%</span>
                <span>Day 30 · 58%</span>
              </div>
              <div className="sparkline-ticks" aria-hidden="true">
                <span>Day 1</span>
                <span>Day 7</span>
                <span>Day 14</span>
                <span>Day 21</span>
                <span>Day 30</span>
              </div>
              <div className="bento-foot">
                <strong className="delta">+20 pts</strong>
                <span>retention lift in the sample report</span>
              </div>
            </article>

            <article className="bento-card span-5 reveal">
              <div className="bento-label">Fix prompts</div>
              <h3>Copy. Paste. Ship.</h3>
              <p>Every leak comes with a Claude / Ropilot-ready prompt.</p>
              <div className="prompt-mini">
                <pre>{samplePrompt}</pre>
                <CopyButton
                  text={samplePrompt}
                  label="Copy"
                  message="Prompt copied — paste it into Claude or Ropilot."
                  className="copy-btn copy-btn--mini"
                />
              </div>
            </article>

            <article className="bento-card span-4 reveal">
              <div className="bento-label">Ad campaigns · read-only</div>
              <h3>Know which clicks stay.</h3>
              <p>Impressions, clicks and spend across your experiences — read-only, never changed.</p>
              <div className="metric-row">
                <div>
                  <strong>128K</strong>
                  <span>impressions</span>
                </div>
                <div>
                  <strong>4.8%</strong>
                  <span>CTR</span>
                </div>
              </div>
            </article>

            <article className="bento-card span-4 reveal">
              <div className="bento-label">Experience analytics · read-only</div>
              <h3>Find the exact drop-off.</h3>
              <p>Full player behavior, retention and drop-off for every connected experience.</p>
              <div className="mini-bars" aria-hidden="true">
                {[62, 78, 54, 88, 71, 95].map((height, index) => (
                  <span key={index} style={{ height: `${height}%` }} />
                ))}
              </div>
            </article>

            <article className="bento-card span-4 reveal">
              <div className="bento-label">Thumbnails with impressions</div>
              <h3>See what gets seen.</h3>
              <p>Match artwork to impressions and clicks. We never replace your thumbnails.</p>
              <div className="thumb-row" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
            </article>

            <article className="bento-card span-12 bento-beta reveal">
              <div>
                <div className="bento-label">
                  Higher tiers · <span className="inline-beta">BETA</span>
                </div>
                <h3>
                  Thumbnail &amp; Icon Generate <span className="inline-beta">BETA</span>
                </h3>
                <p>Draft fresh thumbnail and icon ideas from your best-performing data. A higher-tier Beta feature with usage limits.</p>
              </div>
              <div className="beta-visual" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ---------------- HOW IT WORKS ---------------- */}
      <section className="section" id="how-it-works">
        <div className="container">
          <div className="section-head reveal">
            <span className="section-kicker">How it works</span>
            <h2>Three steps to your next fix.</h2>
            <p>Connect once. Improve continuously.</p>
          </div>
          <div className="how-grid">
            {howSteps.map((step) => (
              <article className="how-card reveal" key={step.number}>
                <span className="how-num">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <Pricing />

      {/* ---------------- CTA ---------------- */}
      <section className="section cta-section">
        <div className="container">
          <div className="cta-panel reveal">
            <span className="section-kicker">Ready when you are</span>
            <h2>
              Find the leak. Ship the fix. <span className="text-gradient wave">Keep the players.</span>
            </h2>
            <p>Read-only Roblox analytics, daily tracking up to Day 30, and prompts you can copy in one click.</p>
            <Link className="btn btn-primary btn-lg" href="/login">
              Connect with Roblox
              <svg className="btn-arrow" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 10h11m-4.5-4.5L15 10l-4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
            <p className="cta-note">{NON_AFFILIATION}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
