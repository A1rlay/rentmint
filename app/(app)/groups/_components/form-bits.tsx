import { counterState, plural } from "./board-format";

/** The server's message, next to the form that caused it. */
export function FormError({ id, message }: { id?: string; message: string | null }) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      data-tone="danger"
      className="rounded-lg border px-3 py-2 text-sm tone-surface"
    >
      {message}
    </p>
  );
}

/**
 * "128 / 4000" under a field. Point the field's `aria-describedby` at `id`:
 * the count is then read when the field takes focus, without interrupting
 * every keystroke the way a live region would. Near and at the limit the
 * state is spelled out in words — the colour change is only reinforcement.
 */
export function CharCounter({ id, value, max }: { id: string; value: string; max: number }) {
  const state = counterState(value, max);
  return (
    <p
      id={id}
      data-tone={state.level === "full" ? "danger" : state.level === "near" ? "warning" : undefined}
      className={`text-xs tnum ${state.level === "ok" ? "text-muted-foreground" : "tone-text font-medium"}`}
    >
      <span aria-hidden="true">
        {state.text}
        {state.level === "near" &&
          ` · ${plural(state.remaining, "queda", "quedan")} ${state.remaining}`}
        {state.level === "full" && " · ya no cabe más texto"}
      </span>
      <span className="sr-only">{state.spoken}</span>
    </p>
  );
}
