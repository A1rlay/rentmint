import { counterState, plural } from "./board-format";

/** The server's message, next to the form that caused it. */
export function FormError({ id, message }: { id?: string; message: string | null }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="rm-error">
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
  const tone =
    state.level === "full"
      ? "rm-ink-danger font-medium"
      : state.level === "near"
        ? "rm-ink-warning font-medium"
        : "rm-muted";
  return (
    <p id={id} className={`rm-small rm-num ${tone}`}>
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
