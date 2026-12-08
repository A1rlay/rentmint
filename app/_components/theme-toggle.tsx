"use client";

import { useSyncExternalStore } from "react";
import { IconMonitor, IconMoon, IconSun } from "@/app/_components/icons";
import {
  THEME_LABELS,
  THEME_PREFERENCES,
  getThemeServerSnapshot,
  getThemeSnapshot,
  nextThemePreference,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from "@/app/_components/theme";

/**
 * Two controls over one preference (see ./theme.ts for the store and for why
 * it is not React state).
 *
 * The rule both follow: NOTHING VISIBLE IS RENDERED FROM THE PREFERENCE. All
 * three glyphs / all three options are always in the markup, identical on the
 * server and the client, and CSS (app/globals.css, "Theme-dependent chrome")
 * shows the right one from the attribute on <html>. The preference read
 * through useSyncExternalStore feeds only what CSS cannot express — the
 * accessible name and the radios' checked state — and React hydrates those
 * with the server snapshot, so there is no mismatch to suppress.
 */
function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot, getThemeServerSnapshot);
}

const GLYPHS: Record<ThemePreference, typeof IconSun> = {
  system: IconMonitor,
  light: IconSun,
  dark: IconMoon,
};

/**
 * Header control: one 44px button that steps Automático → Claro → Oscuro.
 * A button, not a menu — three states do not earn a popover on a phone
 * header, and the full labelled picker is one tap away in Settings.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const preference = useThemePreference();
  const next = nextThemePreference(preference);
  // One name, used as accessible name and tooltip alike: what is on now, then
  // what the button does. "Tema" is the word Settings uses for the same
  // control, and "automático" is spelled out because it is the one option
  // whose effect is not visible in its own name.
  const describe = (p: ThemePreference) =>
    p === "system" ? "automático (según tu dispositivo)" : THEME_LABELS[p].toLowerCase();
  const label = `Tema ${describe(preference)}. Cambiar a tema ${describe(next)}.`;

  return (
    <button
      type="button"
      onClick={() => setThemePreference(nextThemePreference(getThemeSnapshot()))}
      aria-label={label}
      title={label}
      className={`w-11 h-11 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer ${className}`}
    >
      {THEME_PREFERENCES.map((option) => {
        const Glyph = GLYPHS[option];
        return <Glyph key={option} data-for={option} className="theme-glyph h-5 w-5" />;
      })}
    </button>
  );
}

/**
 * Settings control: a native radio group dressed as a segmented control.
 * Native radios give arrow-key navigation, a single tab stop and correct
 * screen-reader semantics for free.
 */
export function ThemePicker() {
  const preference = useThemePreference();

  return (
    <fieldset>
      <legend className="text-sm font-medium text-foreground mb-2">Tema de la aplicación</legend>
      <div className="theme-picker">
        {THEME_PREFERENCES.map((option) => {
          const Glyph = GLYPHS[option];
          return (
            <label key={option} data-for={option} className="theme-option">
              <input
                type="radio"
                name="theme"
                value={option}
                checked={preference === option}
                onChange={() => setThemePreference(option)}
              />
              <Glyph className="h-5 w-5" />
              <span>{THEME_LABELS[option]}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
