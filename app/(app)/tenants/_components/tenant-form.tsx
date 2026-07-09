"use client";

import { useActionState } from "react";
import type { Tenant } from "@/lib/db";
import TenantPhotoInput from "./tenant-photo-input";

type Props = {
  action: (prev: unknown, formData: FormData) => Promise<{ error?: string }>;
  defaultValues?: Tenant;
};

export default function TenantForm({ action, defaultValues }: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  const pesos = defaultValues
    ? (defaultValues.rentAmountCentavos / 100).toFixed(2)
    : "";

  return (
    <form action={formAction} className="space-y-5">
      {state?.error && (
        <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
          {state.error}
        </div>
      )}

      <TenantPhotoInput
        currentPhotoUrl={
          defaultValues?.photoDocumentId ? `/api/documents/${defaultValues.photoDocumentId}` : null
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2 space-y-1">
          <label htmlFor="name" className="text-sm font-medium text-foreground">
            Nombre completo
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            defaultValue={defaultValues?.name}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="María García"
          />
        </div>

        <div className="sm:col-span-2 space-y-1">
          <label htmlFor="address" className="text-sm font-medium text-foreground">
            Dirección
          </label>
          <input
            id="address"
            name="address"
            type="text"
            required
            defaultValue={defaultValues?.address}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="Calle, número, colonia, ciudad"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="phone" className="text-sm font-medium text-foreground">
            Teléfono / WhatsApp{" "}
            <span className="text-muted-foreground font-normal">(opcional)</span>
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            defaultValue={defaultValues?.phone ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="55 1234 5678"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="rentAmountPesos" className="text-sm font-medium text-foreground">
            Renta mensual (MXN)
          </label>
          <input
            id="rentAmountPesos"
            name="rentAmountPesos"
            type="number"
            step="0.01"
            min="0"
            required
            defaultValue={pesos}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="5000.00"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="rentSince" className="text-sm font-medium text-foreground">
            Fecha de entrada
          </label>
          <input
            id="rentSince"
            name="rentSince"
            type="date"
            required
            defaultValue={defaultValues?.rentSince ?? ""}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="lateFeePercent" className="text-sm font-medium text-foreground">
            Recargo por mora (%)
          </label>
          <input
            id="lateFeePercent"
            name="lateFeePercent"
            type="number"
            step="0.01"
            min="0"
            max="100"
            defaultValue={defaultValues ? String(defaultValues.lateFeePercent) : "0"}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="5"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="lateFeeGraceDays" className="text-sm font-medium text-foreground">
            Días de gracia antes del recargo
          </label>
          <input
            id="lateFeeGraceDays"
            name="lateFeeGraceDays"
            type="number"
            min="0"
            max="31"
            defaultValue={defaultValues?.lateFeeGraceDays ?? 0}
            className="w-full rounded-lg border border-card-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            placeholder="0"
          />
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={pending}
          className="flex-1 sm:flex-none sm:min-w-32 rounded-lg bg-primary text-primary-foreground py-2 px-6 text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <a
          href="/dashboard"
          className="flex-1 sm:flex-none sm:min-w-24 rounded-lg border border-card-border bg-background py-2 px-6 text-sm font-medium text-foreground hover:bg-muted transition-colors text-center"
        >
          Cancelar
        </a>
      </div>
    </form>
  );
}
