"use client";

import { useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { showToast } from "@/components/ToastHost";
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
    text: "Player behavior, retention and drop-off for every connected experience.",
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
  const [account, setAccount] = useState<"personal" | "group">("personal");
  const [groupId, setGroupId] = useState("");
  const label = account === "group" ? "Roblox Group" : "Personal Roblox Account";
  const cleanGroupId = groupId.replace(/\D/g, "").slice(0, 20);
  const canContinue = account === "personal" || Boolean(cleanGroupId);
  const mockHref = `/api/auth/roblox/login?account=${account}${account === "group" && cleanGroupId ? `&groupId=${cleanGroupId}` : ""}`;

  return (
    <main className="login-main">
      <section className="container" aria-labelledby="login-title">
        <div className="login-head reveal">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            Secure, read-only connection
          </span>
          <h1 id="login-title">
            Choose what to <span className="text-gradient wave">connect</span>.
          </h1>
          <p>
            Pick your personal Roblox account or a Roblox Group. RoPulse AI only reads analytics and campaign
            data — it never changes anything in your Roblox account.
          </p>
        </div>

        <div className="login-grid">
          <div className="login-panel reveal">
            <div className="panel-heading">
              <h2>1. Select an account type</h2>
              <span className="panel-hint">Preview</span>
            </div>

            <div className="account-options" role="group" aria-label="Account type">
              <button
                className={`account-option${account === "personal" ? " is-selected" : ""}`}
                type="button"
                data-account="personal"
                aria-pressed={account === "personal"}
                onClick={() => setAccount("personal")}
              >
                <span className="account-avatar account-avatar--personal" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="account-copy">
                  <strong>Personal Account</strong>
                  <small>Your own games and analytics</small>
                </span>
                <span className="account-check" aria-hidden="true">
                  ✓
                </span>
              </button>

              <button
                className={`account-option${account === "group" ? " is-selected" : ""}`}
                type="button"
                data-account="group"
                aria-pressed={account === "group"}
                onClick={() => setAccount("group")}
              >
                <span className="account-avatar account-avatar--group" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <circle cx="9" cy="9" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <circle cx="16.5" cy="10" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M3.5 19a5.5 5.5 0 0 1 11 0m1.5-6.2a4.8 4.8 0 0 1 5.5 4.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="account-copy">
                  <strong>Roblox Group</strong>
                  <small>Group-owned experiences and studio data</small>
                </span>
                <span className="account-check" aria-hidden="true">
                  ✓
                </span>
              </button>
            </div>

            <div className="selection-summary">
              <span className="summary-dot" aria-hidden="true" />
              <span>
                Selected: <strong>{label}</strong>
              </span>
              <span className="summary-tag">Read-only</span>
            </div>

            {account === "group" && (
              <label className="group-id-field">
                <span>Roblox Group ID</span>
                <input
                  inputMode="numeric"
                  value={groupId}
                  onChange={(event) => setGroupId(event.target.value)}
                  placeholder="Numeric Roblox Group ID"
                  aria-label="Roblox Group ID"
                />
                <small>Required to load experiences owned by this group. We only read data.</small>
              </label>
            )}

            <a
              className={`btn btn-primary btn-lg login-continue${canContinue ? "" : " is-disabled"}`}
              href={mockHref}
              aria-disabled={!canContinue}
              onClick={(event) => {
                if (!canContinue) {
                  event.preventDefault();
                  showToast("Enter a numeric Roblox Group ID first.");
                  return;
                }
                showToast("Local OAuth simulation starting. No data leaves your browser.");
              }}
            >
              <svg className="btn-icon" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 2.4 17.3 6.6v6.8L10 17.6 2.7 13.4V6.6L10 2.4Zm0 2.9L5.1 8.1v3.8L10 14.7l4.9-2.8V8.1L10 5.3Z" />
              </svg>
              Continue with Roblox
            </a>
            <p className="login-fineprint">Without OAuth credentials configured, this starts a local read-only demo session. No data leaves your machine.</p>
          </div>

          <aside className="login-panel reveal" aria-labelledby="permissions-title">
            <div className="panel-heading">
              <h2 id="permissions-title">2. What we can read</h2>
              <span className="panel-hint">No write access</span>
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
              account; or add artificial players. Every action is read-only.
            </div>
          </aside>
        </div>

        <section className="setup-panel reveal" aria-labelledby="redirect-title">
          <div className="panel-heading">
            <h2 id="redirect-title">Roblox OAuth setup</h2>
            <span className="panel-hint">Copy into app settings</span>
          </div>
          <p className="setup-intro">
            Paste the exact Redirect URL below into your Roblox OAuth 2.0 App settings. Roblox requires an exact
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
