"use client";

import { rejectReport } from "@/app/(app)/cobranza/actions";
import { useConfirm } from "@/lib/confirm";
import { useToast } from "@/lib/toast";

type Props = {
  reportId: string;
  name: string;
};

export default function RejectButton({ reportId, name }: Props) {
  const { confirm } = useConfirm();
  const { toast } = useToast();

  async function handleClick() {
    const ok = await confirm({
      title: "¿No te llegó este pago?",
      message: `${name} verá en su página que no lo encontraste y podrá avisarte de nuevo.`,
      confirmLabel: "No me llegó",
    });
    if (!ok) return;
    const result = await rejectReport(reportId);
    if (!result.ok) toast(result.error, "error");
  }

  return (
    <button type="button" className="rm-btn rm-btn--line" onClick={handleClick}>
      No me llegó
    </button>
  );
}
