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
- Authenticated left-sidebar workspace with active navigation, collapse/desktop and mobile drawer, user context, authorized experience selector, `Refresh / Sync Games`, and Logout
- Real read-only game context fetched server-side from the universes granted during OAuth; no manual Universe ID entry, no placeholder games and no invented metrics
  - Every source returns structured diagnostics (status, HTTP status, Roblox code, reason and next step) so `403`, `404` and missing scopes are explained exactly instead of appearing as empty data
  - **Chat** — conversational layout with auto-scroll/jump-to-latest, selected-game starter prompts, compact working status, real markdown/structured SVG charts, and a one-click “Generate Fix Prompt for Claude / Ropilot”
  - **Analytics** — curated metric cards built only from normalized Roblox fields, with explicit unavailable/error reasons by source
  - **Tracking** — a real Day 1 baseline is recorded on game sync or first view, then daily read-only snapshots build a plan-gated Before / After series up to Day 30
  - **Thumbnail & Icon Generate (`BETA`)** — high-CTR concepts via OpenAI image generation, with the current Roblox image URL shown separately from impression metrics returned by Analytics
- Complete Privacy Policy and Terms of Service with legal placeholders

`BETA` appears only on Thumbnail & Icon Generate. There is no site-wide BETA badge.

## Routes

| Route | Description |
| --- | --- |
| `/` | Landing page |
| `/login` | Read-only permission summary, exact Redirect URLs and direct Roblox sign-in |
| `/dashboard` | Authenticated sidebar workspace (sections via `?tab=chat\|analytics\|tracking\|thumbnail`) |
| `/analytics`, `/tracking`, `/thumbnail` | Shortcuts into the matching dashboard section |
| `/api/auth/roblox/login` | Starts Roblox OAuth or the local demo flow |
| `/api/auth/roblox/callback` | Handles `code` / `state`, exchanges tokens when configured, sets session and encrypted OAuth cookies |
| `/api/auth/logout` | Clears session/OAuth cookies and returns to `/login` |
| `/api/roblox/universes` | Lists only the experiences granted in Roblox OAuth via `POST /oauth/v1/token/resources`; records the initial public-visit tracking baseline |
| `/api/roblox/context` | Loads normalized metadata, analytics, monetization, campaigns, thumbnail images, thumbnail impressions and daily tracking with per-source diagnostics |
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

Local daily snapshots are stored in `.data/tracking-snapshots.json` (gitignored). On ephemeral hosts where that file cannot be written, RoPulse AI keeps snapshots in memory and labels persistence as `memory only` in the Tracking diagnostics.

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
| `SESSION_SECRET` | Secret used to sign the session and encrypt the server-only Roblox OAuth cookie |
| `APP_URL` | Public application URL used for redirects |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for metadata |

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
5. Register the live Redirect URL above in Roblox Creator Hub.

## Before production

Replace every legal placeholder:

- `[COMPANY / ENTITY NAME]`
- `[BUSINESS ADDRESS]`
- `[SUPPORT EMAIL]`
- `[GOVERNING JURISDICTION]`
- `https://<your-vercel-domain>/api/auth/roblox/callback`

Have qualified counsel review the Privacy Policy and Terms of Service before launch.
