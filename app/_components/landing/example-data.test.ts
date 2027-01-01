import { describe, expect, it } from "vitest";
import { monthStrip } from "@/lib/month";
import { EXAMPLE_TODAY, exampleItems } from "./example-data";

describe("exampleItems", () => {
  it("draws the month with the overdue and collected figures of the card", () => {
    const strip = monthStrip(exampleItems([]), EXAMPLE_TODAY);
    expect(strip.before).toHaveLength(4);
    expect(strip.overdueCentavos).toBe(4280000);
    expect(strip.overduePeople).toBe(3);
    expect(strip.collectedCentavos).toBe(1250000);
    expect(strip.expectedCentavos).toBe(9570000);
  });

  it("settles everything due up to today for the people named", () => {
    const strip = monthStrip(exampleItems(["Jorge Ramírez"]), EXAMPLE_TODAY);
    expect(strip.overdueCentavos).toBe(2580000);
  });
});
