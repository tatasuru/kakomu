import { describe, expect, it, test } from "vite-plus/test";
import { dictionaryEntry, nameKey } from "./normalize";

describe("nameKey: 表記の違いをそろえる", () => {
  test.each([
    ["全角と半角のカタカナ", "ｷﾞｭｳﾆｭｳﾊﾟｯｸ", "ギュウニュウパック"],
    ["全角と半角の数字", "単３電池", "単3電池"],
    ["カタカナとひらがな", "ヨーグルト", "よーぐると"],
    ["空白(全角を含む)", "低脂肪　乳", " 低脂肪乳 "],
    ["英字の大小と全角", "ＬＥＤライト", "led ライト"],
  ])("%s がそろう", (_, a, b) => {
    expect(nameKey(a)).toBe(nameKey(b));
  });

  test("辞書に無い品目は、そろえた文字列がキーになる", () => {
    expect(nameKey("ｷﾞｭｳﾆｭｳﾊﾟｯｸ")).toBe("ぎゅうにゅうぱっく");
    expect(nameKey(" Ｌｅｄ ライト")).toBe("ledらいと");
  });
});

describe("nameKey: 辞書の見出しに置き換える", () => {
  it("「牛乳」と「ぎゅうにゅう」は同じ", () => {
    expect(nameKey("ぎゅうにゅう")).toBe(nameKey("牛乳"));
    expect(nameKey("ギュウニュウ")).toBe(nameKey("牛乳"));
  });

  it("「牛乳」と「低脂肪乳」は別", () => {
    expect(nameKey("低脂肪乳")).not.toBe(nameKey("牛乳"));
  });

  test.each([
    ["たまご", "卵"],
    ["玉子", "卵"],
    ["タマネギ", "玉ねぎ"],
    ["ﾄﾏﾄ", "トマト"],
    ["豚こま切れ", "豚こま"],
    ["長ネギ", "ねぎ"],
  ])("%s は %s と同じ", (form, name) => {
    expect(nameKey(form)).toBe(nameKey(name));
  });

  it("辞書に無い漢字の品目は、ひらがなで打つと別になる(設計 §6.2 で受け入れたこと)", () => {
    expect(nameKey("ていしぼうにゅう")).not.toBe(nameKey("低脂肪乳"));
  });
});

describe("dictionaryEntry", () => {
  it("nameKey から辞書の1品を引く。別の書き方も同じ品になる", () => {
    expect(dictionaryEntry(nameKey("ミルク"))?.name).toBe("牛乳");
  });

  it("辞書に無い品目は undefined", () => {
    expect(dictionaryEntry(nameKey("低脂肪乳"))).toBeUndefined();
  });
});
