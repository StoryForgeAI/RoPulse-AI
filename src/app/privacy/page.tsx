import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/LegalPage";
import {
  LEGAL_PLACEHOLDER_ADDRESS,
  LEGAL_PLACEHOLDER_EMAIL,
  LEGAL_PLACEHOLDER_ENTITY,
} from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How RoPulse AI collects, uses, retains and protects data for its read-only Roblox analytics service.",
};

const sections: LegalSection[] = [
  {
    id: "controller",
    title: "Data Controller & Contact",
    body: (
      <>
        <p>The controller of personal data collected through RoPulse AI is:</p>
        <p>
          <span className="placeholder">{LEGAL_PLACEHOLDER_ENTITY}</span>
          <br />
          <span className="placeholder">{LEGAL_PLACEHOLDER_ADDRESS}</span>
          <br />
          Support: <span className="placeholder">{LEGAL_PLACEHOLDER_EMAIL}</span>
        </p>
        <p>
          These bracketed placeholders must be replaced with real entity details before production use. For privacy
          requests, exports or deletions, email <span className="placeholder">{LEGAL_PLACEHOLDER_EMAIL}</span> with the
          subject “Privacy Request.” We respond to verified requests within the timeframes below.
        </p>
      </>
    ),
  },
  {
    id: "collect",
    title: "Data We Collect",
    body: (
      <>
        <p>We collect only what is needed to provide read-only analytics and growth tooling:</p>
        <ul>
          <li>
            <strong>Account and auth session data:</strong> Roblox user ID and username where available, selected
            context (Personal Account or Roblox Group), group ID, OAuth session and state identifiers, sign-in
            timestamps, and subscription status.
          </li>
          <li>
            <strong>Read-only Roblox metrics:</strong> experience analytics, player retention and drop-off events, ad
            campaign data (impressions, clicks, spend), thumbnail impressions and click-through rates, and
            monetization metrics. We request read-only access and do not modify games, campaigns, thumbnails or
            account settings.
          </li>
          <li>
            <strong>Tracking snapshots:</strong> daily records from Day 1 up to Day 30, depending on plan, including
            Before vs. After comparisons and sample reports you view or export.
          </li>
          <li>
            <strong>Prompts and outputs:</strong> fix prompts you generate or copy for Claude or Ropilot, generated
            text, and inputs/outputs from Thumbnail &amp; Icon Generate (BETA) where your plan includes it.
          </li>
          <li>
            <strong>Technical and IP logs:</strong> IP address, browser and device type, referring page, timestamps,
            error logs, and essential session identifiers used for security and debugging.
          </li>
          <li>
            <strong>Billing metadata:</strong> plan, transaction IDs, billing dates, invoice totals and limited card
            metadata such as the last four digits if provided by our payment processor. Full payment card numbers
            are collected by the payment processor; RoPulse AI does not store raw card numbers.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "purposes",
    title: "Purposes & Legal Bases",
    body: (
      <>
        <p>Under the GDPR we rely on the following legal bases (Article 6):</p>
        <div className="table-wrap">
          <table className="legal-table">
            <thead>
              <tr>
                <th>Purpose</th>
                <th>Data used</th>
                <th>Legal basis</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Provide the service and authenticate with Roblox</td>
                <td>Account / session data</td>
                <td>Performance of a contract</td>
              </tr>
              <tr>
                <td>Up to 30-day tracking and Before vs. After comparisons</td>
                <td>Read-only metrics, snapshots</td>
                <td>Contract; legitimate interests in accurate reporting</td>
              </tr>
              <tr>
                <td>AI prompt generation for Claude / Ropilot</td>
                <td>Prompts, diagnosis data</td>
                <td>Performance of a contract</td>
              </tr>
              <tr>
                <td>Thumbnail &amp; Icon Generate (BETA)</td>
                <td>Inputs, generated outputs</td>
                <td>Performance of a contract</td>
              </tr>
              <tr>
                <td>Fraud prevention, security and abuse detection</td>
                <td>Session data, IP logs</td>
                <td>Legitimate interests; legal obligation where applicable</td>
              </tr>
              <tr>
                <td>Billing, invoicing and tax compliance</td>
                <td>Billing metadata</td>
                <td>Contract; legal obligation</td>
              </tr>
              <tr>
                <td>Support and service communications</td>
                <td>Contact and account data</td>
                <td>Legitimate interests; contract</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Where we rely on consent (for example, optional analytics cookies), you may withdraw it at any time without
          affecting earlier lawful processing.
        </p>
      </>
    ),
  },
  {
    id: "processors",
    title: "Third-Party Processors & AI Inference",
    body: (
      <>
        <p>We use vetted processors to operate the service. These may include:</p>
        <ul>
          <li><strong>Hosting and infrastructure providers</strong> for storage, databases and delivery.</li>
          <li><strong>Analytics providers</strong> for aggregated product usage measurement.</li>
          <li><strong>Payment processors</strong> for subscriptions, invoicing and tax handling. They handle full card numbers directly.</li>
          <li><strong>AI inference providers</strong> that process prompts and generated text to produce fix suggestions.</li>
          <li><strong>Email and support tools</strong> for service messages and help requests.</li>
        </ul>
        <p>Processors act under contract and may only use data to provide services to us. We do not sell personal data.</p>
        <p>
          <strong>Important:</strong> prompts and generated outputs may be transmitted to third-party AI inference
          providers. Do not paste sensitive personal data, credentials, API keys, unpublished secrets or confidential
          business information into prompts. RoPulse AI cannot retrieve or undo information you submit to third-party
          tools.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "Data Retention & Deletion",
    body: (
      <>
        <ul>
          <li>
            <strong>Active accounts:</strong> account data and tracking snapshots are retained while the subscription
            is active and for 30 days after termination, allowing export and dispute resolution.
          </li>
          <li><strong>Backups:</strong> residual copies are removed from backups within 90 days.</li>
          <li><strong>Security logs:</strong> technical and IP logs are generally retained for up to 12 months, or longer for an active investigation.</li>
          <li><strong>Billing and tax records:</strong> invoices and transaction records may be retained for up to 7 years as required by law.</li>
        </ul>
        <p>
          To request deletion, email <span className="placeholder">{LEGAL_PLACEHOLDER_EMAIL}</span>. We verify requests
          and complete deletion within 30 days except where retention is legally required. Data may be retained in
          de-identified or aggregated form that no longer identifies you.
        </p>
      </>
    ),
  },
  {
    id: "rights",
    title: "User Rights & Age Requirement",
    body: (
      <>
        <p>Depending on your location, you may have the following rights under the GDPR and similar laws:</p>
        <ul>
          <li><strong>Access:</strong> obtain confirmation of processing and a copy of your data.</li>
          <li><strong>Rectification:</strong> correct inaccurate or incomplete data.</li>
          <li><strong>Erasure:</strong> request deletion where no overriding legal basis applies.</li>
          <li><strong>Restriction:</strong> ask us to limit processing in certain circumstances.</li>
          <li><strong>Portability:</strong> receive data you provided in a structured, machine-readable format.</li>
          <li><strong>Objection:</strong> object to processing based on legitimate interests.</li>
          <li><strong>Withdraw consent:</strong> withdraw consent at any time where processing relies on consent.</li>
        </ul>
        <p>
          Send requests to <span className="placeholder">{LEGAL_PLACEHOLDER_EMAIL}</span>. You may also complain to your
          local data protection authority.
        </p>
        <p>
          RoPulse AI is intended for users aged 13 or older. You must own or be authorized to manage any Roblox account
          or Group you connect. In regions with a higher digital-consent age (for example, parts of the EU and UK),
          parental or guardian consent may be required for users below that age. If we learn that we collected data
          from a child without required consent, we will delete it promptly.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Security, Cookies & Policy Updates",
    body: (
      <>
        <p>
          We use encryption in transit, access controls, least-privilege permissions, read-only OAuth scopes,
          monitoring and regular review of processors to protect data. No system is perfectly secure, and we cannot
          guarantee absolute security.
        </p>
        <p>
          We use an essential session cookie to keep you signed in and may use optional analytics cookies where
          permitted. Where consent is required we ask before setting optional cookies. Blocking essential cookies may
          prevent sign-in.
        </p>
        <p>
          We may update this policy. The “Last updated” date above will change, and we will provide notice by email or
          in-app for material changes. Continued use after changes take effect means you accept the revised policy.
          Questions about this policy can be sent to <span className="placeholder">{LEGAL_PLACEHOLDER_EMAIL}</span> or
          reviewed alongside our <Link href="/tos">Terms of Service</Link>.
        </p>
        <p className="legal-footer-note">
          This document is a template for RoPulse AI and should be reviewed by qualified legal counsel before
          production launch.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy Policy" sections={sections} />;
}
