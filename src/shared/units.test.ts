import { describe, expect, it, test } from "vite-plus/test";
import { QUANTITY_MAX, parseUnit, stepQuantity } from "./units";

describe("stepQuantity", () => {
  test.each([
    ["個", 2, 3, 1],
    ["パック", 1, 2, null],
    ["", 1, 2, null],
    ["g", 300, 400, 200],
    ["ml", 500, 600, 400],
    ["kg", 1, 1.5, 0.5],
    ["L", 1.5, 2, 1],
  ] as const)("%s は %d から増やすと %d、減らすと %s", (unit, from, up, down) => {
    expect(stepQuantity(from, unit, 1)).toBe(up);
    expect(stepQuantity(from, unit, -1)).toBe(down);
  });

  test.each([
    ["個", 1],
    ["g", 100],
    ["g", 50],
    ["kg", 0.5],
  ] as const)("%s の %d から減らすと0以下になるので null", (unit, from) => {
    expect(stepQuantity(from, unit, -1)).toBeNull();
  });

  it("上限を超えて増えない", () => {
    expect(stepQuantity(QUANTITY_MAX, "個", 1)).toBe(QUANTITY_MAX);
    expect(stepQuantity(QUANTITY_MAX - 50, "g", 1)).toBe(QUANTITY_MAX);
  });
});

describe("parseUnit", () => {
  test.each([
    ["パック", "パック"],
    ["ﾊﾟｯｸ", "パック"],
    ["ｇ", "g"],
    ["G", "g"],
    ["mL", "ml"],
    ["ＫＧ", "kg"],
    ["l", "L"],
    ["ℓ", "L"],
  ])("%s は %s", (input, unit) => {
    expect(parseUnit(input)).toBe(unit);
  });

  test.each(["up", "", "こ", "グラム"])("%s は単位ではない", (input) => {
    expect(parseUnit(input)).toBeNull();
  });
});
