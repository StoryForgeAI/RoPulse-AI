# RoPulse AI

RoPulse AI is a read-only Roblox analytics and growth app. It spots player drop-offs, tracks Before vs. After results daily for up to 30 days (depending on plan), and generates ready-to-copy fix prompts for Claude, Ropilot and similar tools.

Built with **Next.js App Router**, **TypeScript**, and **plain CSS** (design tokens + component styles). No PHP and no external UI framework.

> RoPulse AI is an independent third-party tool and is not affiliated with, endorsed, sponsored, or operated by Roblox Corporation. Connections are 100% read-only and never modify games, campaigns, thumbnails, or account settings. No bot players are used.

## Features

- Landing page with a single-focus sample leak diagnosis card, a copyable Claude / Ropilot fix prompt, and an up-to-30-day Before / After badge
- Simple three-step “From leak to fix, every single day.” section
- Bento feature grid, including **Thumbnail & Icon Generate (`BETA`)** on higher tiers
- Monthly / Annual pricing toggle — Free $0, Starter $19, Pro $49, Studio $99
- One-step Roblox OAuth v2.0 sign-in with exact Redirect URLs; Roblox itself handles personal and group experience approval
- Authenticated left-sidebar workspace with Dashboard, Chat, Analytics, Tracking and Thumbnail sections, collapse/desktop and mobile drawer, user context, authorized experience selector, `Refresh / Sync Games`, per-section `Refresh / Sync`, and Logout
- The greeting appears only on the main Dashboard section; secondary tabs use a concise section label
- Real read-only game context fetched server-side from the universes granted during OAuth; no manual Universe ID entry, no placeholder games and no invented metrics
  - Every source returns structured diagnostics (status, HTTP status, Roblox code, reason and next step) so `403`, `404` and missing scopes are explained exactly instead of appearing as empty data
  - **Chat** — full-height layout with a sticky composer, independently scrolling message history, jump-to-latest, selected-game starter prompts, compact working status, real markdown/structured SVG charts, and a one-click “Generate Fix Prompt for Claude / Ropilot”
  - **Analytics** — compact KPI cards and daily SVG charts from real Roblox `seriesByMetric`; a 24h / 3 / 7 / 14 / 30-day window selector, a manual `Refresh / Sync` action, non-blocking `Returned` / `No data points` / `Unavailable` badges on each metric and source, concise partial-data explanations (UTC daily buckets, reporting lag, low traffic), and collapsed source diagnostics. Available values render immediately when another source has no points; failed refreshes keep the last real values on screen
  - **Tracking** — select a connected experience, duration (24h / 3 / 7 / 14 / 30 days), 10 / 30 / 60-minute check interval and time range; a manual `Check in now` button records one real read-only Roblox slot instantly, while the external scheduler handles continuous check-ins. Significant drops turn red and spikes green, open exact before/after details on click, and generate a tailored Claude / Ropilot fix prompt for bad drops. Daily Day 1 → Day 30 Before / After snapshots and live local activity remain available
  - **Thumbnail & Icon Generate (`BETA`)** — high-CTR concepts via OpenAI image generation, with the selected game's live Roblox thumbnail image fetched from the public Thumbnails endpoint and shown clearly before/while generating concepts, plus a clean fallback and `Retry thumbnail` action when no image URL has loaded yet. Impression metrics stay separate and only appear when Analytics returns them
- Complete Privacy Policy and Terms of Service with legal placeholders

`BETA` appears only on Thumbnail & Icon Generate. There is no site-wide BETA badge.

## Routes

| Route | Description |
| --- | --- |
| `/` | Landing page |
| `/login` | Read-only permission summary, exact Redirect URLs and direct Roblox sign-in |
| `/dashboard` | Authenticated sidebar workspace (sections via `?tab=dashboard\|chat\|analytics\|tracking\|thumbnail`) |
| `/analytics`, `/tracking`, `/thumbnail` | Shortcuts into the matching dashboard section |
| `/api/auth/roblox/login` | Starts Roblox OAuth or the local demo flow |
| `/api/auth/roblox/callback` | Handles `code` / `state`, exchanges tokens when configured, sets session and encrypted OAuth cookies |
| `/api/auth/logout` | Clears session/OAuth cookies and returns to `/login` |
| `/api/roblox/universes` | Lists only the experiences granted in Roblox OAuth via `POST /oauth/v1/token/resources`; records the initial public-visit tracking baseline |
| `/api/roblox/context` | Loads normalized metadata, analytics, monetization, campaigns, thumbnail images, thumbnail impressions and daily tracking with per-source diagnostics; `?days=1\|3\|7\|14\|30` selects the UTC window and `?refresh=1` bypasses the short server cache |
| `/api/roblox/thumbnail` | Fetches the selected experience's live Roblox thumbnail image, state and source diagnostics independently of private Analytics; `?universeId=…` |
| `/api/tracking` | Reads snapshots, interval slots, config and recent local events; records deduplicated local product events only |
| `/api/tracking/check-now` | Browser-initiated, read-only check-in using the signed-in user's OAuth cookie; records one real interval slot immediately and never accepts client-submitted Roblox values |
| `/api/tracking/config` | Saves per-experience duration, interval and range plus encrypted server-only OAuth tokens for offline check-ins |
| `/api/tracking/tick` | Cron-friendly server-side check-in. `GET` or `POST` with `Authorization: Bearer <TRACKING_CRON_SECRET>`; pass `?universeId=…` or `?all=1`. Never accepts client-submitted Roblox values |
| `/api/tracking/stream` | Server-sent events for live snapshots, interval points, config and action updates |
| `/api/chat` | Streams status/answer events; server attaches full game context and exact unavailable reasons before calling OpenAI |
| `/api/thumbnail` | Server-side OpenAI image generation with game context and demo concept fallback |
| `/privacy` | Privacy Policy |
| `/tos` | Terms of Service |

## Local development

Requirements: Node.js 20+ and npm.

```bash
npm install
cp .env.example .env.local   # optional; no secrets needed for the demo flow
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Demo flow without credentials:

1. Go to `http://localhost:3000/login`
2. Click **Sign in with Roblox**
3. A read-only demo session is created and you land on `/dashboard`

Without OAuth credentials the dashboard intentionally has **no connected account and no games**. If Roblox returns no granted experiences, the workspace tells you to reconnect and approve experience access in the Roblox authorization screen — it never asks for a Universe ID. The AI states which metrics are unavailable, including the exact HTTP status or missing OAuth scope from server diagnostics, instead of inventing numbers. Chat answers, fix prompts and thumbnail concepts use deterministic fallbacks when OpenAI keys are missing. Add the variables below to enable live providers.

Local daily snapshots, interval points, tracking config and product events are stored in `.data/tracking-snapshots.json`, `.data/tracking-points.json`, `.data/tracking-config.json` and `.data/tracking-events.json` (all gitignored). Encrypted read-only OAuth tokens live only in the config file and are never returned to the browser. Writes are serialized and atomic where the host allows it; failed writes fall back to memory with an explicit warning. On ephemeral hosts RoPulse AI keeps data in memory and labels persistence as `memory only` in the Tracking panel.

## Environment variables

See `.env.example`. Never commit real secrets.

| Variable | Purpose |
| --- | --- |
| `ROBLOX_CLIENT_ID` | Roblox OAuth app client ID |
| `ROBLOX_CLIENT_SECRET` | Roblox OAuth app client secret |
| `ROBLOX_REDIRECT_URI` | Must exactly match the Redirect URL in Roblox Creator Hub app settings |
| `ROBLOX_SCOPES` | Space-separated read-only scopes (`openid profile universe:read universe.analytics:read universe.event:read ad.campaign:read developer-product:read game-pass:read thumbnail:read`) |
| `OPENAI_API_KEY` | Server-side key for chat and image generation |
| `OPENAI_CHAT_MODEL` | Chat model, e.g. `gpt-4o-mini` |
| `OPENAI_IMAGE_MODEL` | Image model, e.g. `gpt-image-1` |
| `SESSION_SECRET` | Secret used to sign the session and encrypt server-only Roblox OAuth cookies/tokens |
| `APP_URL` | Public application URL used for redirects |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for metadata |
| `TRACKING_CRON_SECRET` | Bearer secret required by `/api/tracking/tick`; required for offline check-ins |
| `CRON_SECRET` | Vercel Cron alternative to `TRACKING_CRON_SECRET` |
| `TRACKING_DROP_THRESHOLD_PCT` | Percent drop that turns a slot red (default `5`) |
| `TRACKING_SPIKE_THRESHOLD_PCT` | Percent spike that turns a slot green (default `5`) |

Environment files are loaded from the project root (not from `src/`). In production, add all values in Vercel.

## OAuth Redirect URLs

Paste the exact URL into your Roblox Creator Hub OAuth 2.0 App settings:

- Local: `http://localhost:3000/api/auth/roblox/callback`
- Live: `https://<your-vercel-domain>/api/auth/roblox/callback`

No trailing slash. Both URLs are shown with copy buttons on `/login`.

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in Vercel as a Next.js project.
3. Add every variable from `.env.example` in Vercel.
4. Set `APP_URL` and `NEXT_PUBLIC_SITE_URL` to your Vercel domain.
5. Set `CRON_SECRET` (or `TRACKING_CRON_SECRET`) to a long random value. The included `vercel.json` calls `/api/tracking/tick` every 10 minutes; you can disable or adjust it if you use another scheduler.
6. Register the live Redirect URL above in Roblox Creator Hub.

### Scheduling offline tracking

The app does **not** run a background timer inside the browser or server process. True 24/7 interval tracking requires an external scheduler/cron. After applying tracking setup in the workspace, call:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-vercel-domain/api/tracking/tick?all=1"
```

Use `?universeId=<id>` to tick one experience. The endpoint refreshes stored read-only Roblox tokens server-side, records only real returned values, classifies slot deltas, and streams updates to open dashboards. On serverless/ephemeral hosts the bundled JSON store is memory-only; attach a persistent store before relying on long histories in production.

`TRACKING_DROP_THRESHOLD_PCT` and `TRACKING_SPIKE_THRESHOLD_PCT` control when a slot is marked significant (default 5%). A drop slot exposes **Generate Fix Prompt**; the server builds it from the exact slot values plus the current read-only Roblox context.

## Before production

Replace every legal placeholder:

- `[COMPANY / ENTITY NAME]`
- `[BUSINESS ADDRESS]`
- `[SUPPORT EMAIL]`
- `[GOVERNING JURISDICTION]`
- `https://<your-vercel-domain>/api/auth/roblox/callback`

Have qualified counsel review the Privacy Policy and Terms of Service before launch.
