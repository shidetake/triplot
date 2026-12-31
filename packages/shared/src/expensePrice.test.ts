import { describe, expect, it } from "vitest";

import { isValidExpensePrice, parseExpensePrice } from "./expensePrice";

describe("parseExpensePrice", () => {
  it.each([
    ["0", 0],
    ["0.00", 0],
    ["9.56", 9.56],
    [" 1200 ", 1200],
  ])("%j は受け付ける", (raw, expected) => {
    expect(parseExpensePrice(raw)).toBe(expected);
  });

  it.each(["", " ", "-1", "-0.01", "abc", "12abc", "0円", "1,200", "NaN", "Infinity"])(
    "%j は受け付けない",
    (raw) => {
      expect(parseExpensePrice(raw)).toBeNull();
    },
  );
});

describe("isValidExpensePrice", () => {
  it("0 以上の数だけ", () => {
    expect(isValidExpensePrice(0)).toBe(true);
    expect(isValidExpensePrice(12.5)).toBe(true);
    expect(isValidExpensePrice(-1)).toBe(false);
    expect(isValidExpensePrice(NaN)).toBe(false);
    expect(isValidExpensePrice(Infinity)).toBe(false);
  });
});
