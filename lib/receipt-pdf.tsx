import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatMXN, formatPhone, formatES, formatInAppTZ, parseISO, wasOnTime } from "@/lib/dates";
import { obligationName } from "@/lib/ledger";
import { copyFor } from "@/lib/verticals";
import type { RentPayment, Tenant } from "@/lib/db";

const METHOD_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia bancaria",
  deposito: "Depósito bancario",
  otro: "Otro",
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 11, color: "#0f172a" },
  header: { textAlign: "center", marginBottom: 24, borderBottom: 1, borderColor: "#e2e8f0", paddingBottom: 16 },
  brand: { fontSize: 10, color: "#64748b", textTransform: "uppercase", letterSpacing: 2, marginBottom: 6 },
  title: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  subtitle: { fontSize: 11, color: "#64748b" },
  receiptNumber: { fontSize: 10, color: "#64748b", marginTop: 6 },
  section: { borderTop: 1, borderColor: "#e2e8f0", paddingTop: 16, marginTop: 16 },
  partiesRow: { flexDirection: "row", justifyContent: "space-between" },
  partyBlock: { width: "48%" },
  label: { fontSize: 9, color: "#64748b", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 },
  value: { fontSize: 11, fontWeight: 700, marginBottom: 2 },
  small: { fontSize: 10, color: "#475569" },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  rowLabel: { color: "#64748b" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", borderTop: 1, borderColor: "#e2e8f0", paddingTop: 8, marginTop: 4 },
  totalLabel: { fontWeight: 700 },
  totalValue: { fontWeight: 700, fontSize: 13 },
  footer: { borderTop: 1, borderColor: "#e2e8f0", paddingTop: 12, marginTop: 20, textAlign: "center" },
  footerText: { fontSize: 8, color: "#94a3b8", marginBottom: 2 },
});

export type ReceiptPdfProps = {
  receiptNumber: string;
  issuedAt: Date;
  tenantName: string;
  tenantAddress: string;
  tenantPhone: string | null;
  ownerName: string;
  ownerEmail: string | null;
  concept: string;
  customerLabel: string;
  dueDate: string;
  paidAt: Date;
  paidOnTime: boolean;
  paymentMethod: string | null;
  paymentReference: string | null;
  expectedAmountCentavos: number;
  lateFeeAmountCentavos: number;
  lateFeePercent: string;
  totalCentavos: number;
  note: string | null;
};

/**
 * Builds the receipt for one settled obligation. Throws when the obligation
 * is unpaid: a receipt is only ever written for money that was received.
 */
export function receiptProps(p: {
  tenant: Tenant;
  payment: RentPayment;
  receiptNumber: string;
  ownerName: string;
  ownerEmail: string | null;
  businessType: string;
}): ReceiptPdfProps {
  const { tenant, payment } = p;
  const paidAt = payment.paidAt;
  if (paidAt === null) throw Error("unpaid");

  const dueDate = String(payment.dueDate);
  const customer = copyFor(p.businessType).customer;

  return {
    receiptNumber: p.receiptNumber,
    issuedAt: new Date(),
    tenantName: tenant.name,
    tenantAddress: tenant.address ?? "",
    tenantPhone: tenant.phone,
    ownerName: p.ownerName,
    ownerEmail: p.ownerEmail,
    concept: obligationName(payment, tenant.paymentCount),
    customerLabel: `${customer.charAt(0).toUpperCase()}${customer.slice(1)}`,
    dueDate,
    paidAt,
    paidOnTime: wasOnTime(dueDate, paidAt),
    paymentMethod: payment.paymentMethod,
    paymentReference: payment.paymentReference,
    expectedAmountCentavos: payment.expectedAmountCentavos,
    lateFeeAmountCentavos: payment.lateFeeAmountCentavos,
    lateFeePercent: payment.lateFeePercent,
    totalCentavos:
      payment.paidAmountCentavos ?? payment.expectedAmountCentavos + payment.lateFeeAmountCentavos,
    note: payment.note,
  };
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

export function ReceiptDocument(props: ReceiptPdfProps) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.brand}>RentMind</Text>
          <Text style={styles.title}>Recibo de Pago</Text>
          <Text style={styles.subtitle}>{props.concept}</Text>
          <Text style={styles.receiptNumber}>
            {props.receiptNumber} · Emitido el {formatInAppTZ(props.issuedAt, "d 'de' MMMM yyyy, HH:mm")}
          </Text>
        </View>

        <View style={styles.partiesRow}>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>{props.customerLabel}</Text>
            <Text style={styles.value}>{props.tenantName}</Text>
            {props.tenantAddress !== "" && <Text style={styles.small}>{props.tenantAddress}</Text>}
            {props.tenantPhone && <Text style={styles.small}>{formatPhone(props.tenantPhone)}</Text>}
          </View>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>Recibido por</Text>
            <Text style={styles.value}>{props.ownerName}</Text>
            {props.ownerEmail !== null && <Text style={styles.small}>{props.ownerEmail}</Text>}
          </View>
        </View>

        <View style={styles.section}>
          <Row label="Concepto" value={props.concept} />
          <Row label="Fecha de vencimiento" value={formatES(parseISO(props.dueDate), "d 'de' MMMM yyyy")} />
          <Row label="Fecha de pago" value={formatInAppTZ(props.paidAt, "d 'de' MMMM yyyy, HH:mm")} />
          <Row label="Estado" value={props.paidOnTime ? "Pagado a tiempo" : "Pagado con retraso"} />
          {props.paymentMethod && (
            <Row label="Método de pago" value={METHOD_LABELS[props.paymentMethod] ?? props.paymentMethod} />
          )}
          {props.paymentReference && <Row label="Referencia" value={props.paymentReference} />}
        </View>

        <View style={styles.section}>
          <Row label="Monto" value={formatMXN(props.expectedAmountCentavos)} />
          {props.lateFeeAmountCentavos > 0 && (
            <Row
              label={`Recargo por mora (${props.lateFeePercent}%)`}
              value={`+${formatMXN(props.lateFeeAmountCentavos)}`}
            />
          )}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total cobrado</Text>
            <Text style={styles.totalValue}>{formatMXN(props.totalCentavos)}</Text>
          </View>
        </View>

        {props.note && (
          <View style={styles.section}>
            <Text style={styles.label}>Notas</Text>
            <Text style={styles.small}>{props.note}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text style={styles.footerText}>Este recibo fue generado automáticamente por RentMind.</Text>
          <Text style={styles.footerText}>Número de recibo: {props.receiptNumber}</Text>
        </View>
      </Page>
    </Document>
  );
}
