"use client";

import Link from "next/link";
import { useState } from "react";

type Plan = {
  name: string;
  monthly: number;
  annualMonthly: number;
  annualTotal: number;
  weekly: string;
  weeklyAnnual: string;
  savings: string;
  window: string;
  description: string;
  features: string[];
  featured?: boolean;
};

const plans: Plan[] = [
  {
    name: "Free",
    monthly: 0,
    annualMonthly: 0,
    annualTotal: 0,
    weekly: "$0.00/wk",
    weeklyAnnual: "$0.00/wk",
    savings: "",
    window: "Day 1–7 tracking",
    description: "See your first leak, free forever.",
    features: ["1 connected experience", "Day 1–7 tracking", "1 copyable fix prompt / week", "Read-only analytics"],
  },
  {
    name: "Starter",
    monthly: 19,
    annualMonthly: 13,
    annualTotal: 156,
    weekly: "~$4.38/wk",
    weeklyAnnual: "~$3.00/wk",
    savings: "Save $72/yr",
    window: "Day 1–14 tracking",
    description: "For devs shipping every week.",
    features: ["3 connected experiences", "Day 1–14 tracking", "Unlimited fix prompts", "Before vs. After previews"],
  },
  {
    name: "Pro",
    monthly: 49,
    annualMonthly: 33,
    annualTotal: 396,
    weekly: "~$11.31/wk",
    weeklyAnnual: "~$7.62/wk",
    savings: "Save $192/yr",
    window: "Up to 30-day tracking",
    description: "Full picture, full 30 days.",
    features: [
      "10 connected experiences",
      "Up to Day 30 tracking",
      "Ad + monetization insights",
      "Thumbnail impression reports",
      "Thumbnail & Icon Generate (BETA)",
    ],
    featured: true,
  },
  {
    name: "Studio",
    monthly: 99,
    annualMonthly: 66,
    annualTotal: 792,
    weekly: "~$22.85/wk",
    weeklyAnnual: "~$15.23/wk",
    savings: "Save $396/yr",
    window: "Up to 30-day tracking",
    description: "For teams and multiple titles.",
    features: [
      "Unlimited experiences",
      "Up to Day 30 tracking",
      "Group + personal accounts",
      "Priority support",
      "Thumbnail & Icon Generate (BETA)",
    ],
  },
];

/** Monthly / annual pricing toggle. Annual figures match the published rates. */
export function Pricing() {
  const [annual, setAnnual] = useState(false);

  return (
    <section className="section pricing-section" id="pricing">
      <div className="container">
        <div className="section-head reveal">
          <span className="section-kicker">Simple pricing</span>
          <h2>Start free. Track up to 30 days when you need to.</h2>
          <p>No bots, no gimmicks. Read-only analytics on every plan.</p>
        </div>

        <div className="billing-toggle reveal" role="group" aria-label="Billing period">
          <button type="button" className={!annual ? "is-active" : ""} aria-pressed={!annual} onClick={() => setAnnual(false)}>
            Monthly
          </button>
          <button type="button" className={annual ? "is-active" : ""} aria-pressed={annual} onClick={() => setAnnual(true)}>
            Annual <span className="toggle-save">Save up to $396/yr</span>
          </button>
        </div>

        <div className="pricing-grid">
          {plans.map((plan) => {
            const price = annual ? plan.annualMonthly : plan.monthly;
            const weekly = annual ? plan.weeklyAnnual : plan.weekly;
            return (
              <article className={`price-card${plan.featured ? " is-featured" : ""}`} key={plan.name}>
                {plan.featured && <span className="price-popular">Most popular</span>}
                <h3>{plan.name}</h3>
                <p className="price-desc">{plan.description}</p>
                <div className="price-value">
                  <span className="price-currency">$</span>
                  <strong data-price>{price}</strong>
                  <span className="price-period">/mo</span>
                </div>
                <p className="price-sub">
                  {annual && plan.annualTotal > 0
                    ? `$${plan.annualTotal} billed yearly · ${plan.savings}`
                    : annual
                      ? "$0 billed yearly"
                      : weekly}
                </p>
                <Link className={`btn ${plan.featured ? "btn-primary" : "btn-secondary"}`} href="/login">
                  {plan.monthly === 0 ? "Start free" : `Get ${plan.name}`}
                </Link>
                <p className="price-window">{plan.window}</p>
                <ul className="price-features">
                  {plan.features.map((feature) => (
                    <li key={feature}>
                      <span className="check-dot" aria-hidden="true">
                        ✓
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
        <p className="pricing-foot reveal">
          Thumbnail &amp; Icon Generate is a higher-tier <span className="inline-beta">BETA</span> feature with usage limits.
          Annual plans renew yearly; cancel anytime. Full billing terms are in the <Link href="/tos">Terms of Service</Link>.
        </p>
      </div>
    </section>
  );
}
