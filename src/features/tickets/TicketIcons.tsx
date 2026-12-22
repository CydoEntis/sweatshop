import type { Priority, StatusTone } from "./tickets";
import type { TicketType } from "./ticketList";

const BARS: Record<Priority, number> = { urgent: 0, high: 3, medium: 2, low: 1, none: 0 };
const HEIGHTS = [6, 9, 12];

/** Urgent is a red square with a "!", High is three filled bars, Medium and Low are grey, none is dashes. */
export function PriorityIcon({ priority }: { priority: Priority }) {
  if (priority === "urgent")
    return (
      <svg className="tl-prio urgent" width="15" height="15" viewBox="0 0 15 15" aria-hidden>
        <rect width="15" height="15" rx="4" fill="currentColor" />
        <path d="M7.5 3.6v5" stroke="var(--tl-on-red)" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="7.5" cy="11.2" r="1" fill="var(--tl-on-red)" />
      </svg>
    );
  if (priority === "none")
    return (
      <svg className="tl-prio none" width="15" height="15" viewBox="0 0 15 15" aria-hidden>
        {[3, 7.5, 12].map((y) => (
          <path key={y} d={`M2.5 ${y}h4`} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        ))}
      </svg>
    );
  return (
    <svg className={`tl-prio ${priority}`} width="15" height="15" viewBox="0 0 15 15" aria-hidden>
      {HEIGHTS.map((h, i) => (
        <rect
          key={h}
          x={1 + i * 5}
          y={14 - h}
          width="3"
          height={h}
          rx="0.8"
          className={i < BARS[priority] ? "on" : "off"}
        />
      ))}
    </svg>
  );
}

const TYPE_PATHS: Record<TicketType, string> = {
  security: "M12 3l7 3v5.5c0 4.3-3 7.7-7 9.5-4-1.8-7-5.2-7-9.5V6z",
  crash: "M13 2L5 13.5h6L10 22l9-12h-6z",
  bug: "M9 6.5a3 3 0 0 1 6 0M8 9h8v5a4 4 0 0 1-8 0zM12 9v9M8 11.5H4M16 11.5h4M8.5 15.5L5 17.5M15.5 15.5l3.5 2M9 4L7.5 2.5M15 4l1.5-1.5",
  feature: "M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9zM19 16v4M17 18h4",
  infra: "M4 5h16v5H4zM4 14h16v5H4zM8 7.5h.01M8 16.5h.01",
  docs: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  perf: "M4 17a8 8 0 1 1 16 0M12 17l4-5",
};

export const TYPE_NAMES: Record<TicketType, string> = {
  security: "Security",
  crash: "Crash",
  bug: "Bug",
  feature: "Feature",
  infra: "Infrastructure",
  docs: "Docs",
  perf: "Performance",
};

/** The type from the labels; an empty slot of the same size when there is none, so titles line up. */
export function TypeIcon({ type }: { type?: TicketType }) {
  if (!type) return <span className="tl-type" />;
  return (
    <span className={`tl-type ${type}`} title={TYPE_NAMES[type]}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={TYPE_PATHS[type]} />
      </svg>
    </span>
  );
}

/** Backlog is dashed, Todo empty, In Progress half full, In Review three quarters, Done full. */
export function StatusIcon({ tone, name }: { tone: StatusTone; name: string }) {
  return (
    <span className={`tl-status ${tone}`} title={name}>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
        <circle
          cx="7"
          cy="7"
          r="5.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray={tone === "backlog" ? "2 2.2" : undefined}
        />
        {tone === "progress" && <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" />}
        {tone === "review" && <path d="M7 7V3.5A3.5 3.5 0 1 1 3.5 7z" fill="currentColor" />}
        {tone === "done" && <circle cx="7" cy="7" r="5.5" fill="currentColor" />}
      </svg>
    </span>
  );
}
