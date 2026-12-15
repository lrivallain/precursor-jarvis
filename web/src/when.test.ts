import { describe, expect, it } from "vitest";
import { whenLabel } from "./when";

describe("whenLabel", () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const iso = (d: Date) => d.toISOString();

  it("counts minutes within the hour", () => {
    expect(whenLabel(iso(new Date(2026, 11, 15, 9, 59, 40)), now)).toBe("à l'instant");
    expect(whenLabel(iso(new Date(2026, 11, 15, 9, 55)), now)).toBe("il y a 5 min");
  });

  it("names today and yesterday, dates before", () => {
    expect(whenLabel(iso(new Date(2026, 11, 15, 7, 30)), now)).toBe("aujourd'hui 07:30");
    expect(whenLabel(iso(new Date(2026, 11, 14, 18, 4)), now)).toBe("hier 18:04");
    expect(whenLabel(iso(new Date(2026, 11, 12, 9, 30)), now)).toBe("12/12 09:30");
  });

  it("reads a naive server time as UTC", () => {
    const at = new Date(2026, 11, 15, 9, 55);
    expect(whenLabel(at.toISOString().replace("Z", ""), now)).toBe("il y a 5 min");
  });
});
