import { describe, expect, test } from "vite-plus/test";
import { isKeyboardOpen, nextKeyboardInset } from "./keyboardInset";

describe("nextKeyboardInset", () => {
  test("画面の下端(キーボードの裏)にある入力欄は、キーボードの上端まで上げる", () => {
    // 画面 760、見えている範囲の下端 400。入力欄は量 0 で画面の下端にある。
    expect(nextKeyboardInset(0, 760, 400)).toBe(360);
  });

  test("すでに見えている範囲の下端にある入力欄は、上げない", () => {
    expect(nextKeyboardInset(0, 400, 400)).toBe(0);
  });

  test("上がりすぎた入力欄は、見えている範囲の下端まで戻す", () => {
    // 2回目の入力で、量 360 のせいで入力欄の下端が 40 まで上がった。
    expect(nextKeyboardInset(360, 40, 400)).toBe(0);
  });

  test("0 より下げない", () => {
    expect(nextKeyboardInset(0, 300, 400)).toBe(0);
  });
});

describe("isKeyboardOpen", () => {
  test("見えている範囲がキーボードほど縮んだら、出たとみなす", () => {
    expect(isKeyboardOpen(760, 400)).toBe(true);
  });

  test("フォーカスが入っただけで縮んでいなければ、出ていない", () => {
    expect(isKeyboardOpen(760, 760)).toBe(false);
  });

  test("下のツールバーが畳まれる・開く程度の差では、出たとみなさない", () => {
    expect(isKeyboardOpen(710, 760)).toBe(false);
    expect(isKeyboardOpen(760, 710)).toBe(false);
  });
});
