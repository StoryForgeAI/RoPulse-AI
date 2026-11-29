import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Server-side tracking with atomic, queued persistence and a live update bus.
 *
 * Two kinds of data are tracked here:
 * - Roblox snapshots: real read-only values fetched from Roblox, never estimates.
 * - Product events: local UI actions such as tab views, game selection and chat sends.
 *
 * Local/dev deployments write to `.data/tracking-snapshots.json` and
 * `.data/tracking-events.json`. Ephemeral hosts keep both in memory and expose
 * an explicit warning instead of pretending data was persisted.
 */

export type TrackingSnapshot = {
  date: string;
  day: number;
  value: number;
  metricKey: string;
  metricLabel: string;
  source: string;
  recordedAt: string;
  priority: number;
};

export type TrackingEventStatus = "ok" | "warn" | "error" | "info";

export type TrackingEvent = {
  id: string;
  universeId: string;
  clientId: string;
  type: string;
  label: string;
  detail?: string;
  value?: number;
  at: string;
  source: string;
  status: TrackingEventStatus;
};

export type TrackingUpdate = {
  universeId: string;
  kind: "event" | "snapshot";
  at: string;
  event?: TrackingEvent;
  snapshot?: TrackingSnapshot;
};

type TrackingStore = {
  version: 2;
  games: Record<string, TrackingSnapshot[]>;
  events: TrackingEvent[];
};

type LegacyStore = {
  version?: number;
  games?: Record<string, TrackingSnapshot[]>;
  events?: TrackingEvent[];
};

type TrackingGlobal = typeof globalThis & {
  __ropulseTrackingStore?: TrackingStore;
  __ropulseTrackingLoaded?: boolean;
  __ropulseTrackingLoad?: Promise<void>;
  __ropulseTrackingQueue?: Promise<unknown>;
  __ropulseTrackingWarning?: string;
  __ropulseTrackingListeners?: Set<(update: TrackingUpdate) => void>;
};

const MAX_SNAPSHOTS = 30;
const MAX_EVENTS = 600;

const globalStore = globalThis as TrackingGlobal;
const store: TrackingStore = globalStore.__ropulseTrackingStore ?? { version: 2, games: {}, events: [] };
store.version = 2;
store.games ||= {};
store.events ||= [];
globalStore.__ropulseTrackingStore = store;
globalStore.__ropulseTrackingListeners ??= new Set();

function snapshotPath(): string {
  return path.join(process.cwd(), ".data", "tracking-snapshots.json");
}

function eventPath(): string {
  return path.join(process.cwd(), ".data", "tracking-events.json");
}

function cleanUniverseId(universeId: string): string {
  return String(universeId || "").replace(/\D/g, "").slice(0, 20);
}

function cleanText(value: unknown, max = 120): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, max) : undefined;
}

function cleanType(value: unknown): string {
  return (cleanText(value, 60) || "event").replace(/[^a-zA-Z0-9_.:-]/g, "_").toLowerCase();
}

function cleanStatus(value: unknown): TrackingEventStatus {
  return value === "warn" || value === "error" || value === "info" ? value : "ok";
}

function dateToDay(date: string, baseline: string): number {
  const first = Date.parse(`${baseline}T00:00:00Z`);
  const current = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(current)) return 1;
  return Math.max(1, Math.floor((current - first) / 86_400_000) + 1);
}

function allowedSnapshots(maxSnapshots: number): number {
  return Math.max(1, Math.min(MAX_SNAPSHOTS, Math.floor(maxSnapshots) || MAX_SNAPSHOTS));
}

/** Keeps Day 1 and the newest allowed snapshots even after long tracking runs. */
function normalizeSnapshots(rows: TrackingSnapshot[], maxSnapshots: number): TrackingSnapshot[] {
  const byDate = new Map<string, TrackingSnapshot>();
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!row || typeof row.date !== "string" || !Number.isFinite(row.value)) continue;
    const existing = byDate.get(row.date);
    if (!existing || Number(row.priority ?? 0) >= Number(existing.priority ?? 0)) byDate.set(row.date, row);
  }
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return [];
  const limit = allowedSnapshots(maxSnapshots);
  const kept = sorted.length > limit ? [sorted[0], ...sorted.slice(-(limit - 1))] : sorted;
  const baseline = kept[0].date;
  return kept.map((row) => ({ ...row, day: dateToDay(row.date, baseline) }));
}

function normalizeStore(parsed: LegacyStore): TrackingStore {
  if (parsed.version === 1 || parsed.version === 2) {
    const games = parsed.games && typeof parsed.games === "object" ? parsed.games : {};
    const normalizedGames: Record<string, TrackingSnapshot[]> = {};
    for (const [id, rows] of Object.entries(games)) {
      normalizedGames[id] = normalizeSnapshots(Array.isArray(rows) ? rows : [], MAX_SNAPSHOTS);
    }
    return {
      version: 2,
      games: normalizedGames,
      events: Array.isArray(parsed.events) ? parsed.events.slice(-MAX_EVENTS) : [],
    };
  }
  return { version: 2, games: {}, events: [] };
}

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      globalStore.__ropulseTrackingWarning = `Tracking data is in memory only because ${path.basename(file)} could not be read.`;
    }
    return undefined;
  }
}

async function writeJson(file: string, value: unknown): Promise<boolean> {
  const temp = `${file}.${process.pid}.tmp`;
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(temp, payload, "utf8");
      await fs.rename(temp, file);
    } catch {
      await fs.writeFile(file, payload, "utf8");
      await fs.unlink(temp).catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

async function ensureLoaded(): Promise<void> {
  if (globalStore.__ropulseTrackingLoaded) return;
  if (!globalStore.__ropulseTrackingLoad) {
    globalStore.__ropulseTrackingLoad = (async () => {
      const [snapshotData, eventData] = await Promise.all([
        readJson<LegacyStore>(snapshotPath()),
        readJson<TrackingEvent[]>(eventPath()),
      ]);
      if (snapshotData) {
        const normalized = normalizeStore(snapshotData);
        store.games = normalized.games;
        store.events = normalized.events;
      }
      if (Array.isArray(eventData)) {
        const seen = new Set(store.events.map((event) => event.id));
        for (const event of eventData.slice(-MAX_EVENTS)) {
          if (!event || typeof event.id !== "string" || seen.has(event.id)) continue;
          seen.add(event.id);
          store.events.push(event);
        }
        store.events = store.events.slice(-MAX_EVENTS);
      }
      globalStore.__ropulseTrackingLoaded = true;
    })();
  }
  await globalStore.__ropulseTrackingLoad;
}

/** Serializes reads and writes so a page load cannot clobber an in-flight event. */
function enqueue<T>(task: () => Promise<T> | T): Promise<T> {
  const previous = globalStore.__ropulseTrackingQueue ?? Promise.resolve();
  const result = previous.then(task, task);
  globalStore.__ropulseTrackingQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function persistAll(): Promise<void> {
  const snapshotsOk = await writeJson(snapshotPath(), { version: 2, games: store.games });
  const eventsOk = await writeJson(eventPath(), store.events);
  if (snapshotsOk && eventsOk) {
    globalStore.__ropulseTrackingWarning = undefined;
  } else {
    globalStore.__ropulseTrackingWarning =
      "Tracking data is in memory only because this host cannot write the server-side snapshot files.";
  }
}

async function commit<T>(mutate: () => T): Promise<T> {
  return enqueue(async () => {
    await ensureLoaded();
    const result = mutate();
    await persistAll();
    return result;
  });
}

function notify(update: TrackingUpdate): void {
  for (const listener of globalStore.__ropulseTrackingListeners ?? []) {
    try {
      listener(update);
    } catch {
      // A broken SSE client must never block tracking writes.
    }
  }
}

function upsertEventUnsafe(input: {
  id?: string;
  universeId?: string;
  clientId?: string;
  type?: string;
  label?: string;
  detail?: string;
  value?: number;
  at?: string;
  source?: string;
  status?: TrackingEventStatus;
}): TrackingEvent {
  const event: TrackingEvent = {
    id: cleanText(input.id, 140) || randomUUID(),
    universeId: cleanUniverseId(input.universeId ?? ""),
    clientId: cleanText(input.clientId, 80) || "server",
    type: cleanType(input.type),
    label: cleanText(input.label) || "Tracking event",
    detail: cleanText(input.detail, 240),
    value: Number.isFinite(input.value) ? input.value : undefined,
    at: input.at || new Date().toISOString(),
    source: cleanText(input.source, 60) || "server",
    status: cleanStatus(input.status),
  };
  const existing = store.events.findIndex((item) => item.id === event.id);
  if (existing >= 0) store.events[existing] = event;
  else store.events.push(event);
  store.events = store.events.slice(-MAX_EVENTS);
  return event;
}

export type TrackingReadResult = {
  snapshots: TrackingSnapshot[];
  persisted: boolean;
  warning?: string;
};

/** Returns stored snapshots with Day 1 anchored to the first real baseline. */
export async function readTrackingSnapshots(
  universeId: string,
  maxSnapshots = MAX_SNAPSHOTS,
): Promise<TrackingReadResult> {
  return enqueue(async () => {
    await ensureLoaded();
    const id = cleanUniverseId(universeId);
    const rows = id ? store.games[id] ?? [] : [];
    return {
      snapshots: normalizeSnapshots(rows, maxSnapshots),
      persisted: !globalStore.__ropulseTrackingWarning,
      warning: globalStore.__ropulseTrackingWarning,
    };
  });
}

/** Records or replaces today's snapshot. Higher-priority Roblox sources win. */
export async function recordDailySnapshot(args: {
  universeId: string;
  value: number;
  metricKey: string;
  metricLabel: string;
  source: string;
  priority: number;
}): Promise<TrackingReadResult | null> {
  const id = cleanUniverseId(args.universeId);
  if (!id || !Number.isFinite(args.value)) return null;

  const today = new Date().toISOString().slice(0, 10);
  const eventId = `snapshot:${id}:${today}:${cleanType(args.metricKey)}`;
  const event = upsertEventPlaceholder(eventId, id, args.metricLabel, args.source, args.value);

  const result = await commit(() => {
    const snapshot: TrackingSnapshot = {
      date: today,
      day: 1,
      value: args.value,
      metricKey: cleanText(args.metricKey, 80) || "metric",
      metricLabel: cleanText(args.metricLabel) || "Roblox metric",
      source: cleanText(args.source, 100) || "Roblox",
      recordedAt: new Date().toISOString(),
      priority: Number.isFinite(args.priority) ? args.priority : 0,
    };
    store.games[id] = normalizeSnapshots([...(store.games[id] ?? []), snapshot], MAX_SNAPSHOTS);
    const recorded = upsertEventUnsafe({
      ...event,
      universeId: id,
      type: "analytics_snapshot",
      label: `${snapshot.metricLabel} snapshot recorded`,
      detail: snapshot.source,
      value: snapshot.value,
      source: "tracking",
      status: "ok",
    });
    return { snapshots: store.games[id], event: recorded };
  });

  notify({
    universeId: id,
    kind: "snapshot",
    at: new Date().toISOString(),
    snapshot: result.snapshots[result.snapshots.length - 1],
    event: result.event,
  });
  return {
    snapshots: result.snapshots,
    persisted: !globalStore.__ropulseTrackingWarning,
    warning: globalStore.__ropulseTrackingWarning,
  };
}

function upsertEventPlaceholder(
  id: string,
  universeId: string,
  label: string,
  detail: string,
  value: number,
): {
  id?: string;
  universeId?: string;
  clientId?: string;
  type?: string;
  label?: string;
  detail?: string;
  value?: number;
  at?: string;
  source?: string;
  status?: TrackingEventStatus;
} {
  return {
    id,
    universeId,
    clientId: "server",
    type: "analytics_snapshot",
    label,
    detail,
    value,
    source: "tracking",
    status: "ok",
  };
}

export type TrackingEventInput = {
  id?: string;
  universeId?: string;
  clientId?: string;
  type?: string;
  label?: string;
  detail?: string;
  value?: number;
  at?: string;
  source?: string;
  status?: TrackingEventStatus;
};

/** Records client/server product events. Duplicate IDs are safely ignored. */
export async function recordTrackingEvents(
  inputs: TrackingEventInput[],
  fallback: { universeId?: string; clientId?: string } = {},
): Promise<TrackingEvent[]> {
  const candidates = inputs.slice(0, 50).filter((item) => item && typeof item === "object");
  if (!candidates.length) return [];

  const recorded = await commit(() => candidates.map((item) => upsertEventUnsafe({
    id: item.id,
    universeId: item.universeId ?? fallback.universeId ?? "",
    clientId: item.clientId ?? fallback.clientId ?? "server",
    type: item.type,
    label: item.label,
    detail: item.detail,
    value: item.value,
    at: item.at,
    source: item.source,
    status: item.status,
  })));

  for (const event of recorded) {
    notify({ universeId: event.universeId, kind: "event", at: event.at, event });
  }
  return recorded;
}

export async function readTrackingEvents(universeId: string, limit = 40): Promise<TrackingEvent[]> {
  return enqueue(async () => {
    await ensureLoaded();
    const id = cleanUniverseId(universeId);
    return store.events
      .filter((event) => !id || event.universeId === id)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, Math.max(1, Math.min(100, limit)))
      .map((event) => ({ ...event }));
  });
}

export async function readTrackingStatus(
  universeId: string,
  maxSnapshots = MAX_SNAPSHOTS,
  eventLimit = 20,
): Promise<{
  snapshots: TrackingSnapshot[];
  events: TrackingEvent[];
  persisted: boolean;
  warning?: string;
  stats: { snapshots: number; events: number };
}> {
  return enqueue(async () => {
    await ensureLoaded();
    const id = cleanUniverseId(universeId);
    const snapshots = normalizeSnapshots(store.games[id] ?? [], maxSnapshots);
    const events = store.events
      .filter((event) => !id || event.universeId === id)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, Math.max(1, Math.min(100, eventLimit)))
      .map((event) => ({ ...event }));
    return {
      snapshots,
      events,
      persisted: !globalStore.__ropulseTrackingWarning,
      warning: globalStore.__ropulseTrackingWarning,
      stats: { snapshots: snapshots.length, events: events.length },
    };
  });
}

export function subscribeTracking(listener: (update: TrackingUpdate) => void): () => void {
  const listeners = globalStore.__ropulseTrackingListeners ?? new Set();
  listeners.add(listener);
  globalStore.__ropulseTrackingListeners = listeners;
  return () => listeners.delete(listener);
}
