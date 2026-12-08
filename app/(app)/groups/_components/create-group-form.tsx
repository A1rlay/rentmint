"use client";

import { useActionState, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { createGroup } from "@/app/(app)/groups/actions";
import { GROUP_NAME_MAX } from "@/lib/groups";
import { useToast } from "@/lib/toast";
import { settle } from "./run-action";
import { CharCounter, FormError } from "./form-bits";
import { BTN_PRIMARY, FIELD, LABEL } from "./ui";

export default function CreateGroupForm() {
  const router = useRouter();
  const { toast } = useToast();
  const uid = useId();
  // Controlled on purpose: React resets an uncontrolled form after its action
  // runs, which would wipe the name the owner typed when the server refuses it.
  const [name, setName] = useState("");

  const [error, formAction, pending] = useActionState(
    async (_prev: string | null, formData: FormData) => {
      const result = await settle(() => createGroup(null, formData));
      if (!result.ok) return result.error;
      toast("Grupo creado");
      setName("");
      // The action does not redirect; the next step is adding customers.
      router.push(`/groups/${result.groupId}`);
      return null;
    },
    null
  );

  return (
    <form action={formAction} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={`${uid}-name`} className={LABEL}>
          Nombre del nuevo grupo
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id={`${uid}-name`}
            name="name"
            type="text"
            required
            maxLength={GROUP_NAME_MAX}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${uid}-count${error ? ` ${uid}-error` : ""}`}
            placeholder="Departamento A"
            className={`${FIELD} sm:flex-1`}
          />
          <button type="submit" disabled={pending} className={BTN_PRIMARY}>
            {pending ? "Creando…" : "Crear grupo"}
          </button>
        </div>
        <CharCounter id={`${uid}-count`} value={name} max={GROUP_NAME_MAX} />
      </div>
      <FormError id={`${uid}-error`} message={error} />
    </form>
  );
}
