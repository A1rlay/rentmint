"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Tracks scroll direction to drive show/hide chrome (nav bars) on mobile.
 * Visible near the top of the page, hides on scroll-down, reappears on
 * scroll-up. Ignores tiny jitters below `threshold`.
 */
export function useScrollVisibility(threshold = 8) {
  const [visible, setVisible] = useState(true);
  const lastY = useRef(0);

  useEffect(() => {
    lastY.current = window.scrollY;

    function onScroll() {
      const y = window.scrollY;
      const diff = y - lastY.current;

      if (y < 24) {
        setVisible(true);
      } else if (diff > threshold) {
        setVisible(false);
      } else if (diff < -threshold) {
        setVisible(true);
      }

      lastY.current = y;
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [threshold]);

  return visible;
}
