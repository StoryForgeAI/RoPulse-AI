"use client";

import { CopyButton } from "@/components/CopyButton";
import { LOCAL_CALLBACK_URL, NON_AFFILIATION, PROD_CALLBACK_URL } from "@/lib/site";

const permissions = [
  {
    title: "Ad campaigns — read-only",
    text: "Impressions, clicks and spend across your experiences. We never change a campaign.",
    icon: (
      <path d="M12 5c-4.5 0-8 4-8 7s3.5 7 8 7 8-4 8-7-3.5-7-8-7Zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
    ),
  },
  {
    title: "Full experience analytics — read-only",
    text: "Player behavior, retention and drop-off for every experience you approve.",
    icon: <path d="M4 18V6m0 12h16M8 15v-4m4 4V8m4 7v-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
  {
    title: "Thumbnails with impressions",
    text: "See which artwork gets seen and clicked. We never replace your thumbnails.",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="8.5" cy="10" r="1.5" fill="currentColor" />
        <path d="m4 17 5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      </>
    ),
  },
  {
    title: "Monetization metrics — read-only",
    text: "Revenue and pass analytics. No purchases, payouts or settings are touched.",
    icon: (
      <>
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M15 9.2c-.8-1-2-1.5-3.4-1.5-2 0-3.2.9-3.2 2.3 0 3.1 6.4 1.3 6.4 4.4 0 1.5-1.5 2.5-3.5 2.5-1.6 0-3-.6-3.8-1.7M12 5.8v12.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </>
    ),
  },
];

export default function LoginPage() {
  return (
    <main className="login-main">
      <section className="container" aria-labelledby="login-title">
        <div className="login-head reveal">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            Secure, read-only connection
          </span>
          <h1 id="login-title">
            Connect your <span className="text-gradient wave">experiences</span>.
          </h1>
          <p>
            Sign in once with Roblox OAuth 2.0 and choose which personal or group experiences RoPulse AI may read.
            There is no account-type setup here and no write access — Roblox handles the permission screen.
          </p>
        </div>

        <div className="login-grid">
          <aside className="login-panel reveal" aria-labelledby="permissions-title">
            <div className="panel-heading">
              <h2 id="permissions-title">1. Read-only access</h2>
              <span className="panel-hint">No write scopes</span>
            </div>
            <ul className="permission-list">
              {permissions.map((permission) => (
                <li key={permission.title}>
                  <span className="permission-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24">{permission.icon}</svg>
                  </span>
                  <div>
                    <strong>{permission.title}</strong>
                    <small>{permission.text}</small>
                  </div>
                </li>
              ))}
            </ul>
            <div className="cannot-box">
              <strong>We cannot:</strong> post, publish, or edit experiences; change ads or thumbnails; modify your
              account; or add artificial players. Every action is read-only and ToS-safe.
            </div>
          </aside>

          <div className="login-panel reveal" aria-labelledby="connect-title">
            <div className="panel-heading">
              <h2 id="connect-title">2. Sign in with Roblox</h2>
              <span className="panel-hint">OAuth v2.0</span>
            </div>
            <ol className="connect-steps">
              <li><b>1</b><span>Add the exact Redirect URL below to your Roblox OAuth 2.0 app settings.</span></li>
              <li><b>2</b><span>Click the button. Roblox will show your eligible personal and group experiences.</span></li>
              <li><b>3</b><span>Approve the experiences you want RoPulse AI to read. Only those games appear in the workspace.</span></li>
            </ol>
            <a className="btn btn-primary btn-lg signin-btn" href="/api/auth/roblox/login">
              <svg className="btn-icon" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 2.4 17.3 6.6v6.8L10 17.6 2.7 13.4V6.6L10 2.4Zm0 2.9L5.1 8.1v3.8L10 14.7l4.9-2.8V8.1L10 5.3Z" />
              </svg>
              Sign in with Roblox
            </a>
            <p className="login-fineprint">
              Without OAuth credentials configured, this starts a local read-only demo session with no Roblox data.
            </p>
          </div>
        </div>

        <section className="setup-panel reveal" aria-labelledby="redirect-title">
          <div className="panel-heading">
            <h2 id="redirect-title">3. Exact Redirect URL</h2>
            <span className="panel-hint">Copy into Roblox settings</span>
          </div>
          <p className="setup-intro">
            Paste the URL for your environment into your Roblox OAuth 2.0 App settings. Roblox requires an exact
            match, including protocol, host and path.
          </p>
          <div className="redirect-list">
            <div className="redirect-row">
              <div>
                <span className="redirect-label">Local development</span>
                <code id="redirect-local">{LOCAL_CALLBACK_URL}</code>
              </div>
              <CopyButton
                text={LOCAL_CALLBACK_URL}
                targetId="redirect-local"
                message="Local Redirect URL copied."
                className="copy-btn"
              />
            </div>
            <div className="redirect-row">
              <div>
                <span className="redirect-label">Production (Vercel)</span>
                <code id="redirect-prod">{PROD_CALLBACK_URL}</code>
              </div>
              <CopyButton
                text={PROD_CALLBACK_URL}
                targetId="redirect-prod"
                message="Production Redirect URL copied."
                className="copy-btn"
              />
            </div>
          </div>
          <p className="setup-note">
            Replace <code>&lt;your-vercel-domain&gt;</code> with your real deployment host. No OAuth secrets belong in the
            browser — add them in Vercel using <code>.env.example</code> as a guide.
          </p>
        </section>

        <p className="login-bottom-note reveal">100% ToS-safe analytics &amp; daily tracking. {NON_AFFILIATION}</p>
      </section>
    </main>
  );
}
