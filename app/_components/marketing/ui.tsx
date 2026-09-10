import type { CSSProperties } from "react";

/**
 * Style objects that carry CSS custom properties. React types `style` as
 * CSSProperties, which has no index signature, so a `--d` or `--i` needs a
 * widened type rather than a cast that lies.
 */
export type CSSVars = CSSProperties & Record<`--${string}`, string | number>;

/**
 * Marks an element for the scroll-reveal observer in <PublicScripts />.
 * `delay` is milliseconds of stagger inside its own group.
 *
 * Server-rendered as "pending" on purpose: the paired CSS only hides pending
 * elements when the script has stamped `.mk-js`, so this attribute is inert
 * without JS or under prefers-reduced-motion.
 */
export function reveal(delay = 0): { "data-reveal": "pending"; style: CSSVars } {
  return { "data-reveal": "pending", style: { "--d": delay } };
}

/** Entrance stagger for the hero, which animates on load rather than on scroll. */
export function enter(delay = 0): { style: CSSVars } {
  return { style: { "--d": delay } };
}

type IconProps = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: "false" as const,
};

export function IconCheck({ className = "h-4 w-4" }: IconProps) {
  return <svg {...base} className={className}><path d="m4.5 12.5 5 5 10-11" /></svg>;
}
export function IconArrow({ className = "h-4 w-4" }: IconProps) {
  return <svg {...base} className={className}><path d="M4 12h15m0 0-6-6m6 6-6 6" /></svg>;
}
export function IconCalendar({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}
export function IconReceipt({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M5 3.5h14v17l-2.5-1.6-2.4 1.6-2.1-1.6-2.1 1.6L7.5 19 5 20.5z" />
      <path d="M9 9h6M9 13h4" />
    </svg>
  );
}
export function IconLink({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.3 1.3" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.3-1.3" />
    </svg>
  );
}
export function IconBell({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9Z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </svg>
  );
}
export function IconDoc({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}
export function IconChart({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4 20h16M7.5 20V11M12 20V5.5M16.5 20v-6" />
    </svg>
  );
}
export function IconShield({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3 5 6v6c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6z" />
      <path d="m9.2 12.2 2 2 3.6-4" />
    </svg>
  );
}
export function IconDownload({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 18h14" />
    </svg>
  );
}
export function IconHome({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4 10.5 12 4l8 6.5V20H4z" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}
export function IconCar({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4.5 16.5h15M6 16.5V19H4.5v-2.5m15 0V19H18v-2.5" />
      <path d="M3.5 16.5v-4l1.8-4.2A2 2 0 0 1 7.1 7h9.8a2 2 0 0 1 1.8 1.3l1.8 4.2v4z" />
      <path d="M7 13h.01M17 13h.01" />
    </svg>
  );
}
export function IconBuilding({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M4 20V6.5L12 4l8 2.5V20" />
      <path d="M4 20h16M8.5 9.5h1.5M14 9.5h1.5M8.5 13.5h1.5M14 13.5h1.5M10.5 20v-3h3v3" />
    </svg>
  );
}
