"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CopyButton } from "@/components/CopyButton";
import { InlineChart, type ChartSpec } from "@/components/InlineChart";

function parseChart(value: string): ChartSpec | null {
  try {
    const parsed = JSON.parse(value) as ChartSpec;
    if (!parsed || !["retention", "ctr", "comparison"].includes(parsed.type)) return null;
    return parsed;
  } catch {
    return null;
  }
}

const components: Components = {
  pre({ children }) {
    return <>{children}</>;
  },
  code({ className, children }) {
    const text = String(children).replace(/\n$/, "");
    const language = /language-([\w-]+)/.exec(className || "")?.[1];
    const isBlock = Boolean(language) || text.includes("\n");

    if (language === "chart") {
      const spec = parseChart(text);
      return spec ? <InlineChart spec={spec} /> : <div className="md-chart-unavailable">Chart unavailable — invalid chart data.</div>;
    }

    if (isBlock) {
      return (
        <div className="md-code-wrap">
          <div className="md-code-head">
            <span>{language || "text"}</span>
            <CopyButton
              text={text}
              label="Copy"
              copiedLabel="Copied"
              message="Code copied to clipboard."
              className="copy-btn md-code-copy"
            />
          </div>
          <pre><code>{text}</code></pre>
        </div>
      );
    }

    return <code className="md-inline-code">{children}</code>;
  },
  a({ href, children }) {
    return <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>;
  },
};

/** Renders assistant markdown with no visible raw ** markers. */
export function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className="md-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{content}</ReactMarkdown>
    </div>
  );
}
