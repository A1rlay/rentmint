"use client";

import { useActionState } from "react";
import { updateAccessStatus } from "../actions";

const ACTIONS: Record<string, { status: string; label: string; className: string }[]> = {
  pending: [
    { status: "approved", label: "Aprobar", className: "bg-primary text-primary-foreground" },
    { status: "rejected", label: "Rechazar", className: "border border-card-border" },
  ],
  approved: [
    { status: "suspended", label: "Suspender", className: "border border-card-border" },
  ],
  rejected: [
    { status: "approved", label: "Aprobar", className: "bg-primary text-primary-foreground" },
  ],
  suspended: [
    { status: "approved", label: "Reactivar", className: "bg-primary text-primary-foreground" },
  ],
};

export default function StatusForm({
  orgId,
  current,
}: {
  orgId: string;
  current: string;
}) {
  const [state, formAction, pending] = useActionState(updateAccessStatus, null);
  const actions = ACTIONS[current] ?? [];

  if (actions.length === 0) return null;

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="orgId" value={orgId} />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          name="note"
          maxLength={500}
          placeholder="Nota (opcional, la ve el dueño)"
          className="flex-1 min-w-[12rem] rounded-lg border border-card-border bg-background px-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {actions.map((a) => (
          <button
            key={a.status}
            type="submit"
            name="status"
            value={a.status}
            disabled={pending}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50 ${a.className}`}
          >
            {pending ? "…" : a.label}
          </button>
        ))}
      </div>
      {state && !state.ok && (
        <p className="text-xs text-destructive" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
