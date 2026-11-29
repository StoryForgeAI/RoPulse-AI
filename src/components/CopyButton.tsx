"use client";

import { useState } from "react";
import { showToast } from "@/components/ToastHost";

type CopyButtonProps = {
  text: string;
  targetId?: string;
  label?: string;
  copiedLabel?: string;
  message?: string;
  className?: string;
  showIcon?: boolean;
};

/** Clipboard button with graceful fallback for non-secure local contexts. */
export function CopyButton({
  text,
  targetId,
  label = "Copy",
  copiedLabel = "Copied",
  message = "Copied to clipboard.",
  className = "copy-btn",
  showIcon = true,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const value = targetId ? document.getElementById(targetId)?.textContent ?? text : text;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    showToast(message);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button className={className} type="button" onClick={handleCopy} aria-label={label}>
      {showIcon && (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="7" y="7" width="9" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      )}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
