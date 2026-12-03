import { describe, expect, it } from "vite-plus/test";
import { COMPACT_SCALE, canCollapse, collapsedShift, nextCollapsed } from "./headerCollapse";

describe("nextCollapsed", () => {
  it("広がっているとき、47px では縮まない", () => {
    expect(nextCollapsed(false, 47)).toBe(false);
  });

  it("広がっているとき、48px で縮む", () => {
    expect(nextCollapsed(false, 48)).toBe(true);
  });

  it("縮んだ後は、9px まで戻しても縮んだまま", () => {
    expect(nextCollapsed(true, 9)).toBe(true);
  });

  it("縮んだ後は、8px でも縮んだまま(8px 未満で戻る)", () => {
    expect(nextCollapsed(true, 8)).toBe(true);
  });

  it("縮んだ後に 7px まで戻すと広がる", () => {
    expect(nextCollapsed(true, 7)).toBe(false);
  });
});

describe("canCollapse", () => {
  it("縮んだ分だけスクロールできるページは縮める", () => {
    expect(canCollapse(234, 234)).toBe(true);
  });

  it("縮んだ分よりスクロールできない短いページは縮めない(縮んだ帯の下に空きが残るため)", () => {
    expect(canCollapse(64, 234)).toBe(false);
  });
});

describe("collapsedShift", () => {
  // 360px 幅の実測に近い値。英字 64px × 0.95、和文 15px × 1.5、間 4px。
  const bandTitle = { top: 56, height: 60.8 };
  const title = { top: 120.8, height: 22.5 };
  const compactBandTitle = bandTitle.height * COMPACT_SCALE;

  it("英字は帯の上端から 12px の位置へ、和文はその下へ同じ間を空けて動く", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null });
    expect(bandTitle.top + shift.bandTitle).toBe(12);
    expect(title.top + shift.title).toBeCloseTo(12 + compactBandTitle + 4);
    expect(shift.x).toBe(0);
  });

  it("帯の下端は、和文の下から 12px の位置に来る", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null });
    expect(220 + shift.band).toBeCloseTo(title.top + shift.title + title.height + 12);
  });

  it("だんごのマークをそろえる高さは、縮んだ見出しの2行の縦の中央", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null });
    const top = bandTitle.top + shift.bandTitle;
    const bottom = title.top + shift.title + title.height;
    expect(shift.middle).toBeCloseTo((top + bottom) / 2);
  });

  it("戻るボタンがあると、見出しは右へずれ、戻るボタンは見出しの2行の縦の中央に来る", () => {
    const back = { top: 56, height: 44 };
    const shifted = { top: 116, height: 60.8 };
    const below = { top: 180.8, height: 22.5 };
    const shift = collapsedShift({ height: 280, bandTitle: shifted, title: below, back });
    const titlesHeight = compactBandTitle + 4 + below.height;
    expect(shift.x).toBe(44 + 12);
    expect(back.top + shift.back + back.height / 2).toBeCloseTo(12 + titlesHeight / 2);
    expect(shifted.top + shift.bandTitle).toBe(12);
  });
});
