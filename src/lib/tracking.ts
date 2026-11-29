import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Server-side daily tracking snapshots.
 *
 * Snapshots are real values fetched from Roblox, never estimates. Local/dev
 * deployments persist them to `.data/tracking-snapshots.json`; ephemeral hosts
 * keep them in memory and say so explicitly in diagnostics.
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

type TrackingStore = {
  version: 1;
  games: Record<string, TrackingSnapshot[]>;
};

type TrackingGlobal = typeof globalThis & {
  __ropulseTrackingStore?: TrackingStore;
  __ropulseTrackingWarning?: string;
};

const MAX_SNAPSHOTS = 30;

const globalStore = globalThis as TrackingGlobal;
const store: TrackingStore = globalStore.__ropulseTrackingStore ?? { version: 1, games: {} };
globalStore.__ropulseTrackingStore = store;

let writeQueue: Promise<boolean> = Promise.resolve(true);

function storePath(): string {
  return path.join(process.cwd(), ".data", "tracking-snapshots.json");
}

function cleanUniverseId(universeId: string): string {
  return universeId.replace(/\D/g, "").slice(0, 20);
}

function dateToDay(date: string, baseline: string): number {
  const first = Date.parse(`${baseline}T00:00:00Z`);
  const current = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(first) || !Number.isFinite(current)) return 1;
  return Math.floor((current - first) / 86_400_000) + 1;
}

async function loadStore(): Promise<void> {
  try {
    const raw = await fs.readFile(storePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<TrackingStore>;
    if (parsed.version !== 1 || !parsed.games || typeof parsed.games !== "object") return;
    store.games = parsed.games as Record<string, TrackingSnapshot[]>;
    globalStore.__ropulseTrackingWarning = undefined;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      globalStore.__ropulseTrackingWarning =
        "Daily snapshots are in memory only because the server-side snapshot file could not be read.";
    }
  }
}

async function persistStore(): Promise<boolean> {
  try {
    await fs.mkdir(path.dirname(storePath()), { recursive: true });
    await fs.writeFile(storePath(), `${JSON.stringify(store, null, 2)}\n`, "utf8");
    globalStore.__ropulseTrackingWarning = undefined;
    return true;
  } catch {
    globalStore.__ropulseTrackingWarning =
      "Daily snapshots are in memory only because this host cannot write the server-side snapshot file.";
    return false;
  }
}

function queuePersist(): Promise<boolean> {
  writeQueue = writeQueue.then(persistStore, persistStore);
  return writeQueue;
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
  await loadStore();
  const id = cleanUniverseId(universeId);
  const rows = id ? store.games[id] ?? [] : [];
  const all = [...rows]
    .filter((row) => row && typeof row.date === "string" && Number.isFinite(row.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  const baseline = all[0]?.date ?? "";
  // Keep the Day 1 baseline and build forward through the plan's allowed window.
  const sorted = all.slice(0, Math.max(1, Math.min(MAX_SNAPSHOTS, maxSnapshots)));

  return {
    snapshots: sorted.map((row) => ({
      ...row,
      day: row.date === baseline ? 1 : dateToDay(row.date, baseline),
    })),
    persisted: !globalStore.__ropulseTrackingWarning,
    warning: globalStore.__ropulseTrackingWarning,
  };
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

  await loadStore();
  const today = new Date().toISOString().slice(0, 10);
  const rows = store.games[id] ?? [];
  const snapshot: TrackingSnapshot = {
    date: today,
    day: 1,
    value: args.value,
    metricKey: args.metricKey,
    metricLabel: args.metricLabel,
    source: args.source,
    recordedAt: new Date().toISOString(),
    priority: args.priority,
  };

  const existingIndex = rows.findIndex((row) => row.date === today);
  if (existingIndex >= 0) {
    if (Number(rows[existingIndex].priority ?? 0) <= snapshot.priority) rows[existingIndex] = snapshot;
  } else {
    rows.push(snapshot);
  }

  rows.sort((a, b) => a.date.localeCompare(b.date));
  store.games[id] = rows.slice(-MAX_SNAPSHOTS);
  await queuePersist();
  return readTrackingSnapshots(id);
}
