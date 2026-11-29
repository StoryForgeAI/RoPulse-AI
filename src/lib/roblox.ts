/**
 * Read-only Roblox data adapter.
 *
 * Every call below is a GET or a read-only analytics query. Errors are returned
 * as structured diagnostics so Analytics and Chat can explain the exact reason
 * instead of silently showing an empty state or inventing data.
 */
import { createHash } from "node:crypto";
import {
  readTrackingEvents,
  readTrackingSnapshots,
  recordDailySnapshot,
  type TrackingEvent,
} from "@/lib/tracking";

export type DataStatus = "ok" | "partial" | "pending" | "unavailable" | "error";

export type SourceDiagnostic = {
  source: string;
  status: DataStatus;
  endpoint?: string;
  httpStatus?: number;
  code?: string | number;
  message: string;
  hint?: string;
  requiredScope?: string;
};

export type SeriesPoint = { label: string; value: number };

export type DataBlock = {
  available: boolean;
  status: DataStatus;
  reason?: string;
  source?: string;
  endpoint?: string;
  httpStatus?: number;
  diagnostics: SourceDiagnostic[];
  metrics: Record<string, string | number | boolean>;
  series: SeriesPoint[];
  seriesByMetric?: Record<string, SeriesPoint[]>;
  /** Metric keys that Roblox returned no daily points for in this window. */
  emptyMetrics?: string[];
};

export type Game = {
  universeId: string;
  name: string;
  rootPlaceId?: string;
  ownerType?: string;
  thumbnailUrl?: string;
};

export type GameContext = {
  universeId: string;
  name: string;
  connected: boolean;
  metadata: DataBlock;
  analytics: DataBlock;
  monetization: DataBlock;
  campaigns: DataBlock;
  thumbnails: DataBlock;
  thumbnailImpressions: DataBlock;
  tracking: DataBlock;
  trackingEvents: TrackingEvent[];
  trackingDays: number;
  fetchedAt: string;
};

type JsonResult = {
  ok: boolean;
  status: number;
  data?: unknown;
  error?: RobloxErrorInfo;
};

type RobloxErrorInfo = { code?: string | number; message: string };

type GameDetails = {
  universeId: string;
  name: string;
  rootPlaceId: string;
  ownerType: string;
  ownerName: string;
  visits?: number;
  playing?: number;
  favoritedCount?: number;
};

type ThumbnailRecord = { urls: string[]; state: string };

type MetricQuery = {
  key: string;
  metric: string;
  group: "analytics" | "monetization" | "thumbnails" | "campaigns";
};

type MetricResult = {
  key: string;
  metric: string;
  latest?: number;
  series: SeriesPoint[];
  diagnostic: SourceDiagnostic;
};

const ANALYTICS_BASE = "https://apis.roblox.com/analytics-query-api";
const CONTEXT_CACHE_MS = 45_000;

const METRIC_QUERIES: MetricQuery[] = [
  { key: "dailyActiveUsers", metric: "DailyActiveUsers", group: "analytics" },
  { key: "visits", metric: "Visits", group: "analytics" },
  { key: "averagePlayTimeMinutesPerDAU", metric: "AveragePlayTimeMinutesPerDAU", group: "analytics" },
  { key: "averageSessionLengthMinutes", metric: "AverageSessionLengthMinutes", group: "analytics" },
  { key: "forwardD1Retention", metric: "ForwardD1Retention", group: "analytics" },
  { key: "forwardD7Retention", metric: "ForwardD7Retention", group: "analytics" },
  { key: "rfyPlayThroughRate", metric: "RFYPlayThroughRate", group: "analytics" },
  { key: "rfyDuration0To60", metric: "RFYDuration0To60", group: "analytics" },
  { key: "uniqueUsersWithImpressions", metric: "UniqueUsersWithImpressions", group: "analytics" },
  { key: "uniqueUsersWithClicks", metric: "UniqueUsersWithClicks", group: "analytics" },
  { key: "impressionCVR", metric: "ImpressionCVR", group: "analytics" },
  { key: "clickCVR", metric: "ClickCVR", group: "analytics" },
  { key: "dailyRevenue", metric: "DailyRevenue", group: "monetization" },
  { key: "averageRevenuePerUser", metric: "AverageRevenuePerUser", group: "monetization" },
  { key: "payingUsers", metric: "PayingUsers", group: "monetization" },
  { key: "thumbnailImpressions", metric: "ThumbnailImpressions", group: "thumbnails" },
  { key: "thumbnailQualifiedPTR", metric: "ThumbnailQualifiedPTR", group: "thumbnails" },
  { key: "adPublisherImpressions", metric: "AdsPublisherReportingTotalImpressions", group: "campaigns" },
];

type CachedContext = { expiresAt: number; context: GameContext };
const contextCache = new Map<string, CachedContext>();

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asNumber(value: unknown): number | undefined {
  const number = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}

function cleanUniverseId(value: string): string {
  return value.replace(/\D/g, "").slice(0, 20);
}

function safeEndpoint(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.slice(0, 120);
  }
}

function logDiagnostic(diagnostic: SourceDiagnostic): void {
  if (process.env.NODE_ENV === "test") return;
  const parts = [
    `[roblox:${diagnostic.source}]`,
    diagnostic.status,
    diagnostic.httpStatus ? `HTTP ${diagnostic.httpStatus}` : "",
    diagnostic.code ? `code ${diagnostic.code}` : "",
    diagnostic.message,
    diagnostic.hint ? `Hint: ${diagnostic.hint}` : "",
  ].filter(Boolean);
  console.warn(parts.join(" "));
}

function diagnostic(args: Omit<SourceDiagnostic, "endpoint"> & { endpoint?: string }): SourceDiagnostic {
  const result: SourceDiagnostic = { ...args };
  if (result.status !== "ok") logDiagnostic(result);
  return result;
}

function unavailable(
  reason: string,
  source?: string,
  extra?: Partial<DataBlock>,
): DataBlock {
  return {
    available: false,
    status: "unavailable",
    reason,
    source,
    diagnostics: [],
    metrics: {},
    series: [],
    ...extra,
  };
}

function errorInfo(data: unknown, status: number): RobloxErrorInfo {
  const root = asRecord(data);
  const nested = asRecord(root.error);
  const firstError = Array.isArray(root.errors) ? asRecord(root.errors[0]) : {};
  const code = root.code ?? nested.code ?? firstError.code ?? root.errorCode;
  const message =
    root.message ??
    nested.message ??
    firstError.message ??
    root.error ??
    `Roblox returned HTTP ${status}.`;
  return {
    code: typeof code === "string" || typeof code === "number" ? code : undefined,
    message: typeof message === "string" ? message : JSON.stringify(message).slice(0, 200),
  };
}

function tokenScopes(token?: string): string[] {
  if (!token) return [];
  const payload = token.split(".")[1];
  if (!payload) return [];
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      scope?: string;
      scp?: string | string[];
    };
    const raw = [decoded.scope, decoded.scp].filter(Boolean).flatMap((value) =>
      typeof value === "string" ? value.split(/\s+/) : Array.isArray(value) ? value : [],
    );
    return raw.map((scope) => String(scope).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function statusHint(status: number, requiredScope?: string, token?: string): string {
  if (status === 401) return "The Roblox token is expired or invalid. Reconnect with Roblox.";
  if (status === 403) {
    const scopes = tokenScopes(token);
    if (requiredScope && scopes.length && !scopes.some((scope) => scope.toLowerCase() === requiredScope.toLowerCase())) {
      return `The OAuth token does not include ${requiredScope}. Reconnect and approve that access on Roblox.`;
    }
    return requiredScope
      ? `Roblox denied ${requiredScope} for this experience or account. Confirm the experience was approved and the account can view this data.`
      : "Roblox denied access for this account or experience.";
  }
  if (status === 404) return "Roblox does not expose this resource to the current token. Verify the approved experience and endpoint access.";
  if (status === 400) return "Roblox rejected the request. Check the metric, granularity and query window.";
  if (status === 429) return "Roblox rate limit reached. Retry shortly.";
  if (status >= 500) return "Roblox is temporarily unavailable. Retry shortly.";
  return "No data was returned by Roblox.";
}

async function getJson(url: string, token?: string, init?: RequestInit): Promise<JsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, {
      ...init,
      method: init?.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
      cache: "no-store",
    });
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    if (!response.ok) return { ok: false, status: response.status, data, error: errorInfo(data, response.status) };
    if (data === undefined) {
      return {
        ok: false,
        status: response.status,
        error: { message: `Roblox returned an unreadable response from ${safeEndpoint(url)}.` },
      };
    }
    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, status: 0, error: { message: `Could not reach ${safeEndpoint(url)}.` } };
  } finally {
    clearTimeout(timer);
  }
}

function chunkIds(ids: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += size) chunks.push(ids.slice(index, index + size));
  return chunks;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function run(): Promise<void> {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function diagnosticFromResult(args: {
  source: string;
  endpoint: string;
  result: JsonResult;
  status?: DataStatus;
  message?: string;
  hint?: string;
  requiredScope?: string;
}): SourceDiagnostic {
  const { source, endpoint, result, requiredScope } = args;
  const status = args.status ?? (result.ok ? "ok" : result.status === 0 ? "error" : "unavailable");
  return diagnostic({
    source,
    status,
    endpoint,
    httpStatus: result.status || undefined,
    code: result.error?.code,
    message: args.message ?? result.error?.message ?? "Roblox returned no data.",
    hint: args.hint ?? (result.ok ? undefined : statusHint(result.status, requiredScope)),
    requiredScope,
  });
}

/** Public, read-only game metadata. Never used to discover authorized games. */
async function fetchGameDetails(ids: string[]): Promise<{
  records: Map<string, GameDetails>;
  diagnostics: SourceDiagnostic[];
}> {
  const records = new Map<string, GameDetails>();
  const diagnostics: SourceDiagnostic[] = [];
  const source = "games/v1/games";

  for (const group of chunkIds(ids, 50)) {
    const allowed = new Set(group);
    const endpoint = `https://games.roblox.com/v1/games?universeIds=${group.join(",")}`;
    const result = await getJson(endpoint);
    if (!result.ok) {
      diagnostics.push(diagnosticFromResult({ source, endpoint: safeEndpoint(endpoint), result }));
      continue;
    }
    const rows = Array.isArray(asRecord(result.data).data) ? (asRecord(result.data).data as unknown[]) : [];
    for (const raw of rows) {
      const item = asRecord(raw);
      const universeId = cleanUniverseId(String(item.id ?? item.universeId ?? ""));
      const name = String(item.name ?? "");
      if (!universeId || universeId === "0" || !allowed.has(universeId) || !name || /\[TITLE UNAVAILABLE\]/i.test(name)) continue;
      const creator = asRecord(item.creator);
      records.set(universeId, {
        universeId,
        name,
        rootPlaceId: cleanUniverseId(String(item.rootPlaceId ?? asRecord(item.rootPlace).id ?? "")),
        ownerType: String(creator.type ?? ""),
        ownerName: String(creator.name ?? ""),
        visits: asNumber(item.visits),
        playing: asNumber(item.playing),
        favoritedCount: asNumber(item.favoritedCount),
      });
    }
    const matched = group.filter((id) => records.has(id)).length;
    diagnostics.push(diagnostic({
      source,
      status: matched ? "ok" : "partial",
      endpoint: safeEndpoint(endpoint),
      httpStatus: result.status,
      message: matched
        ? `${matched} public game record(s) returned for the requested universe(s).`
        : "Public games endpoint returned no valid record for the requested universe(s).",
      hint: matched ? undefined : "The universe may not be public yet; OAuth authorization still controls access.",
    }));
  }
  return { records, diagnostics };
}

/** Public thumbnail image URLs. This endpoint does not return impression metrics. */
async function fetchThumbnailImages(ids: string[]): Promise<{
  records: Map<string, ThumbnailRecord>;
  diagnostics: SourceDiagnostic[];
}> {
  const records = new Map<string, ThumbnailRecord>();
  const diagnostics: SourceDiagnostic[] = [];
  const source = "thumbnails/v1/games/multiget/thumbnails";

  for (const group of chunkIds(ids, 20)) {
    const allowed = new Set(group);
    const endpoint = `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${group.join(",")}&size=480x270&format=Png&isCircular=false`;
    const result = await getJson(endpoint);
    if (!result.ok) {
      diagnostics.push(diagnosticFromResult({ source, endpoint: safeEndpoint(endpoint), result }));
      continue;
    }
    const rows = Array.isArray(asRecord(result.data).data) ? (asRecord(result.data).data as unknown[]) : [];
    rows.forEach((raw, index) => {
      const item = asRecord(raw);
      const reportedId = cleanUniverseId(String(item.universeId ?? ""));
      const universeId = reportedId && allowed.has(reportedId) ? reportedId : group[index] ?? "";
      if (!universeId || !allowed.has(universeId)) return;
      const nested = Array.isArray(item.thumbnails) ? (item.thumbnails as unknown[]) : [];
      const urls = nested
        .map((entry) => String(asRecord(entry).imageUrl ?? ""))
        .filter((url) => url.startsWith("https://"));
      const direct = String(item.imageUrl ?? "");
      if (direct.startsWith("https://") && !urls.includes(direct)) urls.push(direct);
      if (urls.length) records.set(universeId, { urls, state: String(item.state ?? "Completed") });
    });
    diagnostics.push(diagnostic({
      source,
      status: records.size ? "ok" : "partial",
      endpoint: safeEndpoint(endpoint),
      httpStatus: result.status,
      message: `${rows.length} thumbnail record(s), ${records.size} with image URLs.`,
      hint: records.size ? "Image URLs only; impressions come from the Analytics Query API." : "No completed thumbnail image was returned.",
    }));
  }
  return { records, diagnostics };
}

export type GameThumbnail = {
  universeId: string;
  available: boolean;
  status: DataStatus;
  thumbnailUrl?: string;
  imageUrls: string[];
  imageCount: number;
  state?: string;
  source: string;
  reason?: string;
  diagnostics: SourceDiagnostic[];
};

/**
 * Public, read-only thumbnail lookup for one experience. This is deliberately
 * separate from private Analytics so an empty analytics window never hides the
 * live Roblox thumbnail.
 */
export async function loadGameThumbnail(universeId: string): Promise<GameThumbnail> {
  const id = cleanUniverseId(universeId);
  const source = "thumbnails/v1/games/multiget/thumbnails";
  if (!id) {
    return {
      universeId: "",
      available: false,
      status: "unavailable",
      imageUrls: [],
      imageCount: 0,
      source,
      reason: "Select an authorized Roblox experience first.",
      diagnostics: [],
    };
  }

  const result = await fetchThumbnailImages([id]);
  const record = result.records.get(id);
  const imageUrls = record?.urls ?? [];
  const blocked = result.diagnostics.some((item) => item.status === "error" || item.status === "unavailable");
  return {
    universeId: id,
    available: imageUrls.length > 0,
    status: imageUrls.length ? "ok" : blocked ? "unavailable" : "pending",
    thumbnailUrl: imageUrls[0],
    imageUrls: imageUrls.slice(0, 5),
    imageCount: imageUrls.length,
    state: record?.state,
    source,
    reason: imageUrls.length
      ? "Live image URL returned by Roblox Thumbnails API."
      : blocked
        ? "Roblox could not return a thumbnail for this experience."
        : "No completed thumbnail image yet. Retry in a moment.",
    diagnostics: result.diagnostics,
  };
}

/**
 * OAuth v2.0 resource introspection. Roblox itself handles personal/group
 * selection; only universes returned here are used.
 */
async function fetchAuthorizedUniverses(
  token: string,
  clientId?: string,
  clientSecret?: string,
): Promise<{
  ok: boolean;
  status: number;
  ids: string[];
  owners: Map<string, string>;
  diagnostics: SourceDiagnostic[];
}> {
  const owners = new Map<string, string>();
  const diagnostics: SourceDiagnostic[] = [];
  if (!clientId || !clientSecret) {
    const item = diagnostic({
      source: "oauth/v1/token/resources",
      status: "error",
      message: "Roblox OAuth app credentials are missing on the server.",
      hint: "Configure ROBLOX_CLIENT_ID and ROBLOX_CLIENT_SECRET, then reconnect with Roblox.",
    });
    return { ok: false, status: 0, ids: [], owners, diagnostics: [item] };
  }

  const endpoint = "https://apis.roblox.com/oauth/v1/token/resources";
  const result = await getJson(endpoint, undefined, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, client_id: clientId, client_secret: clientSecret }).toString(),
  });
  if (!result.ok) {
    return {
      ok: false,
      status: result.status,
      ids: [],
      owners,
      diagnostics: [diagnosticFromResult({
        source: "oauth/v1/token/resources",
        endpoint: safeEndpoint(endpoint),
        result,
        hint: "Reconnect with Roblox and approve the experiences you want RoPulse AI to read.",
      })],
    };
  }

  const infos = Array.isArray(asRecord(result.data).resource_infos)
    ? (asRecord(result.data).resource_infos as unknown[])
    : [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const raw of infos) {
    const info = asRecord(raw);
    const ownerType = String(asRecord(info.owner).type ?? "");
    const resources = asRecord(info.resources);
    const universe = asRecord(resources.universe);
    const values = Array.isArray(universe.ids) ? universe.ids : [];
    for (const value of values) {
      const universeId = cleanUniverseId(String(value));
      if (!universeId || seen.has(universeId)) continue;
      seen.add(universeId);
      ids.push(universeId);
      if (ownerType) owners.set(universeId, ownerType);
    }
  }
  diagnostics.push(diagnostic({
    source: "oauth/v1/token/resources",
    status: ids.length ? "ok" : "partial",
    endpoint: safeEndpoint(endpoint),
    httpStatus: result.status,
    message: ids.length ? `${ids.length} authorized universe ID(s) returned.` : "Roblox returned no universe grants.",
    hint: ids.length ? undefined : "Reconnect and approve at least one experience in the Roblox authorization screen.",
  }));
  return { ok: true, status: result.status, ids, owners, diagnostics };
}

function queryWindow(days: number): { startTime: string; endTime: string } {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end.getTime() - days * 86_400_000);
  return { startTime: start.toISOString(), endTime: end.toISOString() };
}

function windowLabel(window: { startTime: string; endTime: string }): string {
  const span = Date.parse(window.endTime) - Date.parse(window.startTime);
  const days = Math.max(1, Math.round(span / 86_400_000));
  return `${days}-day`;
}

function extractMetricSeries(data: unknown): SeriesPoint[] {
  const values = Array.isArray(asRecord(data).values) ? (asRecord(data).values as unknown[]) : [];
  const seriesRows = values.filter((row) => Array.isArray(asRecord(row).dataPoints));
  const chosen = seriesRows.find((row) => {
    const breakdowns = asRecord(row).breakdowns;
    return Array.isArray(breakdowns) && breakdowns.length === 0;
  }) ?? seriesRows[0];
  if (!chosen) return [];
  const points = (asRecord(chosen).dataPoints as unknown[]).map((raw) => {
    const point = asRecord(raw);
    return {
      label: String(point.time ?? "").slice(0, 10),
      value: asNumber(point.value) ?? NaN,
    };
  });
  return points
    .filter((point) => point.label && Number.isFinite(point.value))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function pollUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.replace(/^\//, "");
  if (clean.startsWith("analytics-query-api/")) return `https://apis.roblox.com/${clean}`;
  return `${ANALYTICS_BASE}/${clean}`;
}

async function queryMetric(
  universeId: string,
  token: string,
  query: MetricQuery,
  window: { startTime: string; endTime: string },
): Promise<MetricResult> {
  const endpoint = `${ANALYTICS_BASE}/v1/universes/${universeId}/metrics`;
  const result = await getJson(endpoint, token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      metric: query.metric,
      granularity: "OneDay",
      startTime: window.startTime,
      endTime: window.endTime,
    }),
  });

  let payload = asRecord(result.data);
  if (!result.ok) {
    return {
      key: query.key,
      metric: query.metric,
      series: [],
      diagnostic: diagnosticFromResult({
        source: "analytics-query-api/v1/universes/{id}/metrics",
        endpoint: safeEndpoint(endpoint),
        result,
        requiredScope: "universe.analytics:read",
      }),
    };
  }

  let polls = 0;
  while (payload.done === false && polls < 5) {
    const path = String(payload.path ?? "");
    if (!path) break;
    polls += 1;
    await new Promise((resolve) => setTimeout(resolve, 350));
    const poll = await getJson(pollUrl(path), token);
    payload = asRecord(poll.data);
    if (!poll.ok) {
      return {
        key: query.key,
        metric: query.metric,
        series: [],
        diagnostic: diagnosticFromResult({
          source: "analytics-query-api/v1/operations/metrics/{operationId}",
          endpoint: safeEndpoint(pollUrl(path)),
          result: poll,
          requiredScope: "universe.analytics:read",
        }),
      };
    }
  }

  const operationError = asRecord(payload.error);
  if (operationError.message || (payload.done === false && polls >= 5)) {
    const message = String(operationError.message ?? "Analytics query was still processing after polling.");
    return {
      key: query.key,
      metric: query.metric,
      series: [],
      diagnostic: diagnostic({
        source: "analytics-query-api/v1/operations/metrics/{operationId}",
        status: "unavailable",
        endpoint: safeEndpoint(endpoint),
        httpStatus: result.status,
        code: asNumber(operationError.code),
        message,
        hint: statusHint(result.status, "universe.analytics:read", token),
        requiredScope: "universe.analytics:read",
      }),
    };
  }

  const series = extractMetricSeries(payload);
  const latest = series.length ? series[series.length - 1].value : undefined;
  return {
    key: query.key,
    metric: query.metric,
    latest,
    series,
    diagnostic: diagnostic({
      source: "analytics-query-api/v1/universes/{id}/metrics",
      status: latest === undefined ? "pending" : "ok",
      endpoint: safeEndpoint(endpoint),
      httpStatus: result.status,
      message: latest === undefined
        ? `${query.metric} returned no data points for this ${windowLabel(window)} window.`
        : `${query.metric} returned ${series.length} daily point(s).`,
      hint: latest === undefined
        ? "Roblox reports analytics in UTC daily buckets and can lag by a day; low-traffic experiences may have no rows in a short window. Switch the window or check again later."
        : undefined,
      requiredScope: "universe.analytics:read",
    }),
  };
}

function groupBlock(args: {
  label: string;
  source: string;
  results: MetricResult[];
}): DataBlock {
  const withValues = args.results.filter((result) => result.latest !== undefined);
  const failed = args.results.filter((result) => result.latest === undefined);
  const metrics: Record<string, string | number | boolean> = { metricCount: withValues.length };
  for (const result of withValues) metrics[result.key] = result.latest as number;

  const seriesByMetric: Record<string, SeriesPoint[]> = {};
  for (const result of args.results) if (result.series.length) seriesByMetric[result.key] = result.series;

  const isEmptyPoint = (result: MetricResult) =>
    (result.diagnostic.status === "pending" || result.diagnostic.status === "partial")
    && (!result.diagnostic.httpStatus || result.diagnostic.httpStatus < 400);
  const empty = failed.filter(isEmptyPoint);
  const blocked = failed.filter((result) => !isEmptyPoint(result));
  const status: DataStatus = !failed.length
    ? "ok"
    : withValues.length
      ? "partial"
      : empty.length && !blocked.length
        ? "pending"
        : blocked.some((result) => result.diagnostic.status === "error")
          ? "error"
          : "unavailable";
  const failedNames = failed.map((item) => item.metric);
  const shortList = failedNames.slice(0, 3).join(", ") + (failedNames.length > 3 ? ` +${failedNames.length - 3} more` : "");
  const detail = blocked.length
    ? blocked[0].diagnostic.message
    : "Roblox uses UTC daily buckets and reporting can lag by a day; low-traffic experiences may have no rows in a short window.";
  const reason = failed.length
    ? `${!withValues.length ? `${args.label} has no values yet` : `Partial — ${failed.length} metric(s) unavailable`} (${shortList}). ${detail}`
    : undefined;

  return {
    available: withValues.length > 0,
    status,
    reason,
    source: args.source,
    diagnostics: args.results.map((result) => result.diagnostic),
    metrics,
    series: withValues[0]?.series ?? [],
    seriesByMetric,
    emptyMetrics: empty.map((item) => item.key),
  };
}

async function fetchCampaigns(universeId: string, token: string): Promise<DataBlock> {
  const endpoint = `https://apis.roblox.com/ads-management/v1/campaigns?targetUniverseIds=${universeId}&maxPageSize=50`;
  const result = await getJson(endpoint, token);
  const baseDiagnostic = diagnosticFromResult({
    source: "ads-management/v1/campaigns",
    endpoint: safeEndpoint(endpoint),
    result,
    requiredScope: "ad.campaign:read",
  });

  if (!result.ok) {
    return unavailable("Ad campaign data unavailable. " + baseDiagnostic.message, "ads-management/v1/campaigns", {
      status: "error",
      httpStatus: result.status,
      diagnostics: [baseDiagnostic],
    });
  }

  const rows = Array.isArray(asRecord(result.data).campaigns) ? (asRecord(result.data).campaigns as unknown[]) : [];
  const metrics: Record<string, string | number | boolean> = {
    campaignCount: rows.length,
    activeCampaigns: 0,
    servingCampaigns: 0,
  };
  const summaries: string[] = [];
  for (const raw of rows) {
    const item = asRecord(raw);
    const status = String(item.status ?? "");
    const delivery = String(item.deliveryStatus ?? "");
    if (status === "ACTIVE") metrics.activeCampaigns = Number(metrics.activeCampaigns) + 1;
    if (delivery === "SERVING") metrics.servingCampaigns = Number(metrics.servingCampaigns) + 1;
    if (summaries.length < 5) {
      summaries.push(`${String(item.name ?? "Campaign")} (${delivery || status || "unknown"})`);
    }
  }
  if (summaries.length) metrics.campaignSummary = summaries.join(", ");

  return {
    available: true,
    status: "ok",
    source: "ads-management/v1/campaigns",
    endpoint: safeEndpoint(endpoint),
    diagnostics: [diagnostic({
      source: "ads-management/v1/campaigns",
      status: "ok",
      endpoint: safeEndpoint(endpoint),
      httpStatus: result.status,
      message: `${rows.length} campaign(s) returned. Only status and budget fields are read.`,
    })],
    metrics,
    series: [],
  };
}

async function fetchCatalogCounts(universeId: string, token: string): Promise<{
  metrics: Record<string, string | number | boolean>;
  diagnostics: SourceDiagnostic[];
}> {
  const targets = [
    {
      source: "developer-products/v2/.../developer-products/creator",
      url: `https://apis.roblox.com/developer-products/v2/universes/${universeId}/developer-products/creator?pageSize=50`,
      countKey: "developerProductCount",
      saleKey: "developerProductsForSale",
      arrayKey: "developerProducts",
      scope: "developer-product:read",
    },
    {
      source: "game-passes/v1/.../game-passes/creator",
      url: `https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes/creator?pageSize=50`,
      countKey: "gamePassCount",
      saleKey: "gamePassesForSale",
      arrayKey: "gamePasses",
      scope: "game-pass:read",
    },
  ] as const;

  const results = await Promise.all(targets.map((target) => getJson(target.url, token)));
  const metrics: Record<string, string | number | boolean> = {};
  const diagnostics: SourceDiagnostic[] = [];

  results.forEach((result, index) => {
    const target = targets[index];
    const base = diagnosticFromResult({
      source: target.source,
      endpoint: safeEndpoint(target.url),
      result,
      requiredScope: target.scope,
    });
    diagnostics.push(base);
    if (!result.ok) {
      metrics[target.countKey] = "unavailable";
      return;
    }
    const root = asRecord(result.data);
    const rows = Array.isArray(root[target.arrayKey])
      ? (root[target.arrayKey] as unknown[])
      : Array.isArray(root.data) ? (root.data as unknown[]) : [];
    metrics[target.countKey] = rows.length;
    metrics[target.saleKey] = rows.filter((row) => asRecord(row).isForSale === true).length;
  });

  return { metrics, diagnostics };
}

type TrackingSource = { value: number; key: string; label: string; source: string };

/** Highest-priority real value for the daily Before / After snapshot. */
export function trackingSource(context: GameContext): TrackingSource | null {
  const dau = context.analytics.metrics.dailyActiveUsers;
  if (typeof dau === "number" && Number.isFinite(dau)) {
    return { value: dau, key: "dailyActiveUsers", label: "Daily active users", source: "analytics-query-api DailyActiveUsers" };
  }
  const visits = context.metadata.metrics.publicVisits;
  if (typeof visits === "number" && Number.isFinite(visits)) {
    return { value: visits, key: "visits", label: "Public lifetime visits", source: "games.roblox.com visits" };
  }
  return null;
}

/**
 * Real value for short interval check-ins. Public presence moves within a day;
 * when Roblox does not return it, lifetime visits or daily analytics are used.
 * Roblox analytics itself remains daily — a slot never fabricates intraday data.
 */
export function intervalTrackingSource(context: GameContext): TrackingSource | null {
  const candidates: Array<[unknown, string, string, string]> = [
    [context.metadata.metrics.currentlyPlaying, "currentlyPlaying", "Players online now", "games/v1/games playing"],
    [context.metadata.metrics.publicVisits, "publicVisits", "Public lifetime visits", "games/v1/games visits"],
    [context.analytics.metrics.dailyActiveUsers, "dailyActiveUsers", "Daily active users", "analytics-query-api DailyActiveUsers"],
  ];
  for (const [value, key, label, source] of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) return { value, key, label, source };
  }
  return null;
}

async function trackingBlock(args: {
  universeId: string;
  days: number;
  metricResults: MetricResult[];
  publicDetails?: GameDetails;
}): Promise<DataBlock> {
  const dau = args.metricResults.find((result) => result.key === "dailyActiveUsers" && result.latest !== undefined);
  const publicVisits = args.publicDetails?.visits;
  const daily: TrackingSource | null = dau?.latest !== undefined
    ? { value: dau.latest, key: "dailyActiveUsers", label: "Daily active users", source: "analytics-query-api DailyActiveUsers" }
    : publicVisits !== undefined
      ? { value: publicVisits, key: "visits", label: "Public lifetime visits", source: "games.roblox.com visits" }
      : null;
  const sourceValue = daily?.value;
  const snapshot = sourceValue === undefined
    ? null
    : await recordDailySnapshot({
        universeId: args.universeId,
        value: sourceValue,
        metricKey: daily?.key ?? "visits",
        metricLabel: daily?.label ?? "Public lifetime visits",
        source: daily?.source ?? "games.roblox.com visits",
        priority: daily?.key === "dailyActiveUsers" ? 2 : 1,
      });

  const stored = await readTrackingSnapshots(args.universeId, args.days);
  const snapshots = stored.snapshots;
  if (!snapshots.length) {
    return unavailable(
      snapshot
        ? "No daily tracking snapshots were recorded because Roblox returned no usable baseline value."
        : "No daily tracking snapshots have been recorded for this experience.",
      "daily-tracking-snapshots",
      { status: sourceValue === undefined ? "unavailable" : "error" },
    );
  }

  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];
  const delta = last.value - first.value;
  const deltaPercent = first.value === 0 ? "n/a" : `${((delta / first.value) * 100).toFixed(1)}%`;
  const diagnostics: SourceDiagnostic[] = [diagnostic({
    source: "daily-tracking-snapshots",
    status: "ok",
    message: `Day 1 baseline recorded from ${first.metricLabel} via ${first.source}.`,
    hint: stored.warning ?? "One real snapshot is recorded per UTC day; a higher-priority analytics value replaces a public baseline.",
  })];

  return {
    available: true,
    status: stored.persisted ? "ok" : "partial",
    source: "daily-tracking-snapshots",
    reason: stored.warning,
    diagnostics,
    metrics: {
      before: first.value,
      after: last.value,
      delta,
      deltaPercent,
      snapshots: snapshots.length,
      metric: last.metricLabel,
      baselineDate: first.date,
      latestDate: last.date,
      persistence: stored.persisted ? "saved server-side" : "memory only",
    },
    series: snapshots.map((item) => ({ label: `D${item.day}`, value: item.value })),
  };
}

function cacheKey(universeId: string, days: number, token?: string): string {
  const fingerprint = token
    ? createHash("sha256").update(token).digest("base64url").slice(0, 12)
    : "none";
  return `${universeId}:${days}:${fingerprint}`;
}

export async function listUniverses(args: {
  token?: string;
  clientId?: string;
  clientSecret?: string;
}): Promise<{
  connected: boolean;
  games: Game[];
  message: string;
  source: string;
  diagnostics?: SourceDiagnostic[];
}> {
  const { token, clientId, clientSecret } = args;
  if (!token) {
    return {
      connected: false,
      games: [],
      message: "Connect with Roblox and approve the experiences you want RoPulse AI to read.",
      source: "oauth-required",
    };
  }

  const authorized = await fetchAuthorizedUniverses(token, clientId, clientSecret);
  if (!authorized.ok) {
    return {
      connected: true,
      games: [],
      message: authorized.diagnostics[0]?.message ?? "Roblox could not return authorized experiences.",
      source: "oauth-resources-error",
      diagnostics: authorized.diagnostics,
    };
  }
  if (!authorized.ids.length) {
    return {
      connected: true,
      games: [],
      message: "Roblox returned no experience access. Reconnect and approve at least one personal or group experience on the authorization screen.",
      source: "oauth-resources",
      diagnostics: authorized.diagnostics,
    };
  }

  const [detailsResult, thumbnailResult] = await Promise.all([
    fetchGameDetails(authorized.ids),
    fetchThumbnailImages(authorized.ids),
  ]);

  let baselines = 0;
  await mapWithConcurrency(authorized.ids, 5, async (universeId) => {
    const visits = detailsResult.records.get(universeId)?.visits;
    if (visits === undefined) return;
    await recordDailySnapshot({
      universeId,
      value: visits,
      metricKey: "visits",
      metricLabel: "Public lifetime visits",
      source: "games.roblox.com visits",
      priority: 1,
    });
    baselines += 1;
  });

  const games: Game[] = authorized.ids.map((universeId) => ({
    universeId,
    name: detailsResult.records.get(universeId)?.name || `Roblox experience ${universeId}`,
    rootPlaceId: detailsResult.records.get(universeId)?.rootPlaceId || undefined,
    ownerType: authorized.owners.get(universeId),
    thumbnailUrl: thumbnailResult.records.get(universeId)?.urls[0],
  }));

  return {
    connected: true,
    games,
    message: `${games.length} authorized experience${games.length === 1 ? "" : "s"} loaded from Roblox OAuth${baselines ? `; Day 1 baseline${baselines === 1 ? "" : "s"} recorded from public visits` : ""}.`,
    source: "oauth/v1/token/resources + games/v1/games + thumbnails/v1",
    diagnostics: [...authorized.diagnostics, ...detailsResult.diagnostics, ...thumbnailResult.diagnostics],
  };
}

export async function loadGameContext(args: {
  universeId: string;
  token?: string;
  days: number;
  force?: boolean;
}): Promise<GameContext> {
  const universeId = cleanUniverseId(args.universeId);
  const days = Math.max(1, Math.min(30, Math.round(args.days) || 7));
  const key = cacheKey(universeId, days, args.token);
  const cached = contextCache.get(key);
  if (!args.force && cached && cached.expiresAt > Date.now()) return cached.context;

  const context: GameContext = {
    universeId,
    name: "",
    connected: Boolean(args.token),
    metadata: unavailable("Select an authorized Roblox experience first."),
    analytics: unavailable("Connect Roblox with universe.analytics:read to read metrics."),
    monetization: unavailable("Connect Roblox with universe.analytics:read to read revenue metrics."),
    campaigns: unavailable("Connect Roblox with ad.campaign:read to read campaign data."),
    thumbnails: unavailable("Connect Roblox to read thumbnail images."),
    thumbnailImpressions: unavailable("Connect Roblox with universe.analytics:read to read thumbnail impressions."),
    tracking: unavailable("Select an authorized Roblox experience to start daily tracking."),
    trackingEvents: [],
    trackingDays: days,
    fetchedAt: new Date().toISOString(),
  };
  if (!universeId) return context;

  const [detailsResult, thumbnailResult] = await Promise.all([
    fetchGameDetails([universeId]),
    fetchThumbnailImages([universeId]),
  ]);
  const details = detailsResult.records.get(universeId);
  const thumbRecord = thumbnailResult.records.get(universeId);

  context.name = details?.name || `Roblox experience ${universeId}`;
  const metadataMetrics: Record<string, string | number | boolean> = {
    universeId,
    name: context.name,
  };
  if (details?.rootPlaceId) metadataMetrics.rootPlaceId = details.rootPlaceId;
  if (details?.ownerType) metadataMetrics.ownerType = details.ownerType;
  if (details?.ownerName) metadataMetrics.owner = details.ownerName;
  if (details?.visits !== undefined) metadataMetrics.publicVisits = details.visits;
  if (details?.playing !== undefined) metadataMetrics.currentlyPlaying = details.playing;
  context.metadata = {
    available: Boolean(details?.name),
    status: details?.name ? "ok" : "unavailable",
    reason: details?.name ? undefined : "Roblox public game metadata returned no record for this universe.",
    source: "games/v1/games",
    diagnostics: [...detailsResult.diagnostics, ...thumbnailResult.diagnostics].filter(
      (item) => item.source === "games/v1/games",
    ),
    metrics: metadataMetrics,
    series: [],
  };

  const imageMetrics: Record<string, string | number | boolean> = {};
  if (thumbRecord?.urls.length) {
    imageMetrics.thumbnailUrl = thumbRecord.urls[0];
    imageMetrics.imageCount = thumbRecord.urls.length;
    thumbRecord.urls.slice(0, 5).forEach((url, index) => { imageMetrics[`imageUrl${index + 1}`] = url; });
    imageMetrics.thumbnailState = thumbRecord.state;
  }
  const thumbnailBlocked = thumbnailResult.diagnostics.some((item) => item.status === "error" || item.status === "unavailable");
  context.thumbnails = {
    available: Boolean(thumbRecord?.urls.length),
    status: thumbRecord?.urls.length ? "ok" : thumbnailBlocked ? "unavailable" : "pending",
    reason: thumbRecord?.urls.length
      ? "These are image URLs only. Impression metrics are requested separately from Analytics."
      : "No completed thumbnail image URL was returned by Roblox yet; retry the thumbnail sync.",
    source: "thumbnails/v1/games/multiget/thumbnails",
    diagnostics: thumbnailResult.diagnostics,
    metrics: imageMetrics,
    series: [],
  };

  let allMetricResults: MetricResult[] = [];

  if (args.token) {
    const window = queryWindow(days);
    const [metricResults, campaignsResult, catalogResult] = await Promise.all([
      mapWithConcurrency(METRIC_QUERIES, 4, (query) => queryMetric(universeId, args.token as string, query, window)),
      fetchCampaigns(universeId, args.token),
      fetchCatalogCounts(universeId, args.token),
    ]);
    allMetricResults = metricResults;

    const excludedFromAnalytics = new Set([
      "dailyRevenue", "averageRevenuePerUser", "payingUsers",
      "thumbnailImpressions", "thumbnailQualifiedPTR", "adPublisherImpressions",
    ]);
    context.analytics = groupBlock({
      label: "Analytics",
      source: "analytics-query-api/v1/universes/{id}/metrics",
      results: metricResults.filter((result) => !excludedFromAnalytics.has(result.key)),
    });
    context.monetization = groupBlock({
      label: "Monetization",
      source: "analytics-query-api + developer-products + game-passes",
      results: metricResults.filter((result) => ["dailyRevenue", "averageRevenuePerUser", "payingUsers"].includes(result.key)),
    });
    context.monetization.metrics = { ...context.monetization.metrics, ...catalogResult.metrics };
    context.monetization.diagnostics = [...context.monetization.diagnostics, ...catalogResult.diagnostics];
    if (context.monetization.reason && catalogResult.diagnostics.some((item) => item.status !== "ok")) {
      context.monetization.status = context.monetization.available ? "partial" : "unavailable";
    }

    context.thumbnailImpressions = groupBlock({
      label: "Thumbnail impressions",
      source: "analytics-query-api/v1/universes/{id}/metrics",
      results: metricResults.filter((result) => ["thumbnailImpressions", "thumbnailQualifiedPTR"].includes(result.key)),
    });
    context.thumbnailImpressions.reason = context.thumbnailImpressions.available
      ? "Impression metrics come from Analytics (30-day retention). Public thumbnail URLs are a separate source."
      : `Thumbnail image URLs may still be available, but impressions are unavailable. ${context.thumbnailImpressions.reason ?? ""}`.trim();

    context.campaigns = {
      ...campaignsResult,
      metrics: {
        ...campaignsResult.metrics,
        ...Object.fromEntries(
          metricResults
            .filter((result) => result.key === "adPublisherImpressions" && result.latest !== undefined)
            .map((result) => [result.key, result.latest as number]),
        ),
      },
      diagnostics: [
        ...campaignsResult.diagnostics,
        ...metricResults.filter((result) => result.key === "adPublisherImpressions").map((result) => result.diagnostic),
      ],
    };
    if (!context.campaigns.available && context.campaigns.metrics.adPublisherImpressions !== undefined) {
      context.campaigns.available = true;
      context.campaigns.status = "partial";
      context.campaigns.reason = "Campaign list unavailable, but Roblox returned ad publisher impression metrics.";
    }
  } else {
    const diag = diagnostic({
      source: "oauth",
      status: "unavailable",
      message: "No read-only Roblox OAuth token is available.",
      hint: "Sign in with Roblox and approve the experiences you want RoPulse AI to read.",
    });
    context.metadata.diagnostics.push(diag);
    context.thumbnails.diagnostics.push(diag);
  }

  const seriesByMetric = {
    ...(context.analytics.seriesByMetric ?? {}),
    ...(context.monetization.seriesByMetric ?? {}),
    ...(context.thumbnailImpressions.seriesByMetric ?? {}),
  };
  context.analytics.seriesByMetric = seriesByMetric;
  context.tracking = await trackingBlock({
    universeId,
    days,
    metricResults: allMetricResults,
    publicDetails: details,
  });
  context.trackingEvents = await readTrackingEvents(universeId, 12);

  contextCache.set(key, { expiresAt: Date.now() + CONTEXT_CACHE_MS, context });
  return context;
}

function diagnosticText(item: SourceDiagnostic): string {
  const parts = [
    item.source,
    item.status,
    item.httpStatus ? `HTTP ${item.httpStatus}` : "",
    item.code !== undefined ? `code ${item.code}` : "",
    item.message,
    item.hint ? `Hint: ${item.hint}` : "",
  ].filter(Boolean);
  return parts.join(" | ");
}

/** Compact, factual context string for the AI. Never invents a metric. */
export function contextToPrompt(context: GameContext): string {
  function block(label: string, data: DataBlock) {
    const values = Object.entries(data.metrics)
      .filter(([, value]) => typeof value !== "string" || !value.startsWith("https://"))
      .map(([key, value]) => `${key}=${value}`)
      .join("; ");
    const imageUrls = Object.entries(data.metrics)
      .filter(([, value]) => typeof value === "string" && value.startsWith("https://"))
      .map(([key, value]) => `${key}=${value}`)
      .join("; ");
    const series = data.series.length
      ? ` series=${data.series.slice(0, 30).map((point) => `${point.label}:${point.value}`).join(", ")}`
      : "";
    const diagnostics = data.diagnostics.length
      ? ` diagnostics=${data.diagnostics.map(diagnosticText).join(" / ")}`
      : "";
    const status = `${label}: ${data.available ? "available" : "unavailable"} (${data.status})`;
    const reason = data.reason ? ` reason=${data.reason}` : "";
    const source = data.source ? ` source=${data.source}` : "";
    const payload = [values, imageUrls].filter(Boolean).join("; ");
    return `${status}${reason}.${payload ? ` ${payload}` : ""}${series}${source}${diagnostics}.`;
  }

  const events = (context.trackingEvents ?? [])
    .slice(0, 8)
    .map((event) => `${event.type}: ${event.label}`)
    .join("; ");

  return [
    `Selected experience: ${context.name || "unnamed"} (universeId ${context.universeId}).`,
    `Connection: ${context.connected ? "read-only Roblox OAuth token present" : "not connected — no token available"}.`,
    `Tracking window: Day 1 up to Day ${context.trackingDays}. Retrieved ${context.fetchedAt}.`,
    block("Universe metadata", context.metadata),
    block("Analytics", context.analytics),
    block("Monetization", context.monetization),
    block("Ad campaigns", context.campaigns),
    block("Thumbnail images", context.thumbnails),
    block("Thumbnail impressions", context.thumbnailImpressions),
    block("Daily tracking / Before vs. After", context.tracking),
    events ? `Recent local product events (not Roblox data): ${events}.` : "",
  ].filter(Boolean).join("\n");
}
