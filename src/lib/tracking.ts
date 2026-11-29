import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Server-side tracking with atomic, queued persistence and a live update bus.
 *
 * Three kinds of data are tracked here:
 * - Roblox daily snapshots: real read-only values, never estimates.
 * - Interval check-in points: real Roblox values sampled roughly every 10
 *   minutes by the server tick, with local anomaly classification.
 * - Product events: local UI actions such as tab views, game selection and
 *   chat sends. Clients can never submit Roblox metric values.
 *
 * Local/dev deployments write to `.data/*.json`. Ephemeral hosts keep data in
 * memory and expose an explicit warning instead of pretending it was saved.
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

export type TrackingConfig = {
  universeId: string;
  userId: string;
  universeName?: string;
  days: number;
  intervalMinutes: number;
  rangeHours: number;
  createdAt: string;
  updatedAt: string;
  lastTickAt?: string;
  nextTickAt?: string;
  lastError?: string;
  tokenStored: boolean;
};

type StoredTrackingConfig = TrackingConfig & { encryptedTokens?: string };

export type TrackingDirection = "baseline" | "up" | "down" | "flat";
export type TrackingSignificance = "major" | "none";

export type TrackingPoint = {
  id: string;
  universeId: string;
  slotStart: string;
  at: string;
  value: number;
  previousValue?: number;
  delta?: number;
  deltaPercent?: number;
  direction: TrackingDirection;
  significance: TrackingSignificance;
  metricKey: string;
  metricLabel: string;
  source: string;
  metrics: Record<string, string | number | boolean>;
  context?: string;
};

export type TrackingUpdate = {
  universeId: string;
  kind: "event" | "snapshot" | "point" | "config";
  at: string;
  event?: TrackingEvent;
  snapshot?: TrackingSnapshot;
  point?: TrackingPoint;
  config?: TrackingConfig;
};

type TrackingStore = {
  version: 3;
  games: Record<string, TrackingSnapshot[]>;
  points: Record<string, TrackingPoint[]>;
  configs: Record<string, StoredTrackingConfig>;
  events: TrackingEvent[];
};

type LegacyStore = {
  version?: number;
  games?: Record<string, TrackingSnapshot[]>;
  events?: TrackingEvent[];
  points?: Record<string, TrackingPoint[]>;
  configs?: Record<string, StoredTrackingConfig>;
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
const MAX_POINTS = 5_000;
const MAX_EVENTS = 600;
const MAX_TRACKING_AGE_MS = 30 * 86_400_000;

const globalStore = globalThis as TrackingGlobal;
const store: TrackingStore = globalStore.__ropulseTrackingStore ?? {
  version: 3,
  games: {},
  points: {},
  configs: {},
  events: [],
};
store.version = 3;
store.games ||= {};
store.points ||= {};
store.configs ||= {};
store.events ||= [];
globalStore.__ropulseTrackingStore = store;
globalStore.__ropulseTrackingListeners ??= new Set();

function snapshotPath(): string {
  return path.join(process.cwd(), ".data", "tracking-snapshots.json");
}

function pointPath(): string {
  return path.join(process.cwd(), ".data", "tracking-points.json");
}

function configPath(): string {
  return path.join(process.cwd(), ".data", "tracking-config.json");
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

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.round(number)));
}

/** Accepts `24h`, `3d`, `7d` or plain hours for API/UI range selectors. */
export function parseTrackingRangeHours(value: unknown, fallback = 168): number {
  const text = String(value ?? "").trim();
  const match = /^(\d+)\s*([hd]?)$/i.exec(text);
  if (!match) return clampInt(value, 1, 720, fallback);
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const hours = unit === "d" ? amount * 24 : amount;
  return clampInt(hours, 1, 720, fallback);
}

function envThreshold(name: string, fallback: number): number {
  const number = Number(process.env[name]);
  return Number.isFinite(number) && number > 0 ? number : fallback;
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

function normalizePoints(rows: TrackingPoint[]): TrackingPoint[] {
  const cutoff = Date.now() - MAX_TRACKING_AGE_MS;
  const byId = new Map<string, TrackingPoint>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row.slotStart !== "string" || !Number.isFinite(row.value)) continue;
    const at = typeof row.at === "string" ? row.at : row.slotStart;
    const timestamp = Date.parse(at);
    if (!Number.isFinite(timestamp) || timestamp < cutoff) continue;
    const direction: TrackingDirection = row.direction === "up" || row.direction === "down" || row.direction === "flat"
      ? row.direction
      : "baseline";
    const significance: TrackingSignificance = row.significance === "major" ? "major" : "none";
    const id = cleanText(row.id, 180) || `point:${row.universeId}:${row.slotStart}`;
    byId.set(id, {
      ...row,
      id,
      universeId: cleanUniverseId(String(row.universeId ?? "")),
      at,
      value: Number(row.value),
      direction,
      significance,
      metrics: row.metrics && typeof row.metrics === "object" ? row.metrics : {},
    });
  }
  return [...byId.values()]
    .sort((a, b) => a.slotStart.localeCompare(b.slotStart))
    .slice(-MAX_POINTS);
}

function normalizeConfig(raw: unknown, fallbackId = ""): StoredTrackingConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Partial<StoredTrackingConfig>;
  const universeId = cleanUniverseId(String(item.universeId ?? fallbackId));
  if (!universeId) return null;
  const encryptedTokens = typeof item.encryptedTokens === "string" ? item.encryptedTokens.slice(0, 8_000) : undefined;
  return {
    universeId,
    userId: cleanText(item.userId, 80) || "",
    universeName: cleanText(item.universeName, 120),
    days: clampInt(item.days, 1, 30, 7),
    intervalMinutes: [10, 30, 60].includes(Number(item.intervalMinutes)) ? Number(item.intervalMinutes) : 10,
    rangeHours: clampInt(item.rangeHours, 1, 720, 168),
    createdAt: cleanText(item.createdAt, 40) || new Date().toISOString(),
    updatedAt: cleanText(item.updatedAt, 40) || new Date().toISOString(),
    lastTickAt: cleanText(item.lastTickAt, 40),
    nextTickAt: cleanText(item.nextTickAt, 40),
    lastError: cleanText(item.lastError, 240),
    tokenStored: Boolean(encryptedTokens),
    encryptedTokens,
  };
}

function normalizeStore(parsed: LegacyStore): TrackingStore {
  const games = parsed.games && typeof parsed.games === "object" ? parsed.games : {};
  const normalizedGames: Record<string, TrackingSnapshot[]> = {};
  for (const [id, rows] of Object.entries(games)) {
    normalizedGames[id] = normalizeSnapshots(Array.isArray(rows) ? rows : [], MAX_SNAPSHOTS);
  }
  const configs: Record<string, StoredTrackingConfig> = {};
  if (parsed.configs && typeof parsed.configs === "object") {
    for (const [id, raw] of Object.entries(parsed.configs)) {
      const config = normalizeConfig(raw, id);
      if (config) configs[config.universeId] = config;
    }
  }
  const points: Record<string, TrackingPoint[]> = {};
  if (parsed.points && typeof parsed.points === "object") {
    for (const [id, rows] of Object.entries(parsed.points)) {
      points[cleanUniverseId(id)] = normalizePoints(Array.isArray(rows) ? rows : []);
    }
  }
  return {
    version: 3,
    games: normalizedGames,
    points,
    configs,
    events: Array.isArray(parsed.events) ? parsed.events.slice(-MAX_EVENTS) : [],
  };
}

function publicConfig(config?: StoredTrackingConfig): TrackingConfig | undefined {
  if (!config) return undefined;
  return {
    universeId: config.universeId,
    userId: config.userId,
    universeName: config.universeName,
    days: config.days,
    intervalMinutes: config.intervalMinutes,
    rangeHours: config.rangeHours,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
    lastTickAt: config.lastTickAt,
    nextTickAt: config.nextTickAt,
    lastError: config.lastError,
    tokenStored: Boolean(config.encryptedTokens),
  };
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
  const temp = `${file}.${process.pid}.${randomUUID()}.tmp`;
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
      const [snapshotData, eventData, configData, pointData] = await Promise.all([
        readJson<LegacyStore>(snapshotPath()),
        readJson<TrackingEvent[]>(eventPath()),
        readJson<Record<string, StoredTrackingConfig>>(configPath()),
        readJson<{ games?: Record<string, TrackingPoint[]> }>(pointPath()),
      ]);
      if (snapshotData) {
        const normalized = normalizeStore(snapshotData);
        store.games = normalized.games;
        store.events = normalized.events;
        store.configs = normalized.configs;
        store.points = normalized.points;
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
      if (configData && typeof configData === "object") {
        for (const [id, raw] of Object.entries(configData)) {
          const config = normalizeConfig(raw, id);
          if (config) store.configs[config.universeId] = config;
        }
      }
      if (pointData?.games && typeof pointData.games === "object") {
        for (const [id, rows] of Object.entries(pointData.games)) {
          store.points[cleanUniverseId(id)] = normalizePoints(Array.isArray(rows) ? rows : []);
        }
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
  const results = await Promise.all([
    writeJson(snapshotPath(), { version: 3, games: store.games }),
    writeJson(pointPath(), { version: 3, games: store.points }),
    writeJson(configPath(), store.configs),
    writeJson(eventPath(), store.events),
  ]);
  if (results.every(Boolean)) {
    globalStore.__ropulseTrackingWarning = undefined;
  } else {
    globalStore.__ropulseTrackingWarning =
      "Tracking data is in memory only because this host cannot write the server-side tracking files.";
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
    return {
      snapshots: normalizeSnapshots(store.games[id] ?? [], maxSnapshots),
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

/** Classifies a check-in delta using real values; thresholds are configurable. */
export function classifyTrackingDelta(previous: number | undefined, value: number): {
  direction: TrackingDirection;
  significance: TrackingSignificance;
  delta?: number;
  deltaPercent?: number;
} {
  if (previous === undefined || !Number.isFinite(previous)) {
    return { direction: "baseline", significance: "none" };
  }
  const delta = value - previous;
  const deltaPercent = previous !== 0 ? (delta / Math.abs(previous)) * 100 : undefined;
  if (Math.abs(delta) < 1) {
    return { direction: delta < 0 ? "down" : delta > 0 ? "up" : "flat", significance: "none", delta, deltaPercent };
  }
  const threshold = delta < 0
    ? envThreshold("TRACKING_DROP_THRESHOLD_PCT", 5)
    : envThreshold("TRACKING_SPIKE_THRESHOLD_PCT", 5);
  const significance: TrackingSignificance = deltaPercent !== undefined && Math.abs(deltaPercent) >= threshold
    ? "major"
    : "none";
  return {
    direction: delta < 0 ? "down" : "up",
    significance,
    delta,
    deltaPercent: deltaPercent !== undefined && Number.isFinite(deltaPercent)
      ? Number(deltaPercent.toFixed(2))
      : undefined,
  };
}

/** Records a server-side interval check-in. Duplicate slots are safely replaced. */
export async function recordTrackingPoint(args: {
  universeId: string;
  slotStart: string;
  at?: string;
  value: number;
  metricKey: string;
  metricLabel: string;
  source: string;
  metrics?: Record<string, string | number | boolean>;
  context?: string;
}): Promise<TrackingPoint | null> {
  const id = cleanUniverseId(args.universeId);
  if (!id || !Number.isFinite(args.value)) return null;
  const slotStart = cleanText(args.slotStart, 40) || new Date().toISOString();
  const pointId = `point:${id}:${slotStart}`;
  const at = cleanText(args.at, 40) || new Date().toISOString();
  const metrics: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(args.metrics ?? {}).slice(0, 16)) {
    const cleanKey = cleanText(key, 60);
    if (cleanKey && (typeof value === "number" || typeof value === "boolean" || typeof value === "string")) {
      metrics[cleanKey] = typeof value === "string" ? cleanText(value, 240) ?? "" : value;
    }
  }

  const result = await commit(() => {
    const rows = store.points[id] ?? [];
    const existingIndex = rows.findIndex((row) => row.id === pointId);
    const previousValue = existingIndex >= 0 ? rows[existingIndex - 1]?.value : rows[rows.length - 1]?.value;
    const classified = classifyTrackingDelta(previousValue, args.value);
    const next: TrackingPoint = {
      id: pointId,
      universeId: id,
      slotStart,
      at,
      value: args.value,
      previousValue,
      delta: classified.delta,
      deltaPercent: classified.deltaPercent,
      direction: classified.direction,
      significance: classified.significance,
      metricKey: cleanText(args.metricKey, 80) || "metric",
      metricLabel: cleanText(args.metricLabel) || "Roblox metric",
      source: cleanText(args.source, 100) || "Roblox",
      metrics,
      context: cleanText(args.context, 320),
    };
    const updated = [...rows];
    if (existingIndex >= 0) updated[existingIndex] = next;
    else updated.push(next);
    store.points[id] = normalizePoints(updated);

    const status: TrackingEventStatus = classified.significance === "major" && classified.direction === "down"
      ? "warn"
      : classified.significance === "major" && classified.direction === "up"
        ? "ok"
        : "info";
    const event = upsertEventUnsafe({
      id: `check:${id}:${slotStart}`,
      universeId: id,
      clientId: "server",
      type: "interval_check",
      label: `${next.metricLabel} check-in recorded`,
      detail: classified.deltaPercent === undefined
        ? `${next.direction} · baseline`
        : `${next.direction} ${classified.deltaPercent > 0 ? "+" : ""}${classified.deltaPercent}%`,
      value: next.value,
      at,
      source: "tracking-tick",
      status,
    });
    return { point: next, event };
  });

  notify({ universeId: id, kind: "point", at, point: result.point, event: result.event });
  return result.point;
}

export async function readTrackingPoints(
  universeId: string,
  options: { limit?: number; sinceHours?: number } = {},
): Promise<TrackingPoint[]> {
  return enqueue(async () => {
    await ensureLoaded();
    const id = cleanUniverseId(universeId);
    if (!id) return [];
    const hours = clampInt(options.sinceHours, 1, 720, 720);
    const limit = clampInt(options.limit, 1, MAX_POINTS, 1_000);
    const cutoff = Date.now() - hours * 3_600_000;
    return normalizePoints(store.points[id] ?? [])
      .filter((point) => Date.parse(point.at) >= cutoff)
      .slice(-limit)
      .map((point) => ({ ...point }));
  });
}

export type TrackingConfigInput = {
  universeId: string;
  userId?: string;
  universeName?: string;
  days: number;
  intervalMinutes: number;
  rangeHours: number;
  encryptedTokens?: string;
};

/** Saves per-game tracking preferences. Tokens stay encrypted and server-only. */
export async function saveTrackingConfig(input: TrackingConfigInput): Promise<TrackingConfig | null> {
  const id = cleanUniverseId(input.universeId);
  if (!id) return null;
  const now = new Date().toISOString();
  const config = await commit(() => {
    const existing = store.configs[id];
    const next: StoredTrackingConfig = {
      universeId: id,
      userId: cleanText(input.userId, 80) || existing?.userId || "",
      universeName: cleanText(input.universeName, 120) || existing?.universeName,
      days: clampInt(input.days, 1, 30, existing?.days ?? 7),
      intervalMinutes: [10, 30, 60].includes(Number(input.intervalMinutes))
        ? Number(input.intervalMinutes)
        : existing?.intervalMinutes ?? 10,
      rangeHours: clampInt(input.rangeHours, 1, 720, existing?.rangeHours ?? 168),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastTickAt: existing?.lastTickAt,
      nextTickAt: existing?.nextTickAt,
      lastError: existing?.lastError,
      encryptedTokens: typeof input.encryptedTokens === "string" && input.encryptedTokens
        ? input.encryptedTokens.slice(0, 8_000)
        : existing?.encryptedTokens,
      tokenStored: Boolean(input.encryptedTokens) || Boolean(existing?.encryptedTokens),
    };
    store.configs[id] = next;
    return next;
  });
  const sanitized = publicConfig(config);
  if (sanitized) notify({ universeId: id, kind: "config", at: now, config: sanitized });
  return sanitized ?? null;
}

export async function readTrackingConfig(universeId: string): Promise<TrackingConfig | undefined> {
  return enqueue(async () => {
    await ensureLoaded();
    return publicConfig(store.configs[cleanUniverseId(universeId)]);
  });
}

export async function readAllTrackingConfigs(): Promise<TrackingConfig[]> {
  return enqueue(async () => {
    await ensureLoaded();
    return Object.values(store.configs)
      .map((config) => publicConfig(config))
      .filter((config): config is TrackingConfig => Boolean(config));
  });
}

/** Server-only; never included in API responses or SSE payloads. */
export async function readStoredOAuth(universeId: string): Promise<string | undefined> {
  return enqueue(async () => {
    await ensureLoaded();
    return store.configs[cleanUniverseId(universeId)]?.encryptedTokens;
  });
}

/** Persists a rotated read-only token after a cron refresh. Server-only input. */
export async function updateStoredOAuth(universeId: string, encryptedTokens: string): Promise<void> {
  const id = cleanUniverseId(universeId);
  if (!id || !encryptedTokens) return;
  await commit(() => {
    const existing = store.configs[id];
    if (!existing) return;
    existing.encryptedTokens = encryptedTokens.slice(0, 8_000);
    existing.updatedAt = new Date().toISOString();
  });
}

export async function updateTrackingTick(
  universeId: string,
  result: { at: string; nextTickAt: string; error?: string },
): Promise<TrackingConfig | undefined> {
  const id = cleanUniverseId(universeId);
  if (!id) return undefined;
  const config = await commit(() => {
    const existing = store.configs[id];
    if (!existing) return existing;
    existing.lastTickAt = cleanText(result.at, 40) || existing.lastTickAt;
    existing.nextTickAt = cleanText(result.nextTickAt, 40) || existing.nextTickAt;
    existing.lastError = result.error ? cleanText(result.error, 240) : undefined;
    existing.updatedAt = new Date().toISOString();
    return existing;
  });
  const sanitized = publicConfig(config);
  if (sanitized) notify({ universeId: id, kind: "config", at: result.at, config: sanitized });
  return sanitized;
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
  options: { maxSnapshots?: number; eventLimit?: number; sinceHours?: number; pointLimit?: number } = {},
): Promise<{
  snapshots: TrackingSnapshot[];
  points: TrackingPoint[];
  config?: TrackingConfig;
  events: TrackingEvent[];
  persisted: boolean;
  warning?: string;
  stats: { snapshots: number; points: number; events: number };
}> {
  return enqueue(async () => {
    await ensureLoaded();
    const id = cleanUniverseId(universeId);
    const maxSnapshots = clampInt(options.maxSnapshots, 1, MAX_SNAPSHOTS, MAX_SNAPSHOTS);
    const eventLimit = clampInt(options.eventLimit, 1, 100, 20);
    const sinceHours = clampInt(options.sinceHours, 1, 720, 720);
    const pointLimit = clampInt(options.pointLimit, 1, MAX_POINTS, 1_000);
    const cutoff = Date.now() - sinceHours * 3_600_000;
    const snapshots = normalizeSnapshots(store.games[id] ?? [], maxSnapshots);
    const points = normalizePoints(store.points[id] ?? [])
      .filter((point) => Date.parse(point.at) >= cutoff)
      .slice(-pointLimit);
    const events = store.events
      .filter((event) => !id || event.universeId === id)
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, Math.max(1, Math.min(100, eventLimit)))
      .map((event) => ({ ...event }));
    return {
      snapshots,
      points,
      config: publicConfig(store.configs[id]),
      events,
      persisted: !globalStore.__ropulseTrackingWarning,
      warning: globalStore.__ropulseTrackingWarning,
      stats: { snapshots: snapshots.length, points: points.length, events: events.length },
    };
  });
}

export function subscribeTracking(listener: (update: TrackingUpdate) => void): () => void {
  const listeners = globalStore.__ropulseTrackingListeners ?? new Set();
  listeners.add(listener);
  globalStore.__ropulseTrackingListeners = listeners;
  return () => listeners.delete(listener);
}
