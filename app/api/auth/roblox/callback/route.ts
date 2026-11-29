/**
 * RoPulse AI — Roblox OAuth callback scaffold.
 *
 * Local dev:  http://localhost:3000/api/auth/roblox/callback
 * Production: https://<your-vercel-domain>/api/auth/roblox/callback
 *
 * This is intentionally a placeholder. It reads `code` and `state`, performs a
 * basic shape check, and renders a self-contained status page. No token exchange
 * or Roblox API call happens until real OAuth secrets are wired in Vercel.
 */

export const dynamic = "force-dynamic";

type Status = "idle" | "success" | "error" | "pending";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char] ?? char;
  });
}

function page(plainTitle: string, headlineHtml: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#090A0F">
<title>${escapeHtml(plainTitle)} | RoPulse AI</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;background:#090A0F;color:#F5F7FF;font-family:"Plus Jakarta Sans",system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:32px 20px}
  main{width:min(680px,100%)}
  .card{padding:36px;border:1px solid #232736;border-radius:22px;background:#11131C;box-shadow:0 18px 50px rgba(0,0,0,.32)}
  h1{font-size:clamp(30px,5vw,42px);line-height:1.15;letter-spacing:-.045em;margin:12px 0}
  .grad{background:linear-gradient(100deg,#5B8CFF,#3FD8E8,#34D399);-webkit-background-clip:text;background-clip:text;color:transparent}
  p{color:#9AA3B8;font-size:14px;line-height:1.75;margin:10px 0 0}
  .kicker{font:600 11px/1 "JetBrains Mono",monospace;letter-spacing:.11em;text-transform:uppercase;color:#3FD8E8}
  .data{margin:24px 0;padding:16px;border:1px solid #232736;border-radius:12px;background:#0D0F17}
  .data div{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid #232736;flex-wrap:wrap}
  .data div:last-child{border-bottom:0}
  .data span{color:#6B7488;font:11px/1.6 "JetBrains Mono",monospace}
  .data strong,.data code{color:#DDE5F5;font:12px/1.6 "JetBrains Mono",monospace;word-break:break-all}
  .ok{color:#34D399}.bad{color:#FBBF24}
  .actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:24px}
  a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border-radius:11px;font-size:14px;font-weight:700;text-decoration:none;border:1px solid #232736;color:#F5F7FF;background:#151824}
  a.btn.primary{background:linear-gradient(100deg,#5B8CFF,#3FD8E8);color:#08111A;border-color:transparent}
  .note{margin-top:22px;padding-top:18px;border-top:1px solid #232736;color:#6B7488;font-size:11px;line-height:1.7}
  @media(max-width:640px){.card{padding:24px}}
</style>
</head>
<body>
<main><div class="card">
  <span class="kicker">OAuth redirect endpoint</span>
  <h1>${headlineHtml}</h1>
  ${body}
  <div class="actions">
    <a class="btn primary" href="/">Open RoPulse AI</a>
    <a class="btn" href="/login">Back to Roblox login</a>
  </div>
  <p class="note">RoPulse AI is an independent third-party tool and is not affiliated with, endorsed, sponsored, or operated by Roblox Corporation. Connections are read-only and never modify games, campaigns, thumbnails, or account settings.</p>
</div></main>
</body>
</html>`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const error = url.searchParams.get("error") ?? "";
  const mock = url.searchParams.get("mock") === "1";
  const rawAccount = url.searchParams.get("account") ?? "personal";
  const account = rawAccount === "group" ? "Roblox Group" : "Personal Account";

  let status: Status = "idle";
  let plain = "Roblox callback";
  let headline = 'Roblox <span class="grad">callback</span>';
  let message = "This endpoint is ready to receive the Roblox OAuth redirect. No connection has been made yet.";

  if (error) {
    status = "error";
    plain = "Connection not completed";
    headline = 'Connection <span class="grad">not completed</span>';
    message = `Roblox returned an error: ${escapeHtml(error)}. No connection was created.`;
  } else if (!code || !state) {
    status = "error";
    plain = "Connection not completed";
    headline = 'Connection <span class="grad">not completed</span>';
    message = "The callback is missing a code or state value. Start again from the Roblox login page.";
  } else if (mock && state === "demo") {
    status = "success";
    plain = "Connection complete";
    headline = 'Connection <span class="grad">complete</span>';
    message = "Local mock connection complete. No token exchange or Roblox API call was performed.";
  } else {
    status = "pending";
    plain = "Callback received";
    headline = 'Callback <span class="grad">received</span>';
    message =
      "Code and state were received. Live verification is not wired yet — add ROBLOX_CLIENT_ID, ROBLOX_CLIENT_SECRET and ROBLOX_REDIRECT_URI in Vercel to enable token exchange.";
  }

  const statusLabel =
    status === "success" ? "Local mock success" : status === "error" ? "Not connected" : status === "pending" ? "Awaiting OAuth wiring" : "Ready";
  const statusClass = status === "error" ? "bad" : status === "success" ? "ok" : "";

  const body = `
  <p>${message}</p>
  <div class="data">
    <div><span>Status</span><strong class="${statusClass}">${statusLabel}</strong></div>
    <div><span>Account context</span><strong>${escapeHtml(account)}</strong></div>
    <div><span>state</span><code>${escapeHtml(state) || "—"}</code></div>
    <div><span>code</span><code>${escapeHtml(code) || "—"}</code></div>
    <div><span>Access mode</span><strong>Read-only</strong></div>
  </div>
  <p>Local test: <a href="/api/auth/roblox/callback?code=mock_code&amp;state=demo&amp;mock=1&amp;account=personal" style="color:#3FD8E8;text-decoration:underline">simulate a callback</a> with mock values.</p>`;

  return new Response(page(plain, headline, body), {
    status: status === "error" ? 400 : 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
