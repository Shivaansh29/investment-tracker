import { describe, expect, it } from "vitest";
import { addDays, parseIndianDate, parseIndianNumber, todayInIndia } from "./parse";

describe("parseIndianNumber", () => {
  it("reads plain, Indian-grouped and international-grouped numbers", () => {
    expect(parseIndianNumber("1450")).toBe(1450);
    expect(parseIndianNumber("1,00,000")).toBe(100000);
    expect(parseIndianNumber("12,34,567.89")).toBe(1234567.89);
    expect(parseIndianNumber("100,000.5")).toBe(100000.5);
    expect(parseIndianNumber(".5")).toBe(0.5);
  });

  it("drops currency marks", () => {
    expect(parseIndianNumber("₹1,450")).toBe(1450);
    expect(parseIndianNumber("Rs. 2,450.50")).toBe(2450.5);
    expect(parseIndianNumber("INR 99")).toBe(99);
    expect(parseIndianNumber("Rs 500/-")).toBe(500);
  });

  it("understands lakh, crore and thousand", () => {
    expect(parseIndianNumber("1.5 lakh")).toBe(150000);
    expect(parseIndianNumber("2L")).toBe(200000);
    expect(parseIndianNumber("2 cr")).toBe(20000000);
    expect(parseIndianNumber("15k")).toBe(15000);
  });

  it("treats parentheses and minus as negative", () => {
    expect(parseIndianNumber("(1,234.50)")).toBe(-1234.5);
    expect(parseIndianNumber("-20")).toBe(-20);
  });

  it("rejects anything it can't be sure of", () => {
    expect(parseIndianNumber("")).toBeNull();
    expect(parseIndianNumber("abc")).toBeNull();
    expect(parseIndianNumber("1,2,3")).toBeNull();
    expect(parseIndianNumber("12 apples")).toBeNull();
    expect(parseIndianNumber("1.2.3")).toBeNull();
  });
});

describe("parseIndianDate", () => {
  const today = "2026-11-23";

  it("reads day-first dates in many spellings", () => {
    expect(parseIndianDate("15 November 2026", today)).toBe("2026-11-15");
    expect(parseIndianDate("15th Nov 2026", today)).toBe("2026-11-15");
    expect(parseIndianDate("15-Nov-2024", today)).toBe("2024-11-15");
    expect(parseIndianDate("15-Nov-24", today)).toBe("2024-11-15");
    expect(parseIndianDate("05/04/2025", today)).toBe("2025-04-05");
    expect(parseIndianDate("5.4.2025", today)).toBe("2025-04-05");
    expect(parseIndianDate("2025-04-05", today)).toBe("2025-04-05");
    expect(parseIndianDate("Sept 30, 2025", today)).toBe("2025-09-30");
  });

  it("anchors today and yesterday to the given date", () => {
    expect(parseIndianDate("today", today)).toBe("2026-11-23");
    expect(parseIndianDate("Yesterday", today)).toBe("2026-11-22");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("rejects impossible or unclear dates", () => {
    expect(parseIndianDate("31/02/2025", today)).toBeNull();
    expect(parseIndianDate("13/13/2025", today)).toBeNull();
    expect(parseIndianDate("last month", today)).toBeNull();
    expect(parseIndianDate("2025", today)).toBeNull();
  });
});

describe("todayInIndia", () => {
  it("uses Indian time, not the server's", () => {
    // 20:00 UTC on 22 Nov is already 23 Nov in India (UTC+5:30)
    expect(todayInIndia(new Date("2026-11-22T20:00:00Z"))).toBe("2026-11-23");
  });
});
