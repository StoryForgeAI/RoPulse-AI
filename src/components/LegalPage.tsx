import type { ReactNode } from "react";
import { NoticeBox } from "@/components/NoticeBox";
import { APP_DESCRIPTION, LAST_UPDATED } from "@/lib/site";

export type LegalSection = {
  id: string;
  title: string;
  body: ReactNode;
};

type LegalPageProps = {
  title: string;
  sections: LegalSection[];
  lastUpdated?: string;
  description?: string;
};

/** Shared layout for Privacy Policy and Terms of Service. */
export function LegalPage({
  title,
  sections,
  lastUpdated = LAST_UPDATED,
  description = APP_DESCRIPTION,
}: LegalPageProps) {
  return (
    <main>
      <section className="container legal-hero reveal">
        <span className="section-kicker">Legal hub</span>
        <h1>{title}</h1>
        <p className="legal-desc">{description}</p>
        <p className="legal-meta">
          <span>Last updated: {lastUpdated}</span>
          <span>Effective: {lastUpdated}</span>
        </p>
        <NoticeBox />
      </section>

      <div className="container legal-layout">
        <aside className="legal-toc" aria-label="Table of contents">
          <h2>On this page</h2>
          <nav>
            {sections.map((section, index) => (
              <a key={section.id} href={`#${section.id}`}>
                {index + 1}. {section.title}
              </a>
            ))}
          </nav>
        </aside>

        <article className="legal-doc">
          {sections.map((section, index) => (
            <section className="legal-card reveal" id={section.id} key={section.id}>
              <h2>
                {index + 1}. {section.title}
              </h2>
              {section.body}
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
