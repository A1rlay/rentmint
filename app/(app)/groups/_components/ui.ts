/**
 * Class strings shared by the group screens. Token-backed utilities only, so
 * both themes come for free; `min-h-11` is the 44px touch floor on every
 * pointer, not only coarse ones. Focus rings come from the global
 * :focus-visible rule in globals.css — nothing here removes an outline.
 */
export const FIELD =
  "w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm text-foreground";
export const LABEL = "text-sm font-medium text-foreground";
export const OPTIONAL = "text-muted-foreground font-normal";
export const BTN_PRIMARY =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-lg bg-primary text-primary-foreground px-5 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed";
export const BTN_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-lg border border-card-border px-4 text-sm font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const BTN_DANGER =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-lg border border-destructive/30 px-4 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const BTN_QUIET =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
export const BTN_QUIET_DANGER =
  "inline-flex items-center justify-center gap-1.5 min-h-11 rounded-lg px-3 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
