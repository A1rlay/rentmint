"use client";

import { useState } from "react";

// The root layout runs a blocking inline script that sets
// `document.documentElement.dataset.theme` before first paint, so by the
// time this component hydrates on the client the DOM already reflects the
// real theme. Reading it as a lazy initializer (instead of defaulting to
// `false` and correcting in a `useEffect` after mount) means the very first
// client render already has the right value — no extra render, no flash.
// `typeof document === "undefined"` keeps the server render safe.
function readInitialDark() {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.theme === "dark";
}

export default function ThemeToggle() {
  const [dark, setDark] = useState(readInitialDark);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "";
    try { localStorage.setItem("theme", next ? "dark" : "light"); } catch {}
  }

  return (
    <button
      type="button"
      onClick={toggle}
      title={dark ? "Modo claro" : "Modo oscuro"}
      className="cursor-pointer text-muted-foreground hover:text-foreground transition-colors text-base leading-none"
      aria-label="Cambiar tema"
    >
      {/* The server always renders the pre-hydration default (🌙); the lazy
          initializer above may immediately correct it on the client's first
          render to match the real theme. That one-time mismatch is expected
          and intentional, so we silence React's hydration warning for it. */}
      <span suppressHydrationWarning>{dark ? "☀️" : "🌙"}</span>
    </button>
  );
}
