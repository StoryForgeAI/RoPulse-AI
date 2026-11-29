"use client";

import { useEffect, useState } from "react";

export function showToast(message: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<string>("ropulse:toast", { detail: message }));
}

/** Global toast host. Copy buttons and demo actions emit `ropulse:toast`. */
export function ToastHost() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      setMessage(detail);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 2600);
    };

    window.addEventListener("ropulse:toast", onToast);
    return () => {
      window.removeEventListener("ropulse:toast", onToast);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <div className={`toast${message ? " is-visible" : ""}`} role="status" aria-live="polite">
      {message}
    </div>
  );
}
