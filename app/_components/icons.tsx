/**
 * The app's icon set — inline SVG, never emoji.
 *
 * Emoji were doing this job before. They render as a different picture on
 * every operating system (and as a tofu box wherever the font is missing),
 * they cannot inherit `currentColor`, and a full-colour cartoon car sitting
 * above a Fraunces heading fights the "ink on paper" identity the rest of the
 * product spent its budget on.
 *
 * Rules for anything added here:
 *  - 24×24 viewBox, 1.6 stroke, round caps and joins. One drawing weight.
 *  - `stroke="currentColor"` and no hard-coded fills, so an icon takes the
 *    colour of the text it sits with and needs no theme awareness.
 *  - `aria-hidden` by default: an icon beside a visible label is decoration,
 *    and announcing it twice is worse than not announcing it. Pass a `title`
 *    only for the rare icon that is the control's entire label.
 */
import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  /** Accessible name. Omit when a visible text label already names the control. */
  title?: string;
};

function Icon({ title, className = "h-6 w-6", children, ...rest }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
      {...rest}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

/* ── Navigation ──────────────────────────────────────────────────────────── */

export function IconHome(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.5 10.2 12 3.6l8.5 6.6" />
      <path d="M5.4 9v10.4h13.2V9" />
      <path d="M9.6 19.4v-5.2h4.8v5.2" />
    </Icon>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5.5v13M5.5 12h13" />
    </Icon>
  );
}

export function IconChart(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 4v15.2a.8.8 0 0 0 .8.8H20" />
      <path d="M8 16.5v-4.2M12.2 16.5V8M16.4 16.5v-6.4" />
    </Icon>
  );
}

export function IconUser(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8.2" r="3.6" />
      <path d="M4.8 20a7.4 7.4 0 0 1 14.4 0" />
    </Icon>
  );
}

/** Two people — a group of customers. */
export function IconUsers(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="9" cy="8.4" r="3.2" />
      <path d="M2.8 19.6a6.2 6.2 0 0 1 12.4 0" />
      <path d="M15.6 5.5a3.2 3.2 0 0 1 0 5.9" />
      <path d="M17.6 14.3a6.2 6.2 0 0 1 3.6 5.3" />
    </Icon>
  );
}

/** A megaphone — the announcement board. */
export function IconMegaphone(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10.2v3.6a1 1 0 0 0 1 1h2.6l7.4 3.8V5.4L7.6 9.2H5a1 1 0 0 0-1 1Z" />
      <path d="M8 15v3.4a1.2 1.2 0 0 0 2.4 0v-2.2" />
      <path d="M18.2 9.4a3.6 3.6 0 0 1 0 5.2" />
    </Icon>
  );
}

/** A pushpin — a pinned announcement. Always paired with the word "Fijado". */
export function IconPin(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 3.8h6l-.8 5.4 3 3.2v1.4H6.8v-1.4l3-3.2L9 3.8Z" />
      <path d="M12 13.8v6.4" />
    </Icon>
  );
}

/* ── Vertical marks, for empty states ────────────────────────────────────── */

export function IconCar(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.2 15.4v-2.2l1.9-4.3A2 2 0 0 1 6.9 7.7h10.2a2 2 0 0 1 1.8 1.2l1.9 4.3v2.2" />
      <path d="M3.2 13.2h17.6" />
      <path d="M4.6 15.4v2.1M19.4 15.4v2.1" />
      <circle cx="7.6" cy="15.4" r="1.5" />
      <circle cx="16.4" cy="15.4" r="1.5" />
    </Icon>
  );
}

export function IconHouseKey(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.6 10.4 12 4l8.4 6.4" />
      <path d="M5.5 9.2V20h13V9.2" />
      <circle cx="12" cy="13.4" r="1.6" />
      <path d="M12 15v3.2" />
    </Icon>
  );
}

export function IconBuildings(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.8 20V8.4l5.6-2.8V20" />
      <path d="M9.4 11.2 20.2 8v12" />
      <path d="M6.2 11.2v.01M6.2 14.4v.01M6.2 17.6v.01" />
      <path d="M13 12.6v.01M13 15.8v.01M16.8 11.6v.01M16.8 14.8v.01" />
    </Icon>
  );
}

/* ── Documents and records ───────────────────────────────────────────────── */

export function IconDocument(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13.4 3.4H7.2A1.6 1.6 0 0 0 5.6 5v14a1.6 1.6 0 0 0 1.6 1.6h9.6A1.6 1.6 0 0 0 18.4 19V8.4Z" />
      <path d="M13.4 3.4v5h5" />
      <path d="M8.8 13h6.4M8.8 16.2h4.2" />
    </Icon>
  );
}

/** A signed document: the page plus a signature stroke. */
export function IconSignedDocument(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13.4 3.4H7.2A1.6 1.6 0 0 0 5.6 5v14a1.6 1.6 0 0 0 1.6 1.6h9.6A1.6 1.6 0 0 0 18.4 19v-4" />
      <path d="M13.4 3.4v5h4.4" />
      <path d="M8.8 17.2c1.2 0 1.5-2.6 2.5-2.6.8 0 .7 1.7 1.6 1.7.7 0 1-1 1.7-1" />
      <path d="M8.8 11.4h3.6" />
    </Icon>
  );
}

export function IconReceipt(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3.6h12v17l-2.4-1.4-2.4 1.4-2.4-1.4-2.4 1.4L6 19.2Z" />
      <path d="M9.2 8.4h5.6M9.2 12.2h5.6" />
    </Icon>
  );
}

export function IconChat(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.2 12.4c0 3.7-3.7 6.7-8.2 6.7-.9 0-1.8-.1-2.6-.3L4.4 20.4l1.3-3.5a6.3 6.3 0 0 1-1.9-4.5c0-3.7 3.7-6.7 8.2-6.7s8.2 3 8.2 6.7Z" />
    </Icon>
  );
}

export function IconClock(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3 1.8" />
    </Icon>
  );
}

export function IconImage(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.8" y="5" width="16.4" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.4" />
      <path d="m4.6 17 4.2-4.2 3.4 3.4 2.6-2.6 4.6 4.6" />
    </Icon>
  );
}

/* ── Actions ─────────────────────────────────────────────────────────────── */

export function IconUpload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 16.4V4.8" />
      <path d="m7.6 9.2 4.4-4.4 4.4 4.4" />
      <path d="M4.6 15v3.4a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6V15" />
    </Icon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4.8v11.6" />
      <path d="m7.6 12 4.4 4.4 4.4-4.4" />
      <path d="M4.6 15v3.4a1.6 1.6 0 0 0 1.6 1.6h11.6a1.6 1.6 0 0 0 1.6-1.6V15" />
    </Icon>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="10.8" cy="10.8" r="6.2" />
      <path d="m15.4 15.4 4.2 4.2" />
    </Icon>
  );
}

export function IconSend(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20.2 3.8 3.6 10.4l6.4 2.6 2.6 6.4Z" />
      <path d="M20.2 3.8 10 13" />
    </Icon>
  );
}

export function IconClose(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6.6 6.6 10.8 10.8M17.4 6.6 6.6 17.4" />
    </Icon>
  );
}

export function IconPrinter(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 9V4.2h10V9" />
      <path d="M7 17.4H5.4A1.6 1.6 0 0 1 3.8 15.8v-4.4A1.6 1.6 0 0 1 5.4 9.8h13.2a1.6 1.6 0 0 1 1.6 1.6v4.4a1.6 1.6 0 0 1-1.6 1.6H17" />
      <path d="M7 14.4h10v5.4H7Z" />
    </Icon>
  );
}

export function IconArchive(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.6" y="4.6" width="16.8" height="4" rx="1.2" />
      <path d="M5.4 8.6v9.2a1.6 1.6 0 0 0 1.6 1.6h10a1.6 1.6 0 0 0 1.6-1.6V8.6" />
      <path d="M10 12.4h4" />
    </Icon>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19 12H5" />
      <path d="m10.4 6.6-5.4 5.4 5.4 5.4" />
    </Icon>
  );
}

/* ── Theme ───────────────────────────────────────────────────────────────── */

export function IconSun(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 3.4v1.8M12 18.8v1.8M3.4 12h1.8M18.8 12h1.8M5.9 5.9l1.3 1.3M16.8 16.8l1.3 1.3M18.1 5.9l-1.3 1.3M7.2 16.8l-1.3 1.3" />
    </Icon>
  );
}

export function IconMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.6 14.2A8 8 0 0 1 9.8 4.4a8 8 0 1 0 9.8 9.8Z" />
    </Icon>
  );
}

/** A screen: "follow this device". */
export function IconMonitor(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.6" y="4.6" width="16.8" height="11.4" rx="1.6" />
      <path d="M9 19.6h6M12 16v3.6" />
    </Icon>
  );
}

/**
 * The mark for a business type's empty state. Kept next to the icons rather
 * than in lib/verticals.ts so that adding a vertical never drags a React
 * import into a module the server actions also load.
 */
export function VerticalMark({
  businessType,
  className,
}: {
  businessType: string;
  className?: string;
}) {
  switch (businessType) {
    case "CAR_DEALER":
      return <IconCar className={className} />;
    case "LANDLORD":
    case "PROPERTY_MANAGER":
      return <IconHouseKey className={className} />;
    case "REAL_ESTATE":
      return <IconBuildings className={className} />;
    default:
      return <IconDocument className={className} />;
  }
}

/* ── RentMind icons (rm-icon). Symbols copied from docs/spec/mock/index.html. ─────── */

export type RmIconName =
  | "cobranza"
  | "gente"
  | "grupos"
  | "reportes"
  | "cuenta"
  | "chat"
  | "buscar"
  | "cerrar"
  | "abajo"
  | "arriba"
  | "ir"
  | "mas"
  | "nuevo"
  | "copiar"
  | "recibo"
  | "bajar"
  | "editar"
  | "archivar"
  | "aviso"
  | "listo";

const RM_ICON_SHAPES: Record<RmIconName, React.ReactNode> = {
  cobranza: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM8 3v4M16 3v4M8.5 13.2l2.5 2.5 4.5-4.7" />
    </>
  ),
  gente: (
    <>
      <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 19.5c.4-3.2 2.8-5 6-5s5.600 1.800 6 5M15.500 4.900a3.500 3.500 0 0 1 0 6.300M17.500 14.900c2 .7 3.200 2.300 3.500 4.600" />
    </>
  ),
  grupos: (
    <>
      <path d="M5 20V6.500A1.500 1.500 0 0 1 6.500 5H12a1.500 1.500 0 0 1 1.500 1.500V20M13.500 10.500H17a2 2 0 0 1 2 2V20M3 20h18M8 9h2.500M8 12.500h2.500M8 16h2.500" />
    </>
  ),
  reportes: (
    <>
      <path d="M4 20h16M6.500 16.500v-4M12 16.500v-10M17.500 16.500v-7" />
    </>
  ),
  cuenta: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <circle cx="12" cy="10" r="2.800" />
      <path d="M6.500 18.200c1-2.200 3-3.400 5.500-3.400s4.500 1.200 5.500 3.400" />
    </>
  ),
  chat: (
    <>
      <path d="M4 20l1.200-3.900A8 8 0 1 1 8.200 19zM9 10.500h6M9 13.500h3.500" />
    </>
  ),
  buscar: (
    <>
      <circle cx="11" cy="11" r="6.500" />
      <path d="M16 16l4.500 4.500" />
    </>
  ),
  cerrar: (
    <>
      <path d="M6 6l12 12M18 6L6 18" />
    </>
  ),
  abajo: (
    <>
      <path d="M6 9.500l6 6 6-6" />
    </>
  ),
  arriba: (
    <>
      <path d="M6 14.500l6-6 6 6" />
    </>
  ),
  ir: (
    <>
      <path d="M9.500 6l6 6-6 6" />
    </>
  ),
  mas: (
    <>
      <path d="M5.500 12h.01M12 12h.01M18.500 12h.01" strokeWidth="2.600" />
    </>
  ),
  nuevo: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  copiar: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.500" />
      <path d="M5.500 15H5a1.500 1.500 0 0 1-1.500-1.500V5A1.500 1.500 0 0 1 5 3.500h8.500A1.500 1.500 0 0 1 15 5v.500" />
    </>
  ),
  recibo: (
    <>
      <path d="M6 3.500h12v17l-2.400-1.600-1.800 1.600-1.800-1.600-1.800 1.600-1.800-1.600L6 20.500zM9.500 8.500h5M9.500 12.500h5" />
    </>
  ),
  bajar: (
    <>
      <path d="M12 4v11M7.500 11l4.500 4.500L16.500 11M5 20h14" />
    </>
  ),
  editar: (
    <>
      <path d="M4.500 19.500l.8-4L16 4.800a1.700 1.700 0 0 1 2.400 0l.8.8a1.700 1.700 0 0 1 0 2.400L8.500 18.700z" />
    </>
  ),
  archivar: (
    <>
      <path d="M4 4.500h16v4H4zM5.500 8.500V19h13V8.500M10 12.500h4" />
    </>
  ),
  aviso: (
    <>
      <path d="M12 4a5.500 5.500 0 0 0-5.500 5.500c0 5-2 6.500-2 6.500h15s-2-1.500-2-6.500A5.500 5.500 0 0 0 12 4zM10 19.500a2.200 2.200 0 0 0 4 0" />
    </>
  ),
  listo: (
    <>
      <path d="M5 12.800l4.500 4.500L19 7.500" />
    </>
  ),
};

export function RmIcon({ name, className }: { name: RmIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ? `rm-icon ${className}` : "rm-icon"}
      aria-hidden="true"
      focusable="false"
    >
      {RM_ICON_SHAPES[name]}
    </svg>
  );
}
