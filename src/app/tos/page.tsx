import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms governing use of RoPulse AI, including subscriptions, read-only Roblox access and AI outputs.",
};

const sections: LegalSection[] = [
  {
    id: "acceptance",
    title: "Acceptance of Terms & Independent Tool Disclaimer",
    body: (
      <>
        <p>
          By accessing or using RoPulse AI (the “Service”), you agree to these Terms of Service and our{" "}
          <Link href="/privacy">Privacy Policy</Link>. If you do not agree, do not use the Service.
        </p>
        <p>
          <strong>
            RoPulse AI is an independent third-party tool and is not affiliated with, endorsed, sponsored, or operated
            by Roblox Corporation.
          </strong>{" "}
          Roblox and related marks belong to their respective owners. References to Roblox are descriptive only and do
          not imply endorsement. You remain responsible for complying with the Roblox Terms of Use and all applicable
          laws when connecting an account or Group.
        </p>
        <p>
          We may update these Terms. Material changes will be posted on this page with a revised “Last updated” date.
          Continued use after changes take effect constitutes acceptance.
        </p>
      </>
    ),
  },
  {
    id: "eligibility",
    title: "Eligibility & Age Requirements",
    body: (
      <>
        <ul>
          <li>You must be at least 13 years old to use RoPulse AI.</li>
          <li>In regions with a higher digital-consent age, such as parts of the EU and UK, users below that age require parental or guardian consent.</li>
          <li>You must own, or be expressly authorized to manage, any Roblox account or Roblox Group you connect.</li>
          <li>You may not use the Service if applicable law prohibits you from doing so, or if Roblox has restricted your account.</li>
        </ul>
        <p>
          We may request proof of authorization or age and may suspend accounts where eligibility is unclear or consent
          has been withdrawn.
        </p>
      </>
    ),
  },
  {
    id: "scope",
    title: "Service Scope, Read-Only Access & Up to 30-Day Tracking",
    body: (
      <>
        <p>
          RoPulse AI provides read-only analytics and growth tooling. After you connect a Personal Account or Roblox
          Group, we can read analytics, monetization metrics, ad campaign data and thumbnail impression data through
          the permissions you approve.
        </p>
        <p>
          <strong>Connection is read-only:</strong> we do not modify your games, campaigns, thumbnails or account
          settings, and we never add artificial players. Any write action would require a separate, explicit feature
          and your permission; none is part of the current Service.
        </p>
        <p>
          Depending on your plan you can track daily from Day 1 up to Day 30 and compare Before vs. After results: Free
          includes a Day 1–7 snapshot, Starter includes Day 1–14 reports, and Pro and Studio include daily tracking up
          to Day 30. Fix prompts are formatted for tools such as Claude or Ropilot.
        </p>
        <p>
          Thumbnail &amp; Icon Generate <span className="inline-beta">BETA</span> is a higher-tier Beta feature on Pro
          and Studio only. It may change, be limited, or be discontinued, and usage is subject to plan quotas. Outputs
          are suggestions only; you are responsible for reviewing any artwork you publish.
        </p>
      </>
    ),
  },
  {
    id: "billing",
    title: "Subscriptions, Billing, Annual Plans, Taxes & Refunds",
    body: (
      <>
        <div className="table-wrap">
          <table className="legal-table">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Monthly</th>
                <th>Annual</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Free</td><td>$0/mo</td><td>$0/yr</td></tr>
              <tr><td>Starter</td><td>$19/mo</td><td>$156/yr ($13/mo, ~$3.00/wk, Save $72/yr)</td></tr>
              <tr><td>Pro</td><td>$49/mo</td><td>$396/yr ($33/mo, ~$7.62/wk, Save $192/yr)</td></tr>
              <tr><td>Studio</td><td>$99/mo</td><td>$792/yr ($66/mo, ~$15.23/wk, Save $396/yr)</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Prices are in USD unless stated otherwise. Monthly plans are billed monthly and renew automatically until
          cancelled. Annual plans are billed once per year, show a monthly equivalent and renew annually unless
          cancelled before the renewal date. You can cancel at any time; cancellation stops future renewals and access
          continues until the end of the current billing period.
        </p>
        <p>
          Taxes, VAT and similar charges may apply based on your location and are shown at checkout or invoiced where
          required. Full payment card numbers are handled by our payment processor, not stored by RoPulse AI.
        </p>
        <p>
          <strong>Refunds and credits:</strong> billing errors are always corrected. Monthly plans do not receive
          partial-period refunds except where required by law. Annual plans may be refunded in full within 14 days of
          purchase. After 14 days, cash refunds are generally unavailable, but we may issue a pro-rata credit for
          unused whole months at our discretion. Consumed Thumbnail &amp; Icon Generate (BETA) credits are not
          refundable. Nothing here limits non-waivable statutory consumer rights.
        </p>
      </>
    ),
  },
  {
    id: "content",
    title: "User Content, AI Prompts & Generated Outputs",
    body: (
      <>
        <p>
          You own the prompts, notes and other content you submit to the Service. You grant RoPulse AI a non-exclusive,
          worldwide, royalty-free license to host, transmit and process that content solely to provide, secure and
          support the Service.
        </p>
        <p>
          Generated fix prompts and other outputs are licensed to you on a non-exclusive basis for use with your games
          and workflows. We do not guarantee that outputs are unique, error-free, non-infringing or fit for a
          particular purpose. Another user may receive a similar output. You are responsible for reviewing outputs
          before using or publishing them.
        </p>
        <p>
          Do not submit sensitive personal data, credentials, API keys or confidential secrets in prompts. Prompt
          content may be processed by third-party AI inference providers as described in the{" "}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </>
    ),
  },
  {
    id: "conduct",
    title: "Acceptable Use, Warranties, Liability & Governing Law",
    body: (
      <>
        <p><strong>Acceptable use.</strong> You agree to:</p>
        <ul>
          <li>use the Service only for accounts and Groups you own or are authorized to manage;</li>
          <li>comply with Roblox rules, applicable law and these Terms;</li>
          <li>avoid scraping, overloading, reverse engineering or circumventing access controls;</li>
          <li>avoid automation or any attempt to inflate analytics;</li>
          <li>avoid submitting unlawful, abusive or infringing content.</li>
        </ul>
        <p>We may suspend or terminate access if you breach these Terms, create risk for others, or interfere with the Service.</p>
        <p>
          <strong>AS IS.</strong> The Service is provided “AS IS” and “AS AVAILABLE,” without warranties of any kind,
          express or implied, including merchantability, fitness for a particular purpose, accuracy and
          non-infringement. We do not guarantee uninterrupted or error-free operation.
        </p>
        <p>
          <strong>Limitation of liability.</strong> To the maximum extent permitted by law, RoPulse AI and its
          providers are not liable for indirect, incidental, special, consequential or punitive damages, or for lost
          profits, data or goodwill. Our aggregate liability is limited to the fees you paid for the Service in the 12
          months before the event giving rise to the claim. Nothing excludes liability that cannot lawfully be
          excluded.
        </p>
        <p>
          <strong>Governing law.</strong> These Terms are governed by the laws of{" "}
          <span className="placeholder">[GOVERNING JURISDICTION]</span>, without regard to conflict-of-law rules. The
          parties submit to the exclusive jurisdiction of its courts, except where consumer law provides otherwise.
        </p>
        <p className="legal-footer-note">
          This document is a template for RoPulse AI and should be reviewed by qualified legal counsel before
          production launch.
        </p>
      </>
    ),
  },
];

export default function TosPage() {
  return <LegalPage title="Terms of Service" sections={sections} />;
}
