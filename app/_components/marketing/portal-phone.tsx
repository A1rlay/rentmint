import { IconCheck } from "@/app/_components/marketing/ui";

/**
 * What the customer sees. Drawn, not screenshotted — and drawn light-on-dark
 * inside the ink band so the phone reads as a lit object on a dark desk,
 * which is most of the depth in that section.
 *
 * The screen deliberately keeps its own light palette in both themes: a phone
 * held in the hand does not follow the visitor's OS preference.
 */
export function PortalPhone() {
  const payments = [
    { period: "Ago 2026", amount: "$3,150.00", when: "Pagado 28 ago" },
    { period: "Ago 2026", amount: "$3,150.00", when: "Pagado 13 ago" },
    { period: "Jul 2026", amount: "$3,150.00", when: "Pagado 29 jul" },
  ];

  return (
    <div className="mk-phone" aria-hidden="true">
      <div className="mk-phone__screen">
        <div className="px-4 pt-5 pb-4" style={{ background: "#FFFFFF" }}>
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[#6A6B66]">
            Autos del Norte
          </p>
          <p className="mt-2 text-[0.8125rem] font-semibold text-[#1A1A18]">
            Luis Ángel Trujillo
          </p>
          <p className="text-[0.6875rem] text-[#6A6B66]">Nissan Versa 2022</p>
        </div>

        <div className="px-4 py-4" style={{ background: "#2E3F85", color: "#FFFFFF" }}>
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] opacity-80">
            Tu saldo
          </p>
          <p className="mk-num text-[1.6rem] font-semibold leading-tight">$91,350.00</p>
          <p className="mk-num mt-1 text-[0.6875rem] opacity-85">
            Próximo pago 12 sep · $3,150.00
          </p>
        </div>

        <div className="px-4 py-4">
          <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[#6A6B66]">
            Tus últimos pagos
          </p>
          <ul className="mt-2.5 space-y-2.5 list-none">
            {payments.map((p, i) => (
              <li key={i} className="flex items-center gap-2.5">
                <span
                  className="grid place-items-center h-6 w-6 shrink-0 rounded-full"
                  style={{ background: "#E3F2E9", color: "#12643F" }}
                >
                  <IconCheck className="h-3 w-3" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.75rem] font-semibold text-[#1A1A18]">
                    {p.period}
                  </span>
                  <span className="block text-[0.625rem] text-[#6A6B66]">{p.when}</span>
                </span>
                <span className="mk-num text-[0.75rem] font-semibold text-[#1A1A18]">
                  {p.amount}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
