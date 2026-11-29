# RoPulse AI

RoPulse AI is a read-only Roblox analytics and growth app. It spots player drop-offs, tracks Before vs. After results daily for up to 30 days (depending on plan), and generates ready-to-copy fix prompts for Claude, Ropilot and similar tools.

Built with **Next.js App Router**, **TypeScript**, and **plain CSS** (design tokens + component styles). No PHP, no build step beyond `next build`, and no external UI framework.

> RoPulse AI is an independent third-party tool and is not affiliated with, endorsed, sponsored, or operated by Roblox Corporation. Connections are read-only and never modify games, campaigns, thumbnails, or account settings.

## Features

- Interactive sample leak diagnosis with Before / After preview and copyable fix prompt
- Simple three-step “From leak to fix, every single day.” section
- Bento feature grid, including **Thumbnail & Icon Generate (`BETA`)** on higher tiers
- 3-step How It Works
- Monthly / Annual pricing toggle — Free $0, Starter $19, Pro $49, Studio $99
- Dedicated Roblox login page with Personal Account / Roblox Group selection and exact OAuth Redirect URLs
- Placeholder OAuth callback route for local and Vercel testing
- Complete Privacy Policy and Terms of Service with legal placeholders

## Routes

| Route | Description |
| --- | --- |
| `/` | Landing page |
| `/login` | Roblox login / account context + Redirect URL setup |
| `/api/auth/roblox/callback` | OAuth callback scaffold (supports `?code=mock_code&state=demo&mock=1`) |
| `/privacy` | Privacy Policy |
| `/tos` | Terms of Service |

## Local development

Requirements: Node.js 20+ (tested on Node 24) and npm.

```bash
npm install
cp .env.example .env.local   # optional; no secrets needed for the mock flow
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Test the mock OAuth flow:

1. Go to `http://localhost:3000/login`
2. Choose Personal Account or Roblox Group
3. Click **Continue with Roblox**
4. The callback scaffold renders a mock success page

## Environment variables

See `.env.example`. Never commit real secrets.

| Variable | Purpose |
| --- | --- |
| `ROBLOX_CLIENT_ID` | Roblox OAuth app client ID (future) |
| `ROBLOX_CLIENT_SECRET` | Roblox OAuth app client secret (future) |
| `ROBLOX_REDIRECT_URI` | Must exactly match the Redirect URL in Roblox app settings |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL for metadata |

The callback route is intentionally a scaffold. It validates the shape of `code` and `state` and accepts the local mock state (`state=demo&mock=1`). Token exchange and Roblox API calls are not implemented.

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in Vercel as a Next.js project.
3. Add environment variables from `.env.example` when you are ready to wire real OAuth.
4. Set `NEXT_PUBLIC_SITE_URL` to your Vercel domain.
5. In your Roblox OAuth 2.0 App settings, paste the exact Redirect URL, for example:
   `https://your-vercel-domain.vercel.app/api/auth/roblox/callback`

## Before production

Replace every legal placeholder:

- `[COMPANY / ENTITY NAME]`
- `[BUSINESS ADDRESS]`
- `[SUPPORT EMAIL]`
- `[GOVERNING JURISDICTION]`
- `https://<your-vercel-domain>/api/auth/roblox/callback`

Have qualified counsel review the Privacy Policy and Terms of Service before launch.
