/**
 * The theme preference: one attribute on <html>, one localStorage key.
 *
 *   <html>                     "system" — follow prefers-color-scheme (default)
 *   <html data-theme="light">  explicit light
 *   <html data-theme="dark">   explicit dark
 *
 * The palettes themselves live in app/globals.css (§2–§3). Nothing in here
 * knows a colour.
 *
 * WHY THIS SHAPE — the two bugs that got dark mode deleted in 977f832:
 *
 *  1. `useState(false)` + `useEffect(() => setDark(readDom()))`: every mount
 *     rendered the wrong icon, then re-rendered — a cascading render and a
 *     visible flicker.
 *  2. The "fix" (8578229) moved the DOM read into a lazy `useState`
 *     initializer. That makes the FIRST CLIENT RENDER differ from the server
 *     HTML, which is a hydration mismatch by construction; it was papered over
 *     with suppressHydrationWarning on the icon.
 *
 * Both came from keeping the theme in React state and rendering markup that
 * depends on it. This module keeps the theme OUTSIDE React (the DOM attribute
 * is the store) and exposes it through `useSyncExternalStore`, whose server
 * snapshot is what React uses for the hydration render — so hydration always
 * matches, and React itself schedules the one follow-up render if the stored
 * preference is not "system". Anything VISIBLE (which icon, which option looks
 * selected, which logo) is not rendered from this value at all: CSS picks it
 * from the attribute, which the pre-paint script below has already set.
 *
 * No "use client": the root layout (a Server Component) imports `themeScript`
 * from here. The DOM-touching functions are only ever called in the browser.
 */

export type ThemePreference = "system" | "light" | "dark";

/** Cycle order for the header button, and display order for the picker. */
export const THEME_PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];

/** Spanish (es-MX) names. "Automático" rather than "Sistema": it says what it does. */
export const THEME_LABELS: Record<ThemePreference, string> = {
  system: "Automático",
  light: "Claro",
  dark: "Oscuro",
};

/**
 * The same key the pre-977f832 toggle wrote ("light" | "dark"), on purpose: a
 * returning user who had chosen dark gets dark back instead of being silently
 * reset. Any other value — including a missing key — means "system".
 */
export const THEME_STORAGE_KEY = "theme";

const ATTRIBUTE = "data-theme";

/**
 * Runs synchronously in <head>, before the body is parsed, so the right
 * palette is in place for the first paint. This is the pattern from
 * node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md
 * ("Themes"). It only ever WRITES a validated value: an unexpected string in
 * storage can never become an attribute the CSS does not know.
 *
 * try/catch: localStorage throws in some private modes and when storage is
 * blocked. Falling through leaves no attribute, which is "system" — still a
 * correct theme, with no flash, via the media query.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)});if(t==="light"||t==="dark")document.documentElement.setAttribute(${JSON.stringify(
  ATTRIBUTE
)},t)}catch(e){}})()`;

function normalize(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

function writeAttribute(preference: ThemePreference) {
  const root = document.documentElement;
  if (preference === "system") root.removeAttribute(ATTRIBUTE);
  else root.setAttribute(ATTRIBUTE, preference);
}

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Another tab changed the preference: follow it, so two tabs never disagree. */
function onStorage(event: StorageEvent) {
  // `key === null` is localStorage.clear().
  if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
  writeAttribute(normalize(event.key === null ? null : event.newValue));
  emit();
}

/** `useSyncExternalStore` subscribe. */
export function subscribeTheme(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Client snapshot: the attribute IS the state. A string, so it is stable. */
export function getThemeSnapshot(): ThemePreference {
  return normalize(document.documentElement.getAttribute(ATTRIBUTE));
}

/**
 * Server snapshot, also used by React for the hydration render. It must be the
 * value the server HTML was rendered with — the server cannot see
 * localStorage, so that is always "system".
 */
export function getThemeServerSnapshot(): ThemePreference {
  return "system";
}

/** Apply and persist a preference on this device. */
export function setThemePreference(preference: ThemePreference) {
  writeAttribute(preference);
  try {
    if (preference === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage unavailable: the choice still applies for this page view.
  }
  emit();
}

export function nextThemePreference(current: ThemePreference): ThemePreference {
  const index = THEME_PREFERENCES.indexOf(current);
  return THEME_PREFERENCES[(index + 1) % THEME_PREFERENCES.length];
}
