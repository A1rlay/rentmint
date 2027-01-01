import PayButton from "@/app/(app)/_components/pay-button";
import RejectButton from "./reject-button";
import type { PayTarget } from "@/lib/pay-target";
import type { PaymentReport } from "@/lib/db/schema";
import { formatES, parseISO } from "@/lib/dates";
import { formatPesos, initials, methodLabel } from "@/lib/money";

type Props = {
  report: PaymentReport & { tenantName: string; tenantAddress: string | null };
  target: PayTarget;
  today: string;
};

export default function ClaimCard({ report, target, today }: Props) {
  const method = methodLabel(report.method);

  return (
    <article className="rm-panel rm-claim">
      <div className="rm-claim__who">
        <span className="rm-avatar" aria-hidden="true">
          {initials(report.tenantName)}
        </span>
        <div>
          <h3 className="rm-row__name">{report.tenantName} dice que ya pagó</h3>
          {report.tenantAddress !== null && (
            <span className="rm-row__sub">{report.tenantAddress}</span>
          )}
        </div>
      </div>
      <dl className="rm-facts">
        <div>
          <dt>Monto</dt>
          <dd>{formatPesos(report.amountCentavos)}</dd>
        </div>
        <div>
          <dt>Fecha</dt>
          <dd>{formatES(parseISO(report.paidOn), "d MMM")}</dd>
        </div>
        {method !== null && (
          <div>
            <dt>Método</dt>
            <dd>{method}</dd>
          </div>
        )}
        {report.reference !== null && (
          <div>
            <dt>Referencia</dt>
            <dd>{report.reference}</dd>
          </div>
        )}
      </dl>
      <div className="rm-claim__acts">
        <RejectButton reportId={report.id} name={report.tenantName} />
        <PayButton
          target={target}
          today={today}
          report={report}
          label="Confirmar"
          variant="primary"
        />
      </div>
    </article>
  );
}
