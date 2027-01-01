import { describe, expect, it } from "vitest";
import { formatPesos, initials, parsePesosInput } from "@/lib/money";

describe("formatPesos", () => {
  it("drops the .00 of whole pesos and keeps cents", () => {
    expect(formatPesos(850000)).toBe("$8,500");
    expect(formatPesos(850050)).toBe("$8,500.50");
  });
});

describe("parsePesosInput", () => {
  it("reads what the owner types", () => {
    expect(parsePesosInput("$8,500")).toBe(850000);
    expect(parsePesosInput("8500.5")).toBe(850050);
    expect(parsePesosInput("1,234,567")).toBe(123456700);
  });

  it("refuses what is not pesos", () => {
    expect(parsePesosInput("8500,50")).toBeNull();
    expect(parsePesosInput("")).toBeNull();
  });
});

describe("initials", () => {
  it("takes the first and the last word", () => {
    expect(initials("Jorge Ramírez")).toBe("JR");
    expect(initials("Ana Sofía Morales")).toBe("AM");
  });

  it("gives one letter for one word and ? for nothing", () => {
    expect(initials("Cher")).toBe("C");
    expect(initials("")).toBe("?");
  });
});
