import MonthPanel from "@/app/(app)/dashboard/_components/month-panel";
import { EXAMPLE_TODAY, exampleItems } from "@/app/_components/landing/example-data";
import { monthStrip } from "@/lib/month";

export default function AuthSide() {
  return (
    <div className="rm-auth__side rm-band" aria-hidden="true" inert>
      <p className="rm-title">Así se ve tu mes</p>
      <MonthPanel
        strip={monthStrip(exampleItems([]), EXAMPLE_TODAY)}
        customer="inquilino"
        customerPlural="inquilinos"
      />
    </div>
  );
}
