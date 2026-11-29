"use client";

import { useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { showToast } from "@/components/ToastHost";
import { NON_AFFILIATION } from "@/lib/site";
import { PLAN_TRACKING_DAYS, type SessionUser } from "@/lib/session";

type Tab = "chat" | "analytics" | "tracking" | "thumbnail";
type Props = { user: SessionUser; initialTab: Tab; auth?: string; reason?: string };
type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  text: string;
  offer?: boolean;
  fixPrompt?: string;
  generating?: boolean;
};
type Verdict = "Good" | "Needs Work" | "Critical";
type Metric = { name: string; value: string; verdict: Verdict; score: string; rating: string; why: string };
type Concept = { title: string; direction: string; prompt: string };

const GREETINGS = [
  "Hello",
  "What's up",
  "How is it going",
  "Hey there",
  "Good to see you",
  "Ready to ship",
];

const UNIVERSES = ["Adventure Arena", "Tycoon Legends", "Obby World"];

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "chat", label: "Chat" },
  { id: "analytics", label: "Analytics" },
  { id: "tracking", label: "Tracking" },
  { id: "thumbnail", label: "Thumbnail & Icon Generate (BETA)" },
];

const METRICS: Metric[] = [
  {
    name: "Early retention / drop-off",
    value: "38%",
    verdict: "Critical",
    score: "3.8 / 10",
    rating: "Weak",
    why: "Most new players leave before the first objective, so every later channel has less to work with.",
  },
  {
    name: "Session length / playtime",
    value: "9m 12s",
    verdict: "Good",
    score: "8.4 / 10",
    rating: "Strong",
    why: "Players who pass the first minute stay meaningfully long — the leak is early, not the core loop.",
  },
  {
    name: "Home / Discovery CTR",
    value: "1.9%",
    verdict: "Needs Work",
    score: "5.6 / 10",
    rating: "Average",
    why: "Impressions exist, but too few convert into visits. Artwork and pacing must promise the same game.",
  },
  {
    name: "Thumbnail impressions / CTR",
    value: "2.4%",
    verdict: "Needs Work",
    score: "6.1 / 10",
    rating: "Average",
    why: "Your artwork is being seen, yet the click-through rate is below a healthy discovery baseline.",
  },
  {
    name: "Monetization / ARPU",
    value: "$0.42",
    verdict: "Good",
    score: "7.6 / 10",
    rating: "Strong",
    why: "Spend per engaged player is healthy once retention holds — fix the front door, not the store.",
  },
  {
    name: "Ad campaign efficiency",
    value: "1.3×",
    verdict: "Critical",
    score: "4.2 / 10",
    rating: "Weak",
    why: "Paid discovery is not returning enough retained players to justify scaling spend right now.",
  },
];

const SAMPLE_PROMPT =
  "Analyse my current game's analytics, and tell me why my game isnt getting any home recomandidations";

function verdictClass(verdict: Verdict) {
  return verdict === "Good" ? "good" : verdict === "Needs Work" ? "warn" : "critical";
}

export function Dashboard({ user, initialTab, auth, reason }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [greeting, setGreeting] = useState("Hello");
  const [universe, setUniverse] = useState(user.universeName || UNIVERSES[0]);
  const [account, setAccount] = useState(user.accountType === "group" ? "group" : "personal");

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [idea, setIdea] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [thumbNote, setThumbNote] = useState("");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    setGreeting(GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);
  }, []);

  const context = {
    account: account === "group" ? "Roblox Group" : "Personal Roblox Account",
    universe,
  };
  const trackingDays = PLAN_TRACKING_DAYS[user.plan];

  async function callChat(message: string, mode: "answer" | "fix-prompt") {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, mode, context }),
    });
    const data = (await response.json()) as {
      reply?: string;
      error?: string;
      note?: string;
      demo?: boolean;
    };
    if (!response.ok || !data.reply) throw new Error(data.error || "The AI request failed.");
    return data;
  }

  async function send() {
    const message = input.trim();
    if (!message || sending) return;
    setSending(true);
    setMessages((current) => [
      ...current,
      { id: Date.now(), role: "user", text: message },
    ]);
    setInput("");
    try {
      const data = await callChat(message, "answer");
      setMessages((current) => [
        ...current,
        {
          id: Date.now() + 1,
          role: "assistant",
          text: data.reply ?? "",
          offer: true,
        },
      ]);
      if (data.demo) showToast("Demo answer shown — add OPENAI_API_KEY for live AI.");
    } catch (error) {
      setMessages((current) => [
        ...current,
        { id: Date.now() + 1, role: "assistant", text: `Error: ${(error as Error).message}` },
      ]);
    } finally {
      setSending(false);
    }
  }

  async function generateFix(message: ChatMessage) {
    if (message.generating) return;
    setMessages((current) =>
      current.map((item) => (item.id === message.id ? { ...item, generating: true } : item)),
    );
    try {
      const previous = [...messages].reverse().find((item) => item.role === "user");
      const data = await callChat(previous?.text || SAMPLE_PROMPT, "fix-prompt");
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, generating: false, fixPrompt: data.reply } : item,
        ),
      );
      showToast("Fix prompt ready — copy it into Claude or Ropilot.");
    } catch (error) {
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, generating: false, text: `${item.text}\n\nError: ${(error as Error).message}` } : item,
        ),
      );
    }
  }

  async function generateThumbnail() {
    const text = idea.trim();
    if (!text || generating) return;
    setGenerating(true);
    setImages([]);
    setConcepts([]);
    setThumbNote("");
    try {
      const response = await fetch("/api/thumbnail", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idea: text }),
      });
      const data = (await response.json()) as {
        images?: string[];
        concepts?: Concept[];
        note?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "Image request failed.");
      setImages(data.images ?? []);
      setConcepts(data.concepts ?? []);
      setThumbNote(data.note ?? "");
      showToast(data.images?.length ? "Concept image ready." : "Beta concept directions ready.");
    } catch (error) {
      setThumbNote(`Error: ${(error as Error).message}`);
    } finally {
      setGenerating(false);
    }
  }

  const authLabel =
    auth === "live"
      ? { text: "Live Roblox connection active", tone: "good" }
      : auth === "error"
        ? { text: `Connection issue: ${reason || "please try again"}. Showing demo preview.`, tone: "critical" }
        : auth === "demo"
          ? { text: "Demo preview — local mock connection active", tone: "warn" }
          : { text: "Demo preview — connect Roblox for live read-only data", tone: "warn" };

  return (
    <main className="dash-main">
      <section className="container dash-shell">
        <header className="dash-header">
          <div className="dash-header-top">
            <div>
              <span className="eyebrow">
                <span className="eyebrow-dot" />
                RoPulse AI workspace
              </span>
              <h1 className="dash-greeting">
                {greeting}, <span className="text-gradient">{user.username}</span>
              </h1>
              <p className="dash-sub">
                Read-only analytics, clear verdicts, and fix prompts you can ship today.
              </p>
            </div>
            <div className="dash-header-actions">
              <label className="universe-field">
                <span>Active experience</span>
                <select value={universe} onChange={(event) => setUniverse(event.target.value)}>
                  {UNIVERSES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <a className="btn btn-secondary" href="/api/auth/logout">
                Logout
              </a>
            </div>
          </div>

          <div className={`dash-status dash-status--${authLabel.tone}`}>
            <span className="dash-status-dot" />
            {authLabel.text}
            <span className="dash-status-plan">{user.plan} plan · up to {trackingDays} days</span>
          </div>

          <nav className="dash-tabs" aria-label="Workspace navigation">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`dash-tab${tab === item.id ? " is-active" : ""}`}
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </header>

        {tab === "chat" && (
          <section className="dash-panel dash-chat" aria-label="Chat">
            <div className="panel-heading">
              <div>
                <h2>Main AI diagnosis &amp; prompt builder</h2>
                <p>Ask about growth, retention, discovery or monetization. Answers stay read-only and ToS-safe.</p>
              </div>
              <span className="panel-hint">{context.account}</span>
            </div>

            <div className="chat-suggestions">
              <button type="button" onClick={() => setInput(SAMPLE_PROMPT)}>
                Try: why no home recommendations?
              </button>
              <button type="button" onClick={() => setInput("Where are my new players dropping off in the first minute?")}>
                Try: first-minute drop-off
              </button>
            </div>

            <div className="chat-thread" aria-live="polite">
              {messages.length === 0 && (
                <div className="chat-empty">
                  <span className="chat-empty-icon">✦</span>
                  <strong>Start with one clear question.</strong>
                  <p>RoPulse AI reads the signals, names the leak, and prepares a Claude / Ropilot fix prompt.</p>
                </div>
              )}
              {messages.map((message) => (
                <article key={message.id} className={`chat-bubble chat-bubble--${message.role}`}>
                  <span className="chat-role">{message.role === "user" ? "You" : "RoPulse AI"}</span>
                  <p>{message.text}</p>
                  {message.offer && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm chat-fix-btn"
                      disabled={message.generating}
                      onClick={() => generateFix(message)}
                    >
                      {message.generating ? "Building prompt…" : "Generate Fix Prompt for Claude / Ropilot"}
                    </button>
                  )}
                  {message.fixPrompt && (
                    <div className="chat-prompt">
                      <div className="chat-prompt-head">
                        <strong>Fix prompt · Claude / Ropilot</strong>
                        <CopyButton
                          text={message.fixPrompt}
                          label="Copy prompt"
                          copiedLabel="Copied"
                          message="Fix prompt copied — paste it into Claude or Ropilot."
                          className="btn btn-primary btn-sm"
                        />
                      </div>
                      <pre>{message.fixPrompt}</pre>
                    </div>
                  )}
                </article>
              ))}
            </div>

            <div className="chat-composer">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                placeholder="Analyse my current game's analytics…"
                aria-label="Ask RoPulse AI"
                rows={2}
              />
              <div className="chat-composer-footer">
                <label className="composer-select">
                  <span>Context</span>
                  <select value={account} onChange={(event) => setAccount(event.target.value)}>
                    <option value="personal">Personal Roblox Account · {universe}</option>
                    <option value="group">Roblox Group · {universe}</option>
                  </select>
                </label>
                <button type="button" className="btn btn-primary chat-send" disabled={sending || !input.trim()} onClick={() => void send()}>
                  {sending ? "Sending…" : "Send"}
                </button>
              </div>
            </div>
          </section>
        )}

        {tab === "analytics" && (
          <section className="dash-panel" aria-label="Analytics">
            <div className="panel-heading">
              <div>
                <h2>Curated analytics</h2>
                <p>Only the metrics that matter, each with a verdict, a score, and why it matters.</p>
              </div>
              <span className="panel-hint">Read-only</span>
            </div>
            <div className="metric-grid">
              {METRICS.map((metric) => (
                <article key={metric.name} className="metric-card">
                  <div className="metric-card-top">
                    <span className="metric-name">{metric.name}</span>
                    <span className={`verdict verdict--${verdictClass(metric.verdict)}`}>{metric.verdict}</span>
                  </div>
                  <div className="metric-value">{metric.value}</div>
                  <div className="metric-score">
                    <span className="metric-score-label">Quality</span>
                    <strong>{metric.score}</strong>
                    <span className="metric-rating">{metric.rating}</span>
                  </div>
                  <p className="metric-why">
                    <span>Why it matters</span>
                    {metric.why}
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        {tab === "tracking" && (
          <section className="dash-panel" aria-label="Tracking">
            <div className="panel-heading">
              <div>
                <h2>Up to 30-day daily tracking</h2>
                <p>Daily check-ins, Before vs. After comparisons, and the deltas that matter.</p>
              </div>
              <span className="panel-hint">Next check-in: tomorrow</span>
            </div>

            <div className="tracking-summary">
              <article>
                <span>Before</span>
                <strong>38%</strong>
                <small>Day 1 baseline · early retention</small>
              </article>
              <article className="tracking-arrow" aria-hidden="true">→</article>
              <article>
                <span>After</span>
                <strong>58%</strong>
                <small>Best tracked result</small>
              </article>
              <article className="tracking-delta">
                <span>Key delta</span>
                <strong>+20 pts</strong>
                <small>Read-only, no bots</small>
              </article>
            </div>

            <div className="tracking-days-head">
              <h3>Day 1 → Day 30</h3>
              <span>
                {user.plan} access · Days {trackingDays + 1}–30 locked
              </span>
            </div>
            <div className="day-grid">
              {Array.from({ length: 30 }, (_, index) => index + 1).map((day) => {
                const locked = day > trackingDays;
                const before = 38 + Math.min(day, 12);
                const after = 40 + Math.min(day * 2, 36);
                return (
                  <div key={day} className={`day-cell${locked ? " is-locked" : ""}`} title={locked ? "Upgrade to unlock" : `Day ${day} snapshot`}>
                    <span>D{day}</span>
                    {!locked && <strong>+{after - before}</strong>}
                  </div>
                );
              })}
            </div>

            <div className="snapshot-list">
              {Array.from({ length: Math.min(trackingDays, 7) }, (_, index) => index + 1).map((day) => {
                const before = 38 + Math.min(day, 12);
                const after = 40 + Math.min(day * 2, 36);
                return (
                  <div className="snapshot-row" key={day}>
                    <strong>Day {day}</strong>
                    <span>Before {before}%</span>
                    <span className="snapshot-arrow">→</span>
                    <span>After {after}%</span>
                    <em>+{after - before} pts</em>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === "thumbnail" && (
          <section className="dash-panel" aria-label="Thumbnail and icon generate">
            <div className="panel-heading">
              <div className="heading-with-beta">
                <h2>Thumbnail &amp; Icon Generate</h2>
                <span className="beta-badge">BETA</span>
              </div>
              <p>Describe the game moment you want players to click. Concepts stay clean, readable and text-light.</p>
              <span className="panel-hint">Beta credits apply</span>
            </div>

            <div className="thumb-composer">
              <textarea
                rows={2}
                value={idea}
                onChange={(event) => setIdea(event.target.value)}
                placeholder="e.g. a neon obstacle course with a single hero character mid-jump"
                aria-label="Thumbnail concept description"
              />
              <button type="button" className="btn btn-primary" disabled={generating || !idea.trim()} onClick={() => void generateThumbnail()}>
                {generating ? "Generating…" : "Generate concepts"}
              </button>
            </div>

            {thumbNote && <p className="thumb-note">{thumbNote}</p>}

            {images.length > 0 && (
              <div className="thumb-images">
                {images.map((src, index) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={`${src.slice(0, 40)}-${index}`} src={src} alt={`Generated thumbnail concept ${index + 1}`} />
                ))}
              </div>
            )}

            {concepts.length > 0 && (
              <div className="concept-grid">
                {concepts.map((concept) => (
                  <article key={concept.title} className="concept-card">
                    <strong>{concept.title}</strong>
                    <p>{concept.direction}</p>
                    <pre>{concept.prompt}</pre>
                    <CopyButton
                      text={concept.prompt}
                      label="Copy concept"
                      copiedLabel="Copied"
                      message="Concept prompt copied."
                      className="btn btn-secondary btn-sm"
                    />
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <p className="dash-footnote">100% read-only · no bot players · {NON_AFFILIATION}</p>
      </section>
    </main>
  );
}
