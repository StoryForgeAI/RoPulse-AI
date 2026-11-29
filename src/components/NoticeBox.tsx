import { NON_AFFILIATION, READ_ONLY_NOTICE } from "@/lib/site";

/** Prominent, reusable non-affiliation + read-only notice. */
export function NoticeBox() {
  return (
    <div className="notice-box">
      <span className="notice-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path
            d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6l-8-3Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path d="M12 8v5m0 3h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
      <div>
        <p>
          <strong>{NON_AFFILIATION}</strong>
        </p>
        <p>{READ_ONLY_NOTICE}</p>
      </div>
    </div>
  );
}
