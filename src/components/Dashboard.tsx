"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { MarkdownMessage } from "@/components/MarkdownMessage";
import { showToast } from "@/components/ToastHost";
import type { DataBlock, GameContext } from "@/lib/roblox";
import { NON_AFFILIATION } from "@/lib/site";
import { PLAN_TRACKING_DAYS, type SessionUser } from "@/lib/session";

type Tab = "chat" | "analytics" | "tracking" | "thumbnail";
type Props = { user: SessionUser; initialTab: Tab; auth?: string; reason?: string };
type Game = { universeId: string; name: string; ownerType?: string; thumbnailUrl?: string };
type GamesState = "loading" | "ready" | "not_connected" | "empty" | "error";
type ContextBlock = DataBlock;
type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  text: string;
  offer?: boolean;
  fixPrompt?: string;
  streaming?: boolean;
  generating?: boolean;
  error?: string;
};
type Concept = { title: string; direction: string; prompt: string };

const GREETINGS = [
  "Hello",
  "What's up",
  "How is it going",
  "Hey there",
  "Good to see you",
  "Ready to ship",
];

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  {
    id: "chat",
    label: "Chat",
    icon: <path d="M4 5h16v11H8l-4 4V5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
  },
  {
    id: "analytics",
    label: "Analytics",
    icon: <path d="M4 19V5m0 14h16M8 16v-5m4 5V8m4 8v-3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />,
  },
  {
    id: "tracking",
    label: "Tracking",
    icon: <path d="M4 12h4l2.5-6 4 12 2.5-6H20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />,
  },
  {
    id: "thumbnail",
    label: "Thumbnail & Icon Generate (BETA)",
    icon: <path d="M3.5 5.5h17v13h-17v-13Zm0 9 5-5 4 4 3-3 5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />,
  },
];

const SAMPLE_PROMPT = "Analyse my current game's analytics, and tell me why my game isnt getting any home recomandidations";

const METRIC_FIELDS: Array<{ label: string; keys: string[]; source: keyof GameContext; why: string }> = [
  {
    label: "Early retention / drop-off",
    keys: ["forwardD1Retention", "forwardD7Retention"],
    source: "analytics",
    why: "Day 1–7 drop-off determines whether discovery impressions can compound.",
  },
  {
    label: "Session length / playtime",
    keys: ["averagePlayTimeMinutesPerDAU", "averageSessionLengthMinutes"],
    source: "analytics",
    why: "Shows whether players who stay actually reach the core loop.",
  },
  {
    label: "Home / Discovery impressions & CTR",
    keys: ["uniqueUsersWithImpressions", "impressionCVR", "clickCVR"],
    source: "analytics",
    why: "Explains whether Roblox is showing the experience and if players click.",
  },
  {
    label: "Thumbnail impressions & CTR",
    keys: ["thumbnailImpressions", "thumbnailQualifiedPTR"],
    source: "thumbnailImpressions",
    why: "Connects artwork performance to discovery click-through; separate from public image URLs.",
  },
  {
    label: "Monetization / ARPU / payouts",
    keys: ["dailyRevenue", "averageRevenuePerUser", "payingUsers"],
    source: "monetization",
    why: "Measures whether retained players support the experience economically.",
  },
  {
    label: "Ad campaign efficiency",
    keys: ["activeCampaigns", "servingCampaigns", "adPublisherImpressions"],
    source: "campaigns",
    why: "Shows campaign status and real ad publisher impressions without claiming unavailable spend data.",
  },
];

function findMetric(block: ContextBlock | undefined, keys: string[]): string | number | boolean | undefined {
  if (!block?.available) return undefined;
  for (const key of keys) {
    const exact = Object.entries(block.metrics).find(([name]) => name.toLowerCase() === key.toLowerCase());
    if (exact) return exact[1];
  }
  return undefined;
}

function verdictFor(block: ContextBlock | undefined, value: string | number | boolean | undefined) {
  if (!block?.available || value === undefined) {
    return { label: "Unavailable", tone: "critical", score: "—" };
  }
  if (block.status === "partial") return { label: "Partial", tone: "warn", score: "—" };
  return { label: "Live", tone: "good", score: "Roblox" };
}

function starterPrompts(game: Game | undefined, days: number): string[] {
  const name = game?.name || "this experience";
  return [
    `Why is ${name} not getting Home recommendations?`,
    `Where do players drop off in the first minute in ${name}?`,
    `What should I fix first in ${name} based on the last ${days} days?`,
  ];
}

function parseSse(part: string): { event: string; data: string } | null {
  let event = "";
  let data = "";
  for (const line of part.split("\n")) {
    if (line.startsWith("event: ")) event = line.slice(7).trim();
    if (line.startsWith("data: ")) data += line.slice(6);
  }
  return event && data ? { event, data } : null;
}

export function Dashboard({ user, initialTab, auth, reason }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [greeting, setGreeting] = useState("Hello");
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const messageId = useRef(Date.now());

  const [games, setGames] = useState<Game[]>([]);
  const [gamesState, setGamesState] = useState<GamesState>("loading");
  const [gamesMessage, setGamesMessage] = useState("Loading Roblox experiences…");
  const [selectedId, setSelectedId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [gameContext, setGameContext] = useState<GameContext | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [actionStep, setActionStep] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottom = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const [idea, setIdea] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [thumbNote, setThumbNote] = useState("");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    setGreeting(GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);
    document.body.classList.add("is-workspace");
    return () => document.body.classList.remove("is-workspace");
  }, []);

  const loadGames = useCallback(async (signal?: AbortSignal) => {
    setGamesState("loading");
    setGamesMessage("Loading experiences granted in Roblox OAuth…");
    try {
      const response = await fetch("/api/roblox/universes", { signal });
      const data = (await response.json()) as { connected: boolean; games: Game[]; message: string };
      if (!response.ok || !data.connected) {
        setGamesState("not_connected");
        setGamesMessage(data.message || "Connect with Roblox and approve the experiences you want RoPulse AI to read.");
        return data;
      }
      const granted = data.games ?? [];
      setGames(granted);
      setGamesMessage(data.message ?? "");
      if (granted.length) {
        setSelectedId((current) => granted.some((game) => game.universeId === current) ? current : granted[0].universeId);
      } else {
        setSelectedId("");
      }
      setGamesState(granted.length ? "ready" : "empty");
      return data;
    } catch (error) {
      if ((error as Error).name === "AbortError") return null;
      setGamesState("error");
      setGamesMessage("Could not load Roblox experiences. Use Refresh / Sync Games or reconnect with Roblox.");
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadGames(controller.signal);
    return () => controller.abort();
  }, [loadGames]);

  async function refreshGames() {
    setSyncing(true);
    const data = await loadGames();
    setSyncing(false);
    if (data?.message) showToast(data.message);
  }

  useEffect(() => {
    if (!selectedId) {
      setGameContext(null);
      return;
    }
    const controller = new AbortController();
    void fetch(`/api/roblox/context?universeId=${selectedId}`, { signal: controller.signal })
      .then((response) => response.json())
      .then((data: GameContext) => setGameContext(data))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setGameContext(null);
      });
    return () => controller.abort();
  }, [selectedId]);

  const selectedGame = games.find((game) => game.universeId === selectedId);
  const trackingDays = PLAN_TRACKING_DAYS[user.plan];
  const contextLabel = selectedGame ? `${selectedGame.name} · ${selectedGame.universeId}` : "No experience selected";

  useEffect(() => {
    if (!stickToBottom.current) return;
    const element = threadRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, actionStep]);

  function scrollToBottom() {
    const element = threadRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    stickToBottom.current = true;
    setShowJump(false);
  }

  function handleThreadScroll() {
    const element = threadRef.current;
    if (!element) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 72;
    stickToBottom.current = nearBottom;
    setShowJump(!nearBottom);
  }

  function useStarterPrompt(prompt: string) {
    setInput(prompt);
    composerRef.current?.focus();
  }

  async function runChat(message: string, mode: "answer" | "fix-prompt", assistantId?: number) {
    const update = (patch: Partial<ChatMessage>) => {
      if (assistantId === undefined) return;
      setMessages((current) => current.map((item) => (item.id === assistantId ? { ...item, ...patch } : item)));
    };

    setActionStep("Checking game analytics...");
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          message,
          mode,
          context: { universeId: selectedId, universeName: selectedGame?.name || "" },
        }),
      });
      if (!response.ok || !response.body) throw new Error("The chat request failed.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalReply = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const parsed = parseSse(part);
          if (!parsed) continue;
          const payload = JSON.parse(parsed.data) as Record<string, string | boolean>;
          if (parsed.event === "step") setActionStep(String(payload.message));
          if (parsed.event === "delta") {
            finalReply += String(payload.text);
            if (mode === "fix-prompt") update({ fixPrompt: finalReply });
            else update({ text: finalReply });
          }
          if (parsed.event === "error") throw new Error(String(payload.message));
          if (parsed.event === "done") {
            finalReply = String(payload.reply ?? finalReply);
            if (mode === "fix-prompt") update({ fixPrompt: finalReply, generating: false });
            else update({ text: finalReply, streaming: false, offer: true });
            setActionStep(null);
          }
        }
      }
      if (mode === "fix-prompt") showToast("Fix prompt ready — copy it into Claude or Ropilot.");
    } catch (error) {
      if (assistantId !== undefined) {
        update({ error: (error as Error).message, streaming: false, generating: false });
      }
      setActionStep(null);
    }
  }

  function send() {
    const message = input.trim();
    if (!message || actionStep) return;
    const userId = messageId.current + 1;
    const assistantId = messageId.current + 2;
    messageId.current = assistantId;
    setMessages((current) => [
      ...current,
      { id: userId, role: "user", text: message },
      { id: assistantId, role: "assistant", text: "", streaming: true },
    ]);
    setInput("");
    void runChat(message, "answer", assistantId);
  }

  function generateFix(message: ChatMessage) {
    if (message.generating || actionStep) return;
    const previous = [...messages].reverse().find((item) => item.role === "user");
    setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, generating: true, fixPrompt: "" } : item)));
    void runChat(previous?.text || SAMPLE_PROMPT, "fix-prompt", message.id);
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
        body: JSON.stringify({ idea: text, universeId: selectedId }),
      });
      const data = (await response.json()) as { images?: string[]; concepts?: Concept[]; note?: string; error?: string };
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
      ? { text: "Live read-only Roblox connection active", tone: "good" }
      : auth === "error"
        ? { text: `Connection issue: ${reason || "please try again"}.`, tone: "critical" }
        : { text: "Not connected — demo workspace, no Roblox data loaded", tone: "warn" };

  return (
    <main className={`ws-shell${collapsed ? " is-collapsed" : ""}${drawerOpen ? " drawer-open" : ""}`}>
      <aside className="ws-sidebar" aria-label="Workspace navigation">
        <div className="ws-sidebar-top">
          <span className="ws-brand">
            <span className="ws-brand-mark">R</span>
            <span className="ws-brand-name">RoPulse <b>AI</b></span>
          </span>
          <button className="ws-icon-btn ws-collapse" type="button" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? "»" : "«"}
          </button>
          <button className="ws-icon-btn ws-drawer-close" type="button" aria-label="Close menu" onClick={() => setDrawerOpen(false)}>×</button>
        </div>

        <div className="ws-identity">
          <span className="ws-avatar">{(user.username || "G").charAt(0).toUpperCase()}</span>
          <div className="ws-identity-copy">
            <strong>{user.username}</strong>
            <small>{user.demo ? "Local demo · not connected" : "Roblox OAuth · personal + group access"}</small>
          </div>
        </div>

        <div className="ws-game-block">
          <span className="ws-label">Authorized experience</span>
          {gamesState === "ready" ? (
            <select className="ws-game-select" value={selectedId} onChange={(event) => setSelectedId(event.target.value)} aria-label="Active Roblox experience">
              {games.map((game) => (
                <option key={game.universeId} value={game.universeId}>
                  {game.name}{game.ownerType ? ` · ${game.ownerType}` : ""} · {game.universeId}
                </option>
              ))}
            </select>
          ) : (
            <span className="ws-no-game">{gamesState === "loading" ? "Loading granted experiences…" : gamesMessage}</span>
          )}
          <div className="ws-sync">
            <button className="ws-sync-btn" type="button" disabled={syncing || gamesState === "loading"} onClick={() => void refreshGames()}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M16.5 7A6.8 6.8 0 0 0 5 5.4L3 7.5m0-4v4h4M3.5 13a6.8 6.8 0 0 0 11.5 1.6l2-2.1m0 4v-4h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {syncing ? "Syncing…" : "Refresh / Sync Games"}
            </button>
            <small>Uses only the experiences you approved in Roblox OAuth. No Universe ID needed.</small>
          </div>
          {(gamesState === "not_connected" || gamesState === "empty" || gamesState === "error") && (
            <div className="ws-oauth-note">
              <span>
                {gamesState === "empty"
                  ? "No experiences were granted yet. Reconnect and approve at least one experience in Roblox OAuth."
                  : gamesMessage}
              </span>
              <a className="btn btn-primary btn-sm ws-connect" href="/login">
                {gamesState === "not_connected" ? "Connect with Roblox" : "Reconnect with Roblox"}
              </a>
            </div>
          )}
        </div>

        <nav className="ws-nav" aria-label="Workspace sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ws-nav-item${tab === item.id ? " is-active" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => { setTab(item.id); setDrawerOpen(false); }}
              title={item.label}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">{item.icon}</svg>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="ws-sidebar-foot">
          <span className="ws-plan">{user.plan} · up to Day {trackingDays}</span>
          <a className="ws-logout" href="/api/auth/logout">Logout</a>
        </div>
      </aside>

      <button className="ws-backdrop" type="button" aria-label="Close menu" onClick={() => setDrawerOpen(false)} />

      <div className="ws-content">
        <header className="ws-topbar">
          <button className="ws-icon-btn ws-menu" type="button" aria-label="Open menu" onClick={() => setDrawerOpen(true)}>☰</button>
          <div>
            <span className="eyebrow"><span className="eyebrow-dot" /> Developer workspace</span>
            <h1 className="ws-greeting">{greeting}, <span className="text-gradient">{user.username}</span></h1>
          </div>
          <div className="ws-topbar-meta">
            <span className="ws-context-pill">{contextLabel}</span>
            <span className={`ws-status ws-status--${authLabel.tone}`}><span /> {authLabel.text}</span>
          </div>
        </header>

        {tab === "chat" && (
          <section className="ws-panel" aria-label="Chat">
            <div className="ws-panel-head">
              <div>
                <h2>Main AI diagnosis &amp; prompt builder</h2>
                <p>Every answer is grounded in the selected experience’s real read-only Roblox context.</p>
              </div>
              <span className="panel-hint">{selectedGame ? selectedGame.universeId : "No experience selected"}</span>
            </div>

            <div className="chat-thread-wrap">
              <div className="chat-thread" ref={threadRef} onScroll={handleThreadScroll} aria-live="polite">
                {messages.length === 0 && (
                  <div className="chat-empty">
                    <span className="chat-empty-icon">✦</span>
                    <strong>{selectedGame ? `Working on ${selectedGame.name}` : "Select an authorized experience to begin"}</strong>
                    <p>{selectedGame
                      ? `Ask a growth question. RoPulse AI will read the last ${trackingDays} days of real Roblox data and clearly flag anything Roblox did not return.`
                      : gamesMessage}
                    </p>
                    {selectedGame && (
                      <div className="chat-starter-prompts">
                        {starterPrompts(selectedGame, trackingDays).map((prompt) => (
                          <button key={prompt} type="button" onClick={() => useStarterPrompt(prompt)}>{prompt}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {messages.map((message) => (
                  <article key={message.id} className={`chat-bubble chat-bubble--${message.role}`}>
                    <span className="chat-role">{message.role === "user" ? "You" : "RoPulse AI"}</span>
                    {message.role === "user" ? (
                      <p className="chat-plain">{message.text}</p>
                    ) : message.streaming ? (
                      <p className="chat-plain chat-thinking">Reading the selected experience’s live Roblox context…</p>
                    ) : (
                      <MarkdownMessage content={message.text} />
                    )}
                    {message.error && <p className="chat-error">{message.error}</p>}
                    {message.offer && !message.streaming && (
                      <button type="button" className="btn btn-secondary btn-sm chat-fix-btn" disabled={Boolean(actionStep)} onClick={() => generateFix(message)}>
                        Generate Fix Prompt for Claude / Ropilot
                      </button>
                    )}
                    {message.fixPrompt !== undefined && (
                      <div className="chat-prompt">
                        <div className="chat-prompt-head">
                          <strong>Fix prompt · Claude / Ropilot</strong>
                          <CopyButton text={message.fixPrompt} label="Copy prompt" copiedLabel="Copied" message="Fix prompt copied — paste it into Claude or Ropilot." className="btn btn-primary btn-sm" />
                        </div>
                        <pre>{message.fixPrompt}</pre>
                      </div>
                    )}
                  </article>
                ))}
              </div>
              {showJump && (
                <button type="button" className="chat-jump" onClick={scrollToBottom}>↓ Jump to latest</button>
              )}
            </div>

            {actionStep && (
              <div className="ws-action-box" role="status" aria-live="polite">
                <span className="ws-action-spinner" />
                <div><strong>Working</strong><span>{actionStep}</span></div>
              </div>
            )}

            <div className="chat-composer">
              <textarea
                ref={composerRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); } }}
                placeholder={selectedGame ? `Ask about ${selectedGame.name}…` : "Connect an experience to begin…"}
                aria-label="Ask RoPulse AI"
                rows={2}
              />
              <div className="chat-composer-footer">
                <div className="composer-context" aria-label="Active chat context">
                  <span><b>Account</b> {user.demo ? "Demo workspace" : `Roblox · ${user.username}`}</span>
                  <span><b>Experience</b> {selectedGame ? `${selectedGame.name} · ${selectedGame.universeId}` : "None selected"}</span>
                </div>
                <label className="composer-select">
                  <span>Change experience</span>
                  <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} aria-label="Chat experience context">
                    {games.length ? games.map((game) => <option key={game.universeId} value={game.universeId}>{game.name}</option>) : <option value="">No experience selected</option>}
                  </select>
                </label>
                <button type="button" className="btn btn-primary chat-send" disabled={!input.trim() || Boolean(actionStep)} onClick={send}>Send</button>
              </div>
            </div>
          </section>
        )}

        {tab === "analytics" && (
          <section className="ws-panel" aria-label="Analytics">
            <div className="ws-panel-head">
              <div>
                <h2>Curated analytics</h2>
                <p>{selectedGame ? `Read-only metrics for ${selectedGame.name}.` : "Select an authorized experience to load metrics."}</p>
              </div>
              <span className="panel-hint">No invented values</span>
            </div>
            <div className="metric-grid">
              {METRIC_FIELDS.map((field) => {
                const block = gameContext?.[field.source] as ContextBlock | undefined;
                const value = findMetric(block, field.keys);
                const verdict = verdictFor(block, value);
                const failed = block?.diagnostics.filter((item) => item.status !== "ok") ?? [];
                return (
                  <article key={field.label} className="metric-card">
                    <div className="metric-card-top">
                      <span className="metric-name">{field.label}</span>
                      <span className={`verdict verdict--${verdict.tone}`}>{verdict.label}</span>
                    </div>
                    <div className="metric-value">{value !== undefined ? String(value) : "—"}</div>
                    <div className="metric-score"><span className="metric-score-label">Status</span><strong>{verdict.score}</strong></div>
                    <p className="metric-why">
                      <span>Why it matters</span>
                      {block?.available ? field.why : `Unavailable — ${block?.reason ?? "select an authorized experience"}.`}
                    </p>
                    {(block?.reason || failed.length > 0) && (
                      <p className="metric-diagnostic">
                        <span>Diagnostics</span>
                        {block?.reason || failed.map((item) => `${item.source}${item.httpStatus ? ` · HTTP ${item.httpStatus}` : ""}: ${item.message}${item.hint ? ` ${item.hint}` : ""}`).join(" · ")}
                      </p>
                    )}
                    {block?.source && <small className="metric-source">{block.source}</small>}
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {tab === "tracking" && (
          <section className="ws-panel" aria-label="Tracking">
            <div className="ws-panel-head">
              <div>
                <h2>Up to 30-day daily tracking</h2>
                <p>Daily read-only check-ins and Before vs. After deltas for {selectedGame ? selectedGame.name : "the selected experience"}.</p>
              </div>
              <span className="panel-hint">{user.plan} · Day 1–{trackingDays}</span>
            </div>

            {gameContext?.tracking.available ? (
              <>
                <div className="tracking-summary">
                  <article><span>Before · {String(gameContext.tracking.metrics.baselineDate ?? "Day 1")}</span><strong>{String(gameContext.tracking.metrics.before ?? "—")}</strong><small>Day 1 real baseline</small></article>
                  <article className="tracking-arrow" aria-hidden="true">→</article>
                  <article><span>After · {String(gameContext.tracking.metrics.latestDate ?? "latest")}</span><strong>{String(gameContext.tracking.metrics.after ?? "—")}</strong><small>Latest real snapshot</small></article>
                  <article className="tracking-delta"><span>Delta</span><strong>{String(gameContext.tracking.metrics.delta ?? "—")}</strong><small>{String(gameContext.tracking.metrics.deltaPercent ?? "—")} · {String(gameContext.tracking.metrics.metric ?? "returned metric")}</small></article>
                </div>
                <p className="tracking-note">
                  {gameContext.tracking.diagnostics.map((item) => item.message).join(" ")} {String(gameContext.tracking.metrics.persistence ?? "")}.
                  Snapshots are read-only Roblox values, never estimates.
                  {gameContext.tracking.reason ? ` ${gameContext.tracking.reason}` : ""}
                </p>
              </>
            ) : (
              <div className="ws-empty-state">
                <strong>No tracking snapshots yet</strong>
                <p>{gameContext?.tracking.reason ?? "Connect Roblox and select a real experience to start daily check-ins."}</p>
              </div>
            )}

            <div className="tracking-days-head"><h3>Day 1 → Day 30</h3><span>Days {trackingDays + 1}–30 locked on {user.plan}</span></div>
            <div className="day-grid">
              {Array.from({ length: 30 }, (_, index) => index + 1).map((day) => (
                <div key={day} className={`day-cell${day > trackingDays ? " is-locked" : ""}`} title={day > trackingDays ? "Upgrade to unlock" : `Day ${day}`}>
                  <span>D{day}</span>
                  <strong>{gameContext?.tracking.series.find((point) => point.label === `D${day}`)?.value ?? "—"}</strong>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === "thumbnail" && (
          <section className="ws-panel" aria-label="Thumbnail and icon generate">
            <div className="ws-panel-head">
              <div className="heading-with-beta">
                <h2>Thumbnail &amp; Icon Generate</h2>
                <span className="beta-badge">BETA</span>
              </div>
              <p>Describe a high-CTR concept. Game-specific facts come only from the selected Roblox experience.</p>
              <span className="panel-hint">Beta credits apply</span>
            </div>

            {gameContext?.thumbnails.available && (
              <div className="thumb-source">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={String(gameContext.thumbnails.metrics.thumbnailUrl ?? "")} alt={`Current Roblox thumbnail for ${selectedGame?.name ?? "the selected experience"}`} />
                <div>
                  <strong>Current Roblox thumbnail image</strong>
                  <p>Image URL returned by Roblox. Impression metrics are a separate Analytics source and are only shown when Roblox returns them.</p>
                  <small>{gameContext.thumbnailImpressions.available
                    ? `Impressions available: ${Object.entries(gameContext.thumbnailImpressions.metrics).filter(([key]) => key !== "metricCount").map(([key, value]) => `${key}=${value}`).join(" · ")}`
                    : `Impressions unavailable — ${gameContext.thumbnailImpressions.reason ?? "no analytics returned"}`}</small>
                </div>
              </div>
            )}

            <div className="thumb-composer">
              <textarea rows={2} value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="e.g. neon obstacle course with one readable hero mid-jump" aria-label="Thumbnail concept description" />
              <button type="button" className="btn btn-primary" disabled={generating || !idea.trim()} onClick={() => void generateThumbnail()}>{generating ? "Generating…" : "Generate concepts"}</button>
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
                    <CopyButton text={concept.prompt} label="Copy concept" copiedLabel="Copied" message="Concept prompt copied." className="btn btn-secondary btn-sm" />
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <p className="ws-footnote">100% read-only · no bot players · {NON_AFFILIATION}</p>
      </div>
    </main>
  );
}
