"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type TabItem = {
  id: string;
  label: string;
  icon: ReactNode;
};

/**
 * A tab shell, and nothing else.
 *
 * The panels arrive as already-rendered server children, so the schedules,
 * figures and copy inside them never enter the client bundle — only the ~1KB
 * of selection logic does. That is the whole reason this component takes
 * `panels: ReactNode[]` instead of the data.
 *
 * Tabs are one of the few widgets HTML genuinely does not have, so the ARIA
 * tabs pattern is the right tool rather than a shortcut: roving tabindex (one
 * stop in the page's tab order), Left/Right to move between tabs, Home/End to
 * jump. Activation follows focus because switching a panel here is cheap and
 * has no side effects.
 */
export default function Tabs({
  label,
  tabs,
  panels,
}: {
  /** Names the tablist for assistive technology. */
  label: string;
  tabs: readonly TabItem[];
  panels: readonly ReactNode[];
}) {
  const uid = useId();
  const [active, setActive] = useState(0);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const select = (next: number) => {
    const i = (next + tabs.length) % tabs.length;
    setActive(i);
    buttons.current[i]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case "ArrowRight":
      case "ArrowDown":
        e.preventDefault();
        select(active + 1);
        break;
      case "ArrowLeft":
      case "ArrowUp":
        e.preventDefault();
        select(active - 1);
        break;
      case "Home":
        e.preventDefault();
        select(0);
        break;
      case "End":
        e.preventDefault();
        select(tabs.length - 1);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <div className="mk-scroll-x -mx-1 px-1 pb-1">
        <div
          role="tablist"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="mk-tabs"
        >
          {tabs.map((tab, i) => (
            <button
              key={tab.id}
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${tab.id}`}
              aria-controls={`${uid}-panel-${tab.id}`}
              aria-selected={i === active}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              className="mk-tab"
            >
              <span className="flex items-center gap-2">
                {tab.icon}
                {tab.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${uid}-panel-${tab.id}`}
          aria-labelledby={`${uid}-tab-${tab.id}`}
          tabIndex={0}
          hidden={i !== active}
          className="mt-8 rounded-[var(--radius-2xl)] focus-visible:outline-2"
        >
          {panels[i]}
        </div>
      ))}
    </>
  );
}
