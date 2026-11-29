"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { InlineChart, type ChartSpec } from "@/components/InlineChart";
import { MarkdownMessage } from "@/components/MarkdownMessage";
import { showToast } from "@/components/ToastHost";
import type { DataBlock, DataStatus, GameContext, GameThumbnail } from "@/lib/roblox";
import { NON_AFFILIATION } from "@/lib/site";
import { PLAN_TRACKING_DAYS, type SessionUser } from "@/lib/session";
import type { TrackingConfig, TrackingEvent, TrackingEventInput, TrackingPoint, TrackingSnapshot } from "@/lib/tracking";

type Tab = "dashboard" | "chat" | "analytics" | "tracking" | "thumbnail";
type Props = { user: SessionUser; initialTab: Tab; auth?: string; reason?: string };
type Game = { universeId: string; name: string; ownerType?: string; thumbnailUrl?: string };
type GamesState = "loading" | "ready" | "not_connected" | "empty" | "error";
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

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: <path d="M4 11 12 4l8 7v9h-6v-6h-4v6H4v-9Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />,
  },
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

type KpiField = {
  label: string;
  keys: string[];
  sources: Array<keyof GameContext>;
  format?: "integer" | "decimal" | "percent" | "minutes";
};

const KPI_FIELDS: KpiField[] = [
  { label: "Daily active users", keys: ["dailyActiveUsers"], sources: ["analytics"], format: "integer" },
  { label: "Visits", keys: ["visits", "publicVisits"], sources: ["analytics", "metadata"], format: "integer" },
  { label: "Playing now", keys: ["currentlyPlaying"], sources: ["metadata"], format: "integer" },
  { label: "D1 retention", keys: ["forwardD1Retention"], sources: ["analytics"], format: "percent" },
  { label: "D7 retention", keys: ["forwardD7Retention"], sources: ["analytics"], format: "percent" },
  { label: "Avg session", keys: ["averageSessionLengthMinutes", "averagePlayTimeMinutesPerDAU"], sources: ["analytics"], format: "minutes" },
  { label: "Revenue / day", keys: ["dailyRevenue"], sources: ["monetization"], format: "decimal" },
  { label: "ARPU", keys: ["averageRevenuePerUser"], sources: ["monetization"], format: "decimal" },
  { label: "Discovery CTR", keys: ["clickCVR", "impressionCVR"], sources: ["analytics"], format: "percent" },
  { label: "Thumb CTR", keys: ["thumbnailQualifiedPTR"], sources: ["thumbnailImpressions"], format: "percent" },
  { label: "Ad impressions", keys: ["adPublisherImpressions"], sources: ["campaigns"], format: "integer" },
];

const CHART_FIELDS: Array<{ key: string; title: string; type: ChartSpec["type"]; source: keyof GameContext }> = [
  { key: "dailyActiveUsers", title: "Daily active users", type: "retention", source: "analytics" },
  { key: "forwardD1Retention", title: "Day 1 retention", type: "retention", source: "analytics" },
  { key: "clickCVR", title: "Discovery click-through", type: "ctr", source: "analytics" },
  { key: "thumbnailImpressions", title: "Thumbnail impressions", type: "retention", source: "thumbnailImpressions" },
];

const ANALYTICS_WINDOWS = [1, 3, 7, 14, 30];
const ANALYTICS_SOURCE_KEYS = ["metadata", "analytics", "monetization", "campaigns", "thumbnails", "thumbnailImpressions"] as const;
const ANALYTICS_SOURCE_LABELS: Record<(typeof ANALYTICS_SOURCE_KEYS)[number], string> = {
  metadata: "Game metadata",
  analytics: "Roblox Analytics",
  monetization: "Monetization",
  campaigns: "Ad campaigns",
  thumbnails: "Thumbnail images",
  thumbnailImpressions: "Thumbnail impressions",
};
const TRACKING_DURATIONS = [
  { days: 1, label: "24h" },
  { days: 3, label: "3 days" },
  { days: 7, label: "7 days" },
  { days: 14, label: "14 days" },
  { days: 30, label: "30 days" },
];
const TRACKING_INTERVALS = [10, 30, 60];
const TRACKING_RANGES = [
  { hours: 24, label: "Last 24 hours" },
  { hours: 72, label: "Last 3 days" },
  { hours: 168, label: "Last 7 days" },
  { hours: 336, label: "Last 14 days" },
  { hours: 720, label: "Last 30 days" },
];

type MetricPick = { value: string | number | boolean; source: string };

function pickMetric(context: GameContext | null, field: KpiField): MetricPick | null {
  if (!context) return null;
  for (const source of field.sources) {
    const block = context[source] as DataBlock | undefined;
    if (!block) continue;
    for (const key of field.keys) {
      const match = Object.entries(block.metrics).find(([name]) => name.toLowerCase() === key.toLowerCase());
      if (match) return { value: match[1], source: block.source || source };
    }
  }
  return null;
}

function formatMetric(value: string | number | boolean, format: KpiField["format"]): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value.length > 28 ? `${value.slice(0, 25)}…` : value;
  if (format === "percent") return `${Number(value.toFixed(2))}%`;
  if (format === "minutes") return `${Number(value.toFixed(1))}m`;
  if (format === "decimal") {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(value);
}

function buildAnalyticsCharts(context: GameContext | null): ChartSpec[] {
  if (!context) return [];
  const charts: ChartSpec[] = [];
  for (const field of CHART_FIELDS) {
    const block = context[field.source] as DataBlock | undefined;
    const series = block?.seriesByMetric?.[field.key] ?? (block?.metrics[field.key] !== undefined ? block.series : []);
    if (series.length < 2) continue;
    charts.push({
      type: field.type,
      title: field.title,
      points: series.slice(-30).map((point) => ({ label: point.label.slice(5), value: point.value })),
    });
    if (charts.length >= 3) break;
  }
  return charts;
}

type TrackingLiveState = {
  snapshots: TrackingSnapshot[];
  points: TrackingPoint[];
  config?: TrackingConfig;
  events: TrackingEvent[];
  persisted: boolean;
  warning?: string;
  cron?: { secretConfigured: boolean; configured: boolean };
  stats?: { snapshots: number; points: number; events: number };
};

type TrackingSetupForm = {
  days: number;
  intervalMinutes: number;
  rangeHours: number;
};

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

function rangeLabel(hours: number): string {
  return TRACKING_RANGES.find((range) => range.hours === hours)?.label || `Last ${hours} hours`;
}

function formatSlotValue(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

function slotClass(point: TrackingPoint): string {
  if (point.significance === "major" && point.direction === "down") return "slot-cell is-major is-down";
  if (point.significance === "major" && point.direction === "up") return "slot-cell is-major is-up";
  return `slot-cell is-${point.direction}`;
}

function slotArrow(point: TrackingPoint): string {
  if (point.direction === "up") return point.significance === "major" ? "▲" : "↑";
  if (point.direction === "down") return point.significance === "major" ? "▼" : "↓";
  return point.direction === "flat" ? "■" : "•";
}

function pointDeltaText(point: TrackingPoint): string {
  if (point.deltaPercent === undefined) return "Baseline — no prior slot";
  const sign = point.deltaPercent > 0 ? "+" : "";
  const raw = point.delta === undefined ? "" : ` · raw ${point.delta > 0 ? "+" : ""}${formatSlotValue(point.delta)}`;
  return `${sign}${point.deltaPercent.toFixed(2)}%${raw}`;
}

function analyticsNotice(context: GameContext | null, days: number): { title: string; detail: string } | null {
  if (!context?.connected) return null;
  const sourceKeys = ANALYTICS_SOURCE_KEYS;
  const available = sourceKeys.filter((key) => context[key].available);
  if (available.length === sourceKeys.length) return null;

  if (!context.analytics.available) {
    return {
      title: `Analytics returned no daily points for this ${days}-day UTC window`,
      detail: `${available.length} other source(s) still returned values. Roblox reports in UTC daily buckets and can lag by a day; low-traffic experiences may have no rows. Switch the window above or retry later.`,
    };
  }

  const empty = context.analytics.emptyMetrics ?? [];
  const shown = empty.slice(0, 4).join(", ") + (empty.length > 4 ? ` +${empty.length - 4} more` : "");
  return {
    title: `Partial analytics — ${available.length} of ${sourceKeys.length} sources returned values`,
    detail: shown
      ? `No daily points for: ${shown}. Roblox uses UTC daily buckets and may lag by a day; low traffic can leave a short window empty.`
      : "Some sources have no values in this window. Roblox uses UTC daily buckets and may lag by a day.",
  };
}

type BadgeTone = "ok" | "pending" | "warn" | "critical" | "loading";

function statusTone(status: DataStatus | undefined): BadgeTone {
  if (status === "ok") return "ok";
  if (status === "pending" || status === "partial") return "pending";
  if (status === "error") return "critical";
  return "warn";
}

function statusLabel(status: DataStatus | undefined): string {
  if (status === "ok") return "Returned";
  if (status === "pending") return "No data points";
  if (status === "partial") return "Partial";
  if (status === "error") return "Error";
  if (status === "unavailable") return "Unavailable";
  return "Not loaded";
}

function firstUrl(value: unknown): string | undefined {
  return typeof value === "string" && value.startsWith("https://") ? value : undefined;
}

function kpiStatus(
  context: GameContext | null,
  field: KpiField,
  picked: MetricPick | null,
  loading: boolean,
): { label: string; tone: BadgeTone; detail: string } {
  if (picked) return { label: "Returned", tone: "ok", detail: picked.source };
  if (loading) return { label: "Syncing", tone: "loading", detail: "Checking read-only Roblox sources" };
  if (!context) return { label: "Not loaded", tone: "pending", detail: "Refresh / Sync to load values" };
  if (!context.connected) return { label: "Sign in needed", tone: "warn", detail: "Private metrics require Roblox OAuth" };

  for (const source of field.sources) {
    const block = context[source] as DataBlock | undefined;
    if (!block) continue;
    const emptyMatch = block.emptyMetrics?.some((key) => field.keys.some((candidate) => candidate.toLowerCase() === key.toLowerCase()));
    if (emptyMatch || block.status === "pending") {
      return { label: "No data points", tone: "pending", detail: "UTC daily bucket may still be empty" };
    }
    if (block.status === "error" || block.status === "unavailable") {
      return { label: "Unavailable", tone: "warn", detail: block.reason || "Roblox did not return this source" };
    }
  }
  return { label: "No value", tone: "pending", detail: "Roblox returned the source but not this metric" };
}

function metricSummary(block: DataBlock | undefined): string {
  if (!block) return "No source response yet";
  const entries = Object.entries(block.metrics).filter(
    ([key, value]) => key !== "metricCount" && !(typeof value === "string" && value.startsWith("https://")),
  );
  if (!entries.length) return block.reason || "No values returned";
  return entries.slice(0, 3).map(([key, value]) => `${key}=${String(value)}`).join(" · ");
}

export function Dashboard({ user, initialTab, auth, reason }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const messageId = useRef(Date.now());

  const [games, setGames] = useState<Game[]>([]);
  const [gamesState, setGamesState] = useState<GamesState>("loading");
  const [gamesMessage, setGamesMessage] = useState("Loading Roblox experiences…");
  const [selectedId, setSelectedId] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [gameContext, setGameContext] = useState<GameContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState("");
  const [analyticsDays, setAnalyticsDays] = useState(() => PLAN_TRACKING_DAYS[user.plan]);
  const [thumbnail, setThumbnail] = useState<GameThumbnail | null>(null);
  const [thumbnailLoading, setThumbnailLoading] = useState(false);
  const [thumbnailImageFailed, setThumbnailImageFailed] = useState(false);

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

  const [trackingLive, setTrackingLive] = useState<TrackingLiveState | null>(null);
  const [trackingSetup, setTrackingSetup] = useState<TrackingSetupForm>(() => ({
    days: PLAN_TRACKING_DAYS[user.plan],
    intervalMinutes: 10,
    rangeHours: 168,
  }));
  const [savingSetup, setSavingSetup] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [cronSecretConfigured, setCronSecretConfigured] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<TrackingPoint | null>(null);
  const setupDirty = useRef(false);
  const clientId = useRef("");
  const pendingTracking = useRef<TrackingEventInput[]>([]);
  const flushingTracking = useRef(false);
  const previousTab = useRef<Tab>(initialTab);
  const previousGame = useRef("");

  useEffect(() => {
    document.body.classList.add("is-workspace");
    clientId.current = globalThis.crypto?.randomUUID?.() || `client-${Date.now()}`;
    return () => {
      document.body.classList.remove("is-workspace");
      document.body.classList.remove("is-chat-view");
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("is-chat-view", tab === "chat");
    return () => document.body.classList.remove("is-chat-view");
  }, [tab]);

  useEffect(() => {
    if (!selectedPoint) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedPoint(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedPoint]);

  const flushTrackingEvents = useCallback(async () => {
    if (flushingTracking.current || !pendingTracking.current.length) return;
    flushingTracking.current = true;
    const batch = pendingTracking.current.splice(0);
    try {
      const response = await fetch("/api/tracking", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: clientId.current, events: batch }),
        keepalive: true,
      });
      if (!response.ok) throw new Error("Tracking request failed.");
    } catch {
      pendingTracking.current = [...batch, ...pendingTracking.current].slice(0, 100);
    } finally {
      flushingTracking.current = false;
    }
  }, []);

  useEffect(() => {
    const flush = () => void flushTrackingEvents();
    const timer = setInterval(flush, 10_000);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [flushTrackingEvents]);

  const sendTrackingEvent = useCallback((type: string, label: string, detail?: string, value?: number) => {
    const event: TrackingEventInput = {
      id: `${clientId.current || "client"}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      universeId: selectedId,
      clientId: clientId.current || "client",
      type,
      label,
      detail,
      value,
      source: "workspace",
      status: "info",
    };
    pendingTracking.current.push(event);
    void flushTrackingEvents();
  }, [flushTrackingEvents, selectedId]);

  useEffect(() => {
    if (previousTab.current === tab) return;
    previousTab.current = tab;
    sendTrackingEvent("tab_view", `${tab} tab opened`);
  }, [tab, sendTrackingEvent]);

  useEffect(() => {
    if (previousGame.current === selectedId) return;
    previousGame.current = selectedId;
    setupDirty.current = false;
    setSelectedPoint(null);
    if (selectedId) sendTrackingEvent("game_select", "Experience selected", selectedId);
  }, [selectedId, sendTrackingEvent]);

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

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/tracking/config", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { cron?: { secretConfigured?: boolean } };
        setCronSecretConfigured(Boolean(data.cron?.secretConfigured));
      } catch {
        // Status is informational; tracking still works without this probe.
      }
    })();
    return () => controller.abort();
  }, []);

  async function refreshGames() {
    setSyncing(true);
    sendTrackingEvent("games_sync", "Games refreshed");
    const data = await loadGames();
    setSyncing(false);
    if (data?.message) showToast(data.message);
  }

  function updateTrackingSetup(patch: Partial<TrackingSetupForm>) {
    setupDirty.current = true;
    setTrackingSetup((current) => ({ ...current, ...patch }));
  }

  async function applyTrackingSetup() {
    if (!selectedId) {
      showToast("Select an authorized experience before applying tracking setup.");
      return;
    }
    setSavingSetup(true);
    try {
      const response = await fetch("/api/tracking/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          universeId: selectedId,
          universeName: selectedGame?.name,
          ...trackingSetup,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; config?: TrackingConfig; error?: string };
      if (!response.ok || !data.ok || !data.config) {
        throw new Error(data.error || "Tracking setup could not be saved.");
      }
      setupDirty.current = false;
      setTrackingSetup({
        days: data.config.days,
        intervalMinutes: data.config.intervalMinutes,
        rangeHours: data.config.rangeHours,
      });
      setTrackingLive((current) => current ? { ...current, config: data.config } : current);
      sendTrackingEvent(
        "tracking_setup_saved",
        "Tracking setup applied",
        `${data.config.days}-day · ${data.config.intervalMinutes}m check-ins`,
      );
      showToast("Tracking setup saved. The external scheduler will record the next check-in.");
      await loadTrackingStatus();
    } catch (error) {
      showToast((error as Error).message || "Tracking setup could not be saved.");
    } finally {
      setSavingSetup(false);
    }
  }

  const refreshContext = useCallback(async (force = false, signal?: AbortSignal, universeId = selectedId) => {
    if (!universeId) {
      setGameContext(null);
      setContextError("");
      return;
    }
    setContextLoading(true);
    setContextError("");
    try {
      const maxDays = PLAN_TRACKING_DAYS[user.plan];
      const days = Math.max(1, Math.min(maxDays, Math.round(analyticsDays)));
      const params = new URLSearchParams({
        universeId,
        days: String(days),
        t: String(Date.now()),
      });
      if (force) params.set("refresh", "1");
      const response = await fetch(`/api/roblox/context?${params.toString()}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Context request failed.");
      setGameContext((await response.json()) as GameContext);
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        // Keep the last real values on screen. A failed refresh is a badge, not a hold state.
        setContextError("Some read-only sources could not be refreshed. Previously loaded values remain visible.");
      }
    } finally {
      setContextLoading(false);
    }
  }, [analyticsDays, selectedId, user.plan]);

  const loadTrackingStatus = useCallback(async (signal?: AbortSignal, universeId = selectedId, hours = trackingSetup.rangeHours) => {
    if (!universeId) {
      setTrackingLive(null);
      return;
    }
    try {
      const params = new URLSearchParams({
        universeId,
        hours: String(hours),
      });
      const response = await fetch(`/api/tracking?${params.toString()}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Tracking request failed.");
      const data = (await response.json()) as TrackingLiveState;
      setTrackingLive(data);
      setCronSecretConfigured(Boolean(data.cron?.secretConfigured));
      if (data.config && !setupDirty.current) {
        setTrackingSetup({
          days: data.config.days,
          intervalMinutes: data.config.intervalMinutes,
          rangeHours: data.config.rangeHours,
        });
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") setTrackingLive(null);
    }
  }, [selectedId, trackingSetup.rangeHours]);

  const loadThumbnail = useCallback(async (universeId = selectedId, signal?: AbortSignal) => {
    if (!universeId) {
      setThumbnail(null);
      setThumbnailImageFailed(false);
      return;
    }
    setThumbnailLoading(true);
    try {
      const params = new URLSearchParams({ universeId, t: String(Date.now()) });
      const response = await fetch(`/api/roblox/thumbnail?${params.toString()}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Thumbnail request failed.");
      setThumbnail((await response.json()) as GameThumbnail);
      setThumbnailImageFailed(false);
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setThumbnail({
          universeId,
          available: false,
          status: "unavailable",
          imageUrls: [],
          imageCount: 0,
          source: "thumbnails/v1/games/multiget/thumbnails",
          reason: "The thumbnail lookup failed. Retry to ask Roblox again.",
          diagnostics: [],
        });
        setThumbnailImageFailed(false);
      }
    } finally {
      setThumbnailLoading(false);
    }
  }, [selectedId]);

  const syncWorkspace = useCallback(async () => {
    setSyncing(true);
    try {
      const gamesData = await loadGames();
      const targetId = gamesData?.games?.find((game) => game.universeId === selectedId)?.universeId
        || gamesData?.games?.[0]?.universeId
        || selectedId;
      await Promise.all([
        refreshContext(true, undefined, targetId),
        loadTrackingStatus(undefined, targetId),
        targetId ? loadThumbnail(targetId) : Promise.resolve(),
      ]);
      showToast("Read-only sources synced. Only values Roblox returned are shown.");
    } finally {
      setSyncing(false);
    }
  }, [loadGames, loadThumbnail, loadTrackingStatus, refreshContext, selectedId]);

  async function recordCheckIn() {
    if (!selectedId || checkingIn) return;
    setCheckingIn(true);
    sendTrackingEvent("manual_check_in", "Manual read-only check-in requested", games.find((game) => game.universeId === selectedId)?.name);
    try {
      const response = await fetch("/api/tracking/check-now", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ universeId: selectedId }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; reason?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "Check-in failed.");
      showToast("Read-only check-in recorded from live Roblox data.");
      await loadTrackingStatus();
    } catch (error) {
      sendTrackingEvent("manual_check_in_error", "Manual check-in failed", (error as Error).message);
      showToast((error as Error).message || "Check-in failed.");
    } finally {
      setCheckingIn(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refreshContext(false, controller.signal);
    void loadTrackingStatus(controller.signal);
    return () => controller.abort();
  }, [refreshContext, loadTrackingStatus]);

  useEffect(() => {
    if (!selectedId || (tab !== "analytics" && tab !== "tracking" && tab !== "thumbnail")) return;
    const timer = setInterval(() => {
      void refreshContext();
      void loadTrackingStatus();
      if (tab === "thumbnail") void loadThumbnail();
    }, 60_000);
    return () => clearInterval(timer);
  }, [selectedId, tab, refreshContext, loadTrackingStatus, loadThumbnail]);

  useEffect(() => {
    setThumbnail(null);
    setThumbnailImageFailed(false);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || tab !== "thumbnail") return;
    const controller = new AbortController();
    void loadThumbnail(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, tab, loadThumbnail]);

  useEffect(() => {
    if (!selectedId || typeof EventSource === "undefined") return;
    const source = new EventSource(`/api/tracking/stream?universeId=${selectedId}`);
    source.addEventListener("update", () => { void loadTrackingStatus(); });
    return () => source.close();
  }, [selectedId, loadTrackingStatus]);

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
      sendTrackingEvent("chat_error", "Chat request failed", (error as Error).message);
      if (assistantId !== undefined) {
        update({ error: (error as Error).message, streaming: false, generating: false });
      }
      setActionStep(null);
    }
  }

  function send() {
    const message = input.trim();
    if (!message || actionStep) return;
    sendTrackingEvent("chat_send", "Chat prompt sent", selectedGame?.name);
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
    sendTrackingEvent("fix_prompt", "Fix prompt requested", selectedGame?.name);
    const previous = [...messages].reverse().find((item) => item.role === "user");
    setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, generating: true, fixPrompt: "" } : item)));
    void runChat(previous?.text || SAMPLE_PROMPT, "fix-prompt", message.id);
  }

  function generateFixPromptForPoint(point: TrackingPoint) {
    if (actionStep) return;
    sendTrackingEvent("slot_fix_prompt", "Interval drop fix prompt requested", `${point.metricLabel} ${pointDeltaText(point)}`);
    const message = [
      `Generate a Claude / Ropilot fix prompt for ${selectedGame?.name || "this Roblox experience"} (universeId ${selectedId || "none"}).`,
      `A tracked interval ${point.direction === "down" ? "drop" : "change"} was recorded at ${point.at}: ${point.metricLabel} went from ${point.previousValue ?? "unavailable"} to ${point.value} (${pointDeltaText(point)}).`,
      `Metric key: ${point.metricKey}. Source: ${point.source}. Slot start: ${point.slotStart}.`,
      point.context ? `Server-provided read-only context: ${point.context}` : "",
      "Focus on a ToS-safe diagnosis and one clean reversible fix. No bots, fake players or engagement manipulation. Treat unavailable metrics as unavailable.",
    ].filter(Boolean).join(" ");

    const userId = messageId.current + 1;
    const assistantId = messageId.current + 2;
    messageId.current = assistantId;
    setMessages((current) => [
      ...current,
      { id: userId, role: "user", text: message },
      { id: assistantId, role: "assistant", text: "", generating: true, fixPrompt: "" },
    ]);
    setInput("");
    setSelectedPoint(null);
    setTab("chat");
    void runChat(message, "fix-prompt", assistantId);
  }

  async function generateThumbnail() {
    const text = idea.trim();
    if (!text || generating) return;
    sendTrackingEvent("thumbnail_generate", "Thumbnail concepts requested", selectedGame?.name);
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
      sendTrackingEvent("thumbnail_error", "Thumbnail request failed", (error as Error).message);
      setThumbNote(`Error: ${(error as Error).message}`);
    } finally {
      setGenerating(false);
    }
  }

  const analyticsCharts = useMemo(() => buildAnalyticsCharts(gameContext), [gameContext]);
  const analyticsKpis = useMemo(
    () => KPI_FIELDS.map((field) => {
      const picked = pickMetric(gameContext, field);
      return { field, picked, display: picked ? formatMetric(picked.value, field.format) : "—" };
    }),
    [gameContext],
  );
  const currentThumbnailUrl = thumbnail?.thumbnailUrl
    || firstUrl(gameContext?.thumbnails.metrics.thumbnailUrl)
    || selectedGame?.thumbnailUrl;
  const thumbnailStatus = thumbnail?.status ?? gameContext?.thumbnails.status ?? "unavailable";
  const thumbnailReason = thumbnail?.reason ?? gameContext?.thumbnails.reason ?? "No thumbnail URL has been returned yet.";
  const activeDuration = Math.min(trackingSetup.days, trackingDays);
  const selectedAnalyticsDays = Math.min(analyticsDays, trackingDays);
  const partialNotice = useMemo(
    () => analyticsNotice(gameContext, selectedAnalyticsDays),
    [gameContext, selectedAnalyticsDays],
  );
  const liveEvents = trackingLive?.events ?? gameContext?.trackingEvents ?? [];
  const trackingSeries = trackingLive?.snapshots?.length
    ? trackingLive.snapshots.map((snapshot) => ({ label: `D${snapshot.day}`, value: snapshot.value }))
    : gameContext?.tracking.series ?? [];
  const allPoints = trackingLive?.points ?? [];
  const visiblePoints = useMemo(() => allPoints.slice(-600), [allPoints]);
  const windowOptions = ANALYTICS_WINDOWS.filter((days) => days <= trackingDays);
  const durationOptions = TRACKING_DURATIONS.filter((option) => option.days <= trackingDays);

  const authLabel =
    auth === "live"
      ? { text: "Live read-only Roblox connection active", tone: "good" }
      : auth === "error"
        ? { text: `Connection issue: ${reason || "please try again"}.`, tone: "critical" }
        : { text: "Not connected — demo workspace, no Roblox data loaded", tone: "warn" };

  return (
    <main className={`ws-shell${collapsed ? " is-collapsed" : ""}${drawerOpen ? " drawer-open" : ""}${tab === "chat" ? " is-chat" : ""}`}>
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
            {tab === "dashboard" ? (
              <h1 className="ws-topbar-title">Dashboard</h1>
            ) : (
              <span className="ws-topbar-section">{TABS.find((item) => item.id === tab)?.label}</span>
            )}
          </div>
          <div className="ws-topbar-meta">
            <span className="ws-context-pill">{contextLabel}</span>
            <span className={`ws-status ws-status--${authLabel.tone}`}><span /> {authLabel.text}</span>
          </div>
        </header>

        {tab === "dashboard" && (
          <section className="ws-panel ws-home" aria-label="Dashboard">
            <div className="ws-panel-head">
              <div>
                <h2 className="home-greeting">Good to see you, <span className="text-gradient">{user.username}</span></h2>
                <p>Live read-only status for your selected Roblox experience.</p>
              </div>
              <span className="panel-hint">{user.plan} · Day 1–{trackingDays}</span>
            </div>
            <div className="home-grid">
              <article className="home-card">
                <span className="home-card-label">Active experience</span>
                <strong>{selectedGame?.name ?? "No experience selected"}</strong>
                <small>{selectedGame ? selectedGame.universeId : gamesMessage}</small>
                <button type="button" className="home-card-action" onClick={() => setTab("chat")}>Open Chat →</button>
              </article>
              <article className="home-card">
                <span className="home-card-label">Analytics</span>
                <strong>{contextLoading ? "Syncing…" : gameContext && ANALYTICS_SOURCE_KEYS.some((key) => gameContext[key].available) ? "Available data" : "No data points yet"}</strong>
                <small>{gameContext && ANALYTICS_SOURCE_KEYS.some((key) => gameContext[key].available) ? "Partial values are shown — never estimated" : "Refresh / Sync to check read-only sources"}</small>
                <button type="button" className="home-card-action" onClick={() => setTab("analytics")}>View Analytics →</button>
              </article>
              <article className="home-card">
                <span className="home-card-label">Tracking</span>
                <strong>{String(gameContext?.tracking.metrics.before ?? "—")} → {String(gameContext?.tracking.metrics.after ?? "—")}</strong>
                <small>{gameContext?.tracking.available ? String(gameContext.tracking.metrics.deltaPercent ?? "") || "Baseline recorded" : "Day 1 starts on first view"}</small>
                <button type="button" className="home-card-action" onClick={() => setTab("tracking")}>View Tracking →</button>
              </article>
              <article className="home-card">
                <span className="home-card-label">Next best action</span>
                <strong>{gamesState === "ready" ? "Ask a growth question" : "Connect your Roblox account"}</strong>
                <small>{gamesState === "ready" ? "Answers stay grounded in returned Roblox data." : "One sign-in grants read-only access to approved experiences."}</small>
                {gamesState === "ready"
                  ? <button type="button" className="home-card-action" onClick={() => setTab("chat")}>Start diagnosis →</button>
                  : <a className="home-card-action" href="/login">Sign in with Roblox →</a>}
              </article>
            </div>
          </section>
        )}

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
          <section className="ws-panel analytics-panel" aria-label="Analytics">
            <div className="ws-panel-head compact-head">
              <div>
                <h2>Live analytics</h2>
                {selectedGame && <p>{selectedGame.name} · UTC daily window ending today</p>}
              </div>
              <div className="analytics-window-controls">
                <label className="ws-control">
                  <span>Time window</span>
                  <select
                    value={Math.min(analyticsDays, trackingDays)}
                    onChange={(event) => setAnalyticsDays(Number(event.target.value))}
                    aria-label="Analytics time window"
                  >
                    {windowOptions.map((days) => (
                      <option key={days} value={days}>{days === 1 ? "24h" : `${days} days`}</option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn btn-secondary btn-sm" disabled={syncing || contextLoading} onClick={() => void syncWorkspace()}>
                  {syncing || contextLoading ? "Syncing…" : "Refresh / Sync"}
                </button>
              </div>
            </div>

            {contextError && (
              <div className="analytics-state analytics-state--warn">
                <span className="metric-badge metric-badge--pending">Refresh issue</span>
                <span>{contextError}</span>
              </div>
            )}

            {!gameContext?.connected && (
              <div className="analytics-banner">
                <span>Private analytics need read-only Roblox OAuth. Public values below load immediately when Roblox returns them.</span>
                <a className="btn btn-primary btn-sm" href="/login">Sign in with Roblox</a>
              </div>
            )}

            {partialNotice && (
              <div className="analytics-partial">
                <strong>{partialNotice.title}</strong>
                <p>{partialNotice.detail}</p>
              </div>
            )}

            <div className="analytics-status-row" aria-label="Roblox source status">
              {ANALYTICS_SOURCE_KEYS.map((source) => {
                const block = gameContext?.[source] as DataBlock | undefined;
                return (
                  <span key={source} className={`source-pill source-pill--${block ? statusTone(block.status) : "pending"}`}>
                    <b>{ANALYTICS_SOURCE_LABELS[source]}</b>
                    {block ? statusLabel(block.status) : "Not loaded"}
                  </span>
                );
              })}
            </div>

            <div className="kpi-grid">
              {analyticsKpis.map(({ field, picked, display }) => {
                const state = kpiStatus(gameContext, field, picked, contextLoading);
                return (
                  <article key={field.label} className={`kpi-card${picked ? " is-live" : ""}`}>
                    <div className="kpi-card-head">
                      <span className="kpi-label">{field.label}</span>
                      <span className={`metric-badge metric-badge--${state.tone}`} title={state.detail}>{state.label}</span>
                    </div>
                    <strong className="kpi-value">{display}</strong>
                    <small>{state.detail}</small>
                  </article>
                );
              })}
            </div>

            <div className="analytics-data-head">
              <h3>Available right now</h3>
              <span>Only real Roblox values · no estimates · no bot data</span>
            </div>
            <div className="analytics-data-grid">
              {ANALYTICS_SOURCE_KEYS.map((source) => {
                const block = gameContext?.[source] as DataBlock | undefined;
                const tone = block ? statusTone(block.status) : "pending";
                return (
                  <article key={source} className={`analytics-data-card is-${tone}`}>
                    <div className="analytics-data-card-head">
                      <strong>{ANALYTICS_SOURCE_LABELS[source]}</strong>
                      <span className={`metric-badge metric-badge--${tone}`}>{block ? statusLabel(block.status) : "Not loaded"}</span>
                    </div>
                    <p>{metricSummary(block)}</p>
                    {block?.reason && <small>{block.reason}</small>}
                  </article>
                );
              })}
            </div>

            {analyticsCharts.length > 0 ? (
              <div className="analytics-charts">
                {analyticsCharts.map((chart, index) => <InlineChart key={`${chart.title}-${index}`} spec={chart} />)}
              </div>
            ) : (
              <div className="analytics-chart-empty">No daily Roblox series returned yet — KPI cards and source cards show only values Roblox provided.</div>
            )}

            <details className="analytics-sources">
              <summary>Sources &amp; diagnostics</summary>
              <div className="analytics-source-list">
                {ANALYTICS_SOURCE_KEYS.map((source) => {
                  const block = gameContext?.[source] as DataBlock | undefined;
                  if (!block) return null;
                  return (
                    <span key={source} className={`source-pill source-pill--${statusTone(block.status)}`}>
                      <b>{source}</b> {block.status}
                      {block.httpStatus ? ` · HTTP ${block.httpStatus}` : ""}
                      {block.reason ? ` · ${block.reason}` : ""}
                    </span>
                  );
                })}
              </div>
            </details>
          </section>
        )}

        {tab === "tracking" && (
          <section className="ws-panel" aria-label="Tracking">
            <div className="ws-panel-head compact-head">
              <div>
                <h2>Interval tracking · up to 30 days</h2>
                {selectedGame && <p>{selectedGame.name} · real Roblox snapshots only</p>}
              </div>
              <span className="panel-hint">{user.plan} · Day 1–{trackingDays}</span>
            </div>

            <div className="tracking-controls">
              <label className="ws-control tracking-experience">
                <span>Connected experience</span>
                <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={gamesState !== "ready"} aria-label="Tracking experience">
                  {games.length
                    ? games.map((game) => (
                        <option key={game.universeId} value={game.universeId}>{game.name} · {game.universeId}</option>
                      ))
                    : <option value="">No experience selected</option>}
                </select>
              </label>
              <label className="ws-control">
                <span>Tracking duration</span>
                <select value={activeDuration} onChange={(event) => updateTrackingSetup({ days: Number(event.target.value) })} aria-label="Tracking duration">
                  {durationOptions.map((option) => (
                    <option key={option.days} value={option.days}>{option.label}</option>
                  ))}
                </select>
              </label>
              <label className="ws-control">
                <span>Check interval</span>
                <select value={TRACKING_INTERVALS.includes(trackingSetup.intervalMinutes) ? trackingSetup.intervalMinutes : 10} onChange={(event) => updateTrackingSetup({ intervalMinutes: Number(event.target.value) })} aria-label="Check interval">
                  {TRACKING_INTERVALS.map((minutes) => (
                    <option key={minutes} value={minutes}>{minutes} minutes</option>
                  ))}
                </select>
              </label>
              <label className="ws-control">
                <span>Time range</span>
                <select value={TRACKING_RANGES.some((range) => range.hours === trackingSetup.rangeHours) ? trackingSetup.rangeHours : 168} onChange={(event) => updateTrackingSetup({ rangeHours: Number(event.target.value) })} aria-label="Tracking time range">
                  {TRACKING_RANGES.map((range) => (
                    <option key={range.hours} value={range.hours}>{range.label}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-primary tracking-apply" disabled={savingSetup || !selectedId} onClick={() => void applyTrackingSetup()}>
                {savingSetup ? "Saving…" : "Apply setup"}
              </button>
              <button type="button" className="btn btn-secondary tracking-check-now" disabled={checkingIn || !selectedId} onClick={() => void recordCheckIn()}>
                {checkingIn ? "Checking…" : "Check in now"}
              </button>
            </div>
            <p className="tracking-manual-note">Check in now records one read-only Roblox value immediately. Continuous offline tracking still needs the external scheduler below.</p>

            <div className={`tracking-cron-note${cronSecretConfigured ? " is-ready" : ""}`}>
              <span className="tracking-cron-dot" />
              <div>
                <strong>{cronSecretConfigured ? "External scheduler credentials detected" : "External scheduler not configured yet"}</strong>
                <p>
                  True 24/7 offline tracking needs an external scheduler/cron calling <code>/api/tracking/tick</code> every {trackingSetup.intervalMinutes} minutes.
                  Set <code>TRACKING_CRON_SECRET</code> and keep this tab closed if you like — check-ins run server-side.
                </p>
              </div>
            </div>

            <div className="tracking-live">
              <span className={`tracking-live-dot${trackingLive ? " is-live" : ""}`} />
              <strong>{trackingLive ? "Live" : "Connecting"}</strong>
              <small>{trackingLive ? (trackingLive.persisted ? "Persisted server-side" : trackingLive.warning || "Memory only") : "Opening live update stream…"}</small>
            </div>

            {trackingLive?.config?.lastTickAt && (
              <p className="tracking-tick-meta">
                Last check-in {new Date(trackingLive.config.lastTickAt).toLocaleString()}
                {trackingLive.config.nextTickAt ? ` · next ${new Date(trackingLive.config.nextTickAt).toLocaleString()}` : ""}
              </p>
            )}
            {trackingLive?.config?.lastError && <p className="tracking-tick-error">{trackingLive.config.lastError}</p>}

            {gameContext?.tracking.available || trackingLive?.snapshots.length ? (
              <>
                <div className="tracking-summary">
                  <article><span>Before · {String(gameContext?.tracking.metrics.baselineDate ?? "Day 1")}</span><strong>{String(gameContext?.tracking.metrics.before ?? trackingLive?.snapshots[0]?.value ?? "—")}</strong><small>Day 1 real baseline</small></article>
                  <article className="tracking-arrow" aria-hidden="true">→</article>
                  <article><span>After · {String(gameContext?.tracking.metrics.latestDate ?? "latest")}</span><strong>{String(gameContext?.tracking.metrics.after ?? trackingLive?.snapshots[trackingLive.snapshots.length - 1]?.value ?? "—")}</strong><small>Latest real snapshot</small></article>
                  <article className="tracking-delta"><span>Delta</span><strong>{String(gameContext?.tracking.metrics.delta ?? "—")}</strong><small>{String(gameContext?.tracking.metrics.deltaPercent ?? "—")} · {String(gameContext?.tracking.metrics.metric ?? "returned metric")}</small></article>
                </div>
                <p className="tracking-note">
                  {gameContext?.tracking.diagnostics.map((item) => item.message).join(" ")} {String(gameContext?.tracking.metrics.persistence ?? "")}.
                  Snapshots are read-only Roblox values, never estimates.
                </p>
              </>
            ) : (
              <div className="ws-empty-state">
                <strong>No daily snapshots yet</strong>
                <p>{gameContext?.tracking.reason ?? "Connect Roblox and select a real experience to start daily check-ins."}</p>
              </div>
            )}

            <div className="tracking-days-head"><h3>Day 1 → Day {activeDuration}</h3><span>Duration {activeDuration === 1 ? "24h" : `${activeDuration} days`} · {user.plan} supports {trackingDays}</span></div>
            <div className="day-grid">
              {Array.from({ length: 30 }, (_, index) => index + 1).map((day) => (
                <div
                  key={day}
                  className={`day-cell${day > activeDuration ? " is-locked" : ""}`}
                  title={day > trackingDays ? "Upgrade to unlock" : day > activeDuration ? "Outside selected duration" : `Day ${day}`}
                >
                  <span>D{day}</span>
                  <strong>{trackingSeries.find((point) => point.label === `D${day}`)?.value ?? "—"}</strong>
                </div>
              ))}
            </div>

            <div className="slot-head">
              <h3>Interval slots · {rangeLabel(trackingSetup.rangeHours)}</h3>
              <span>{visiblePoints.length}{allPoints.length > visiblePoints.length ? ` of ${allPoints.length}` : ""} recorded · <i className="slot-legend slot-legend--down" /> drop <i className="slot-legend slot-legend--up" /> spike</span>
            </div>
            {visiblePoints.length ? (
              <div className="slot-grid">
                {visiblePoints.map((point) => (
                  <button
                    key={point.id}
                    type="button"
                    className={slotClass(point)}
                    onClick={() => setSelectedPoint(point)}
                    title={`${point.metricLabel} · ${new Date(point.at).toLocaleString()} · ${pointDeltaText(point)}`}
                  >
                    <span>{new Date(point.slotStart).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <strong>{formatSlotValue(point.value)}</strong>
                    <small>{slotArrow(point)}</small>
                  </button>
                ))}
              </div>
            ) : (
              <div className="ws-empty-state">
                <strong>No interval check-ins in this range</strong>
                <p>Apply the setup above and let the scheduler call <code>/api/tracking/tick</code>. Significant drops turn red; significant ups turn green.</p>
              </div>
            )}

            <div className="tracking-events">
              <h3>Recent activity</h3>
              {liveEvents.length ? (
                <ul>
                  {liveEvents.slice(0, 6).map((event) => (
                    <li key={event.id}>
                      <span className={`event-kind event-kind--${event.status}`}>{event.type}</span>
                      <strong>{event.label}</strong>
                      <small>{new Date(event.at).toLocaleTimeString()}{event.detail ? ` · ${event.detail}` : ""}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Interactions and check-ins will appear here as they happen.</p>
              )}
            </div>

            {selectedPoint && (
              <div className="slot-detail-backdrop" role="presentation" onClick={() => setSelectedPoint(null)}>
                <aside className="slot-detail" role="dialog" aria-modal="true" aria-label="Interval check-in details" onClick={(event) => event.stopPropagation()}>
                  <div className="slot-detail-head">
                    <div>
                      <span className="slot-detail-kicker">{slotArrow(selectedPoint)} {selectedPoint.direction} · {selectedPoint.significance === "major" ? "significant" : "normal"}</span>
                      <h3>{selectedPoint.metricLabel}</h3>
                      <p>{new Date(selectedPoint.at).toLocaleString()} · slot {new Date(selectedPoint.slotStart).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
                    </div>
                    <button type="button" className="ws-icon-btn" aria-label="Close details" onClick={() => setSelectedPoint(null)}>×</button>
                  </div>

                  <div className="slot-detail-value">
                    <span>Recorded value</span>
                    <strong>{formatSlotValue(selectedPoint.value)}</strong>
                    <small>Before {selectedPoint.previousValue === undefined ? "—" : formatSlotValue(selectedPoint.previousValue)} · delta {pointDeltaText(selectedPoint)}</small>
                  </div>

                  <dl className="slot-metrics">
                    {Object.entries(selectedPoint.metrics).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{String(value)}</dd>
                      </div>
                    ))}
                  </dl>

                  {selectedPoint.context && <p className="slot-context"><b>Context</b> {selectedPoint.context}</p>}

                  {selectedPoint.significance === "major" && selectedPoint.direction === "down" ? (
                    <button type="button" className="btn btn-primary slot-fix-btn" disabled={Boolean(actionStep)} onClick={() => generateFixPromptForPoint(selectedPoint)}>
                      Generate Fix Prompt for Claude / Ropilot
                    </button>
                  ) : (
                    <p className="slot-detail-hint">Fix prompts are generated for significant down slots. Other slots are available for inspection only.</p>
                  )}
                </aside>
              </div>
            )}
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

            <div className={`thumb-current${currentThumbnailUrl && !thumbnailImageFailed ? " is-loaded" : " is-empty"}`}>
              <div className="thumb-current-frame">
                {currentThumbnailUrl && !thumbnailImageFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={currentThumbnailUrl}
                    src={currentThumbnailUrl}
                    alt={`Current Roblox thumbnail for ${selectedGame?.name ?? "the selected experience"}`}
                    onLoad={() => setThumbnailImageFailed(false)}
                    onError={() => setThumbnailImageFailed(true)}
                  />
                ) : (
                  <div className="thumb-current-fallback" aria-label="Roblox thumbnail unavailable">
                    <span>Roblox thumbnail</span>
                    <small>{thumbnailLoading ? "Loading…" : "Waiting for image URL"}</small>
                  </div>
                )}
              </div>
              <div className="thumb-current-copy">
                <div className="thumb-current-head">
                  <strong>Current Roblox thumbnail image</strong>
                  <span className={`metric-badge metric-badge--${thumbnailLoading ? "loading" : statusTone(thumbnailStatus)}`}>
                    {thumbnailLoading ? "Syncing" : statusLabel(thumbnailStatus)}
                  </span>
                </div>
                <p>Live image from the read-only Roblox Thumbnails API. Shown here before any new concepts are generated.</p>
                <small>
                  {thumbnailImageFailed && currentThumbnailUrl
                    ? "Roblox returned an image URL, but the browser could not load it. Retry the thumbnail sync."
                    : thumbnailReason}
                </small>
                {thumbnail?.state && <small>Roblox state: {thumbnail.state} · images: {thumbnail.imageCount}</small>}
                <small>{gameContext?.thumbnailImpressions.available
                  ? `Impressions available: ${Object.entries(gameContext.thumbnailImpressions.metrics).filter(([key]) => key !== "metricCount").map(([key, value]) => `${key}=${value}`).join(" · ")}`
                  : `Impressions unavailable — ${gameContext?.thumbnailImpressions.reason ?? "no analytics returned"}`}</small>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm thumb-retry"
                  disabled={thumbnailLoading || !selectedId}
                  onClick={() => void loadThumbnail(selectedId, undefined)}
                >
                  {thumbnailLoading ? "Retrying…" : "Retry thumbnail"}
                </button>
              </div>
            </div>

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
