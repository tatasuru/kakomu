import { describe, expect, test } from "vite-plus/test";
import { parseItemInput } from "./parseItemInput";

describe("parseItemInput: 設計 §6.4 の表", () => {
  test.each([
    ["卵2パック", { name: "卵", quantity: 2, unit: "パック" }],
    ["牛乳 2", { name: "牛乳", quantity: 2 }],
    ["豚こま300g", { name: "豚こま", quantity: 300, unit: "g" }],
    ["豚こま 300ｇ", { name: "豚こま", quantity: 300, unit: "g" }],
    ["トマト×3", { name: "トマト", quantity: 3 }],
    ["トマトx3", { name: "トマト", quantity: 3 }],
    ["7up", { name: "7up" }],
    ["ティッシュ5箱", { name: "ティッシュ", quantity: 5, unit: "箱" }],
  ])("%s", (input, expected) => {
    expect(parseItemInput(input)).toEqual(expected);
  });
});

describe("parseItemInput: 単位でない語は名前に残る", () => {
  test.each([
    ["ビタミンC1000", "ビタミンC1000"],
    ["牛乳2", "牛乳2"],
    ["単3電池4こ", "単3電池4こ"],
    ["ポカリ 2リットル", "ポカリ 2リットル"],
    ["7up", "7up"],
  ])("%s は名前だけ", (input, name) => {
    expect(parseItemInput(input)).toEqual({ name });
  });

  test("名前の中の数字は残り、末尾の数と単位だけを読む", () => {
    expect(parseItemInput("単3電池 4個")).toEqual({ name: "単3電池", quantity: 4, unit: "個" });
  });

  test("数と単位だけで名前が無ければ、全体を名前にする", () => {
    expect(parseItemInput("300g")).toEqual({ name: "300g" });
  });
});

describe("parseItemInput: 区切りと表記の揺れ", () => {
  test.each([
    ["トマト ×3", { name: "トマト", quantity: 3 }],
    ["トマト　３", { name: "トマト", quantity: 3 }],
    ["トマト×3個", { name: "トマト", quantity: 3, unit: "個" }],
    ["卵 2 パック", { name: "卵", quantity: 2, unit: "パック" }],
    ["牛乳1.5L", { name: "牛乳", quantity: 1.5, unit: "L" }],
    ["鶏むね肉 1.2kg", { name: "鶏むね肉", quantity: 1, unit: "kg" }],
    ["  卵2パック  ", { name: "卵", quantity: 2, unit: "パック" }],
  ])("%s", (input, expected) => {
    expect(parseItemInput(input)).toEqual(expected);
  });

  test("英字に続く x は区切りにしない", () => {
    expect(parseItemInput("Box 3")).toEqual({ name: "Box", quantity: 3 });
  });

  test("名前は入力どおりの表記で返す", () => {
    expect(parseItemInput("ｷｬﾍﾞﾂ 2")).toEqual({ name: "ｷｬﾍﾞﾂ", quantity: 2 });
  });

  test("0 は数として読まない", () => {
    expect(parseItemInput("トマト×0")).toEqual({ name: "トマト×0" });
  });
});
