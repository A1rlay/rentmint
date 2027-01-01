"use client";

import { useSyncExternalStore } from "react";
import { IconMonitor, IconMoon, IconSun } from "@/app/_components/icons";
import {
  THEME_LABELS,
  THEME_PREFERENCES,
  getThemeServerSnapshot,
  getThemeSnapshot,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from "@/app/_components/theme";

/**
 * One control over one preference (see ./theme.ts for the store and for why
 * it is not React state).
 *
 * The rule it follows: NOTHING VISIBLE IS RENDERED FROM THE PREFERENCE. All
 * three options are always in the markup, identical on the server and the
 * client, and CSS (app/globals.css, "Theme-dependent chrome") shows the right
 * one from the attribute on <html>. The preference read through
 * useSyncExternalStore feeds only what CSS cannot express — the radios'
 * checked state — and React hydrates that with the server snapshot, so there
 * is no mismatch to suppress.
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
