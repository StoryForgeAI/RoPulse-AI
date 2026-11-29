/**
 * Read-only Roblox data adapter.
 * Every endpoint is a GET/POST that never writes to Roblox. When an endpoint is
 * unavailable, the block is explicitly marked unavailable — no placeholder data.
 */
export type Game = {
  universeId: string;
  name: string;
  rootPlaceId?: string;
  ownerType?: string;
  thumbnailUrl?: string;
};

export type DataBlock = {
  available: boolean;
  reason?: string;
  source?: string;
  metrics: Record<string, string | number>;
  series: Array<{ label: string; value: number }>;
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
  tracking: DataBlock;
  trackingDays: number;
};

type JsonResult = { ok: boolean; status: number; data?: unknown };

function unavailable(reason: string): DataBlock {
  return { available: false, reason, metrics: {}, series: [] };
}

async function getJson(url: string, token?: string, init?: RequestInit): Promise<JsonResult> {
  try {
    const response = await fetch(url, {
      ...init,
      method: init?.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, status: response.status, data: await response.json() };
  } catch {
    return { ok: false, status: 0 };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function collectMetrics(value: unknown): Record<string, string | number> {
  const root = asRecord(value);
  const metrics: Record<string, string | number> = {};
  for (const [key, item] of Object.entries(root)) {
    if (typeof item === "number" || typeof item === "string") metrics[key] = item;
  }
  const nested = root.data ?? root.metrics ?? root.results;
  if (nested && nested !== value) Object.assign(metrics, collectMetrics(nested));
  return metrics;
}

function collectSeries(value: unknown): Array<{ label: string; value: number }> {
  const root = asRecord(value);
  const candidates = root.series ?? root.timeSeries ?? root.data ?? root.results ?? root.dataPoints;
  if (!Array.isArray(candidates)) return [];
  const series: Array<{ label: string; value: number }> = [];
  for (const raw of candidates) {
    const item = asRecord(raw);
    const label = String(item.date ?? item.label ?? item.day ?? item.name ?? `D${series.length + 1}`);
    const value = Number(item.value ?? item.count ?? item.impressions ?? item.players ?? item.ctr);
    if (Number.isFinite(value)) series.push({ label, value });
  }
  return series;
}

async function fetchThumbnails(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const url = `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${ids.slice(0, 20).join(",")}&size=480x270&format=Png&isCircular=false`;
  const result = await getJson(url);
  const root = asRecord(result.data);
  const items = Array.isArray(root.data) ? root.data : [];
  for (const raw of items) {
    const item = asRecord(raw);
    const id = String(item.targetId ?? "");
    const imageUrl = typeof item.imageUrl === "string" ? item.imageUrl : "";
    if (id && imageUrl) map.set(id, imageUrl);
  }
  return map;
}

function chunkIds(ids: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += size) chunks.push(ids.slice(index, index + size));
  return chunks;
}

/** Public, read-only game metadata. Never used to discover which games are authorized. */
async function fetchGameDetails(ids: string[]): Promise<Map<string, { name: string; rootPlaceId: string }>> {
  const details = new Map<string, { name: string; rootPlaceId: string }>();
  for (const group of chunkIds(ids, 50)) {
    const result = await getJson(`https://games.roblox.com/v1/games?universeIds=${group.join(",")}`);
    const rows = Array.isArray(asRecord(result.data).data) ? (asRecord(result.data).data as unknown[]) : [];
    for (const raw of rows) {
      const item = asRecord(raw);
      const universeId = String(item.id ?? item.universeId ?? "").replace(/\D/g, "");
      if (!universeId) continue;
      details.set(universeId, {
        name: String(item.name ?? ""),
        rootPlaceId: String(asRecord(item.rootPlace).id ?? item.rootPlaceId ?? ""),
      });
    }
  }
  return details;
}

/**
 * Roblox OAuth v2.0 resource introspection. The user selects personal or group
 * experiences on Roblox's authorization screen; this endpoint tells us exactly
 * which universes were granted. No owner type or ID is guessed locally.
 */
async function fetchAuthorizedUniverses(
  token: string,
  clientId?: string,
  clientSecret?: string,
): Promise<{ ok: boolean; status: number; ids: string[]; owners: Map<string, string> }> {
  const owners = new Map<string, string>();
  if (!clientId || !clientSecret) return { ok: false, status: 0, ids: [], owners };

  const result = await getJson("https://apis.roblox.com/oauth/v1/token/resources", undefined, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, client_id: clientId, client_secret: clientSecret }).toString(),
  });
  if (!result.ok) return { ok: false, status: result.status, ids: [], owners };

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
      const universeId = String(value).replace(/\D/g, "").slice(0, 20);
      if (!universeId || seen.has(universeId)) continue;
      seen.add(universeId);
      ids.push(universeId);
      if (ownerType) owners.set(universeId, ownerType);
    }
  }

  return { ok: true, status: result.status, ids, owners };
}

export async function listUniverses(args: {
  token?: string;
  clientId?: string;
  clientSecret?: string;
}): Promise<{ connected: boolean; games: Game[]; message: string; source: string }> {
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
      message: authorized.status
        ? `Roblox could not return authorized experiences (status ${authorized.status}). Reconnect with Roblox and grant experience access again.`
        : "Roblox OAuth app credentials are missing on the server. Reconnect after configuring ROBLOX_CLIENT_ID and ROBLOX_CLIENT_SECRET.",
      source: "oauth-resources-error",
    };
  }

  if (!authorized.ids.length) {
    return {
      connected: true,
      games: [],
      message: "Roblox returned no experience access. Reconnect with Roblox and approve at least one personal or group experience on the authorization screen.",
      source: "oauth-resources",
    };
  }

  const [details, thumbnails] = await Promise.all([
    fetchGameDetails(authorized.ids),
    fetchThumbnails(authorized.ids),
  ]);
  const games: Game[] = authorized.ids.map((universeId) => ({
    universeId,
    name: details.get(universeId)?.name || `Roblox experience ${universeId}`,
    rootPlaceId: details.get(universeId)?.rootPlaceId || undefined,
    ownerType: authorized.owners.get(universeId),
    thumbnailUrl: thumbnails.get(universeId),
  }));

  return {
    connected: true,
    games,
    message: `${games.length} authorized experience${games.length === 1 ? "" : "s"} loaded from Roblox OAuth.`,
    source: "oauth/v1/token/resources + games/v1/games",
  };
}

export async function loadGameContext(args: {
  universeId: string;
  token?: string;
  days: number;
}): Promise<GameContext> {
  const { universeId, token, days } = args;
  const context: GameContext = {
    universeId,
    name: "",
    connected: Boolean(token),
    metadata: unavailable("Connect Roblox to read universe metadata."),
    analytics: unavailable("Connect Roblox with analytics scopes to read metrics."),
    monetization: unavailable("Connect Roblox with monetization scopes to read revenue data."),
    campaigns: unavailable("Connect Roblox with ads scopes to read campaign data."),
    thumbnails: unavailable("Connect Roblox to read thumbnail impressions."),
    tracking: unavailable("No daily tracking snapshots have been recorded for this experience."),
    trackingDays: days,
  };

  if (!universeId) {
    context.metadata = unavailable("Select a synced Roblox experience first.");
    context.analytics = unavailable("Select a synced Roblox experience first.");
    context.thumbnails = unavailable("Select a synced Roblox experience first.");
    context.campaigns = unavailable("Select a synced Roblox experience first.");
    context.monetization = unavailable("Select a synced Roblox experience first.");
    return context;
  }

  const cloud = await getJson(`https://apis.roblox.com/cloud/v2/universes/${universeId}`, token);
  const legacy = cloud.ok ? null : await getJson(`https://develop.roblox.com/v1/universes/${universeId}`, token);
  if (cloud.ok || legacy?.ok) {
    const payload = asRecord(cloud.data ?? legacy?.data);
    context.name = String(payload.name ?? payload.Name ?? "Connected experience");
    const owner = asRecord(payload.owner);
    context.metadata = {
      available: true,
      source: cloud.ok ? "Open Cloud universes/{id}" : "develop universes/{id}",
      metrics: {
        universeId,
        name: context.name,
        rootPlaceId: String(payload.rootPlaceId ?? payload.RootPlaceId ?? "unavailable"),
        ...(owner.name ? { owner: String(owner.name) } : {}),
      },
      series: [],
    };
  } else {
    context.metadata = unavailable(`Roblox universe metadata unavailable (status ${cloud.status || legacy?.status || 0}).`);
  }

  const thumb = await getJson(
    `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&size=480x270&format=Png&isCircular=false`,
  );
  if (thumb.ok) {
    const rows = Array.isArray(asRecord(thumb.data).data) ? (asRecord(thumb.data).data as unknown[]) : [];
    const imageUrl = typeof asRecord(rows[0]).imageUrl === "string" ? String(asRecord(rows[0]).imageUrl) : "";
    context.thumbnails = rows.length && imageUrl
      ? {
          available: true,
          source: "thumbnails.roblox.com/v1/games/multiget/thumbnails",
          metrics: { thumbnailUrl: imageUrl, thumbnailsReturned: rows.length },
          series: [],
        }
      : unavailable(`Thumbnail metadata unavailable (status ${thumb.status}; ${rows.length} thumbnail(s) returned).`);
  } else {
    context.thumbnails = unavailable(`Thumbnail metadata unavailable (status ${thumb.status}).`);
  }

  if (token) {
    const analytics = await getJson(
      `https://apis.roblox.com/analytics-query-api/v1/universes/${universeId}/metrics`,
      token,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startTime: new Date(Date.now() - days * 86_400_000).toISOString(),
          endTime: new Date().toISOString(),
          granularity: "DAY",
        }),
      },
    );
    if (analytics.ok) {
      context.analytics = {
        available: true,
        source: "analytics-query-api/v1/universes/{id}/metrics",
        metrics: collectMetrics(analytics.data),
        series: collectSeries(analytics.data),
      };
      if (context.analytics.series.length) {
        context.tracking = {
          available: true,
          source: "analytics-query-api/v1/universes/{id}/metrics",
          metrics: {
            before: context.analytics.series[0].value,
            after: context.analytics.series[context.analytics.series.length - 1].value,
            snapshots: context.analytics.series.length,
          },
          series: context.analytics.series,
        };
      }
    } else {
      context.analytics = unavailable(
        `Roblox analytics query unavailable (status ${analytics.status}). Check OAuth scopes or API availability.`,
      );
    }

    const campaigns = await getJson(`https://ads.roblox.com/v1/campaigns?universeId=${universeId}&limit=50`, token);
    context.campaigns = campaigns.ok
      ? {
          available: true,
          source: "ads/v1/campaigns",
          metrics: collectMetrics(campaigns.data),
          series: collectSeries(campaigns.data),
        }
      : unavailable(`Ad campaign data unavailable (status ${campaigns.status}).`);

    const payouts = await getJson(`https://groups.roblox.com/v1/universes/${universeId}/payouts`, token);
    context.monetization = payouts.ok
      ? {
          available: true,
          source: "groups/v1/universes/{id}/payouts",
          metrics: collectMetrics(payouts.data),
          series: collectSeries(payouts.data),
        }
      : unavailable(`Monetization data unavailable (status ${payouts.status}).`);
  }

  return context;
}

/** Compact, factual context string for the AI. Never invents a metric. */
export function contextToPrompt(context: GameContext): string {
  function block(label: string, data: DataBlock) {
    if (!data.available) return `${label}: unavailable — ${data.reason ?? "no data returned"}.`;
    const values = Object.entries(data.metrics)
      .map(([key, value]) => `${key}=${value}`)
      .join("; ");
    const series = data.series.length
      ? ` series=${data.series.map((point) => `${point.label}:${point.value}`).join(", ")}`
      : "";
    return `${label}: ${values || "no scalar values returned"}${series}. Source: ${data.source ?? "Roblox"}.`;
  }

  return [
    `Selected experience: ${context.name || "unnamed"} (universeId ${context.universeId}).`,
    `Connection: ${context.connected ? "read-only Roblox OAuth token present" : "not connected — no token available"}.`,
    `Tracking window: Day 1 up to Day ${context.trackingDays}.`,
    block("Universe metadata", context.metadata),
    block("Analytics", context.analytics),
    block("Monetization", context.monetization),
    block("Ad campaigns", context.campaigns),
    block("Thumbnail impressions", context.thumbnails),
    block("Daily tracking / Before vs. After", context.tracking),
  ].join("\n");
}
