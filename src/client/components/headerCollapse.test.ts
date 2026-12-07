import { describe, expect, it } from "vite-plus/test";
import {
  COMPACT_SCALE,
  canCollapse,
  collapseProgress,
  collapseTail,
  collapsedShift,
  compactTitleWidth,
} from "./headerCollapse";

describe("collapseProgress", () => {
  it("上端では 0、縮む量の半分で 0.5、縮む量で 1", () => {
    expect(collapseProgress(0, 200)).toBe(0);
    expect(collapseProgress(100, 200)).toBe(0.5);
    expect(collapseProgress(200, 200)).toBe(1);
  });

  it("縮む量より先や、上へ引っ張った分は 0〜1 に収める", () => {
    expect(collapseProgress(500, 200)).toBe(1);
    expect(collapseProgress(-20, 200)).toBe(0);
  });

  it("寸法をまだ測っていない(縮む量が 0)ときは広がったまま", () => {
    expect(collapseProgress(100, 0)).toBe(0);
  });
});

describe("canCollapse", () => {
  it("縮む量だけスクロールできるページは縮める", () => {
    expect(canCollapse(234, 234)).toBe(true);
  });

  it("縮む量よりスクロールできない短いページは縮めない(途中まで縮んで止まるため)", () => {
    expect(canCollapse(64, 234)).toBe(false);
  });

  it("寸法をまだ測っていない(縮む量が 0)ときは縮めない", () => {
    expect(canCollapse(500, 0)).toBe(false);
  });
});

describe("collapseTail", () => {
  it("少しスクロールできるが縮む量に届かないページには、足りない分を足す", () => {
    // SP(390px)のグループをつくる の実測に近い値。
    expect(collapseTail(166, 249.3)).toBe(84);
    expect(canCollapse(166 + collapseTail(166, 249.3), 249.3)).toBe(true);
  });

  it("縮む量だけスクロールできるページには足さない", () => {
    expect(collapseTail(300, 249.3)).toBe(0);
  });

  it("画面に収まってスクロールしないページには足さない(帯は広がったまま)", () => {
    expect(collapseTail(0, 249.3)).toBe(0);
  });
});

describe("collapsedShift", () => {
  // 360px 幅の実測に近い値。英字 64px × 0.95、和文 15px × 1.5、間 4px。
  const bandTitle = { top: 56, height: 60.8 };
  const title = { top: 120.8, height: 22.5 };
  const compactBandTitle = bandTitle.height * COMPACT_SCALE;

  it("英字は帯の上端から 12px の位置へ、和文はその下へ同じ間を空けて動く", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null, avatar: null });
    expect(bandTitle.top + shift.bandTitle).toBe(12);
    expect(title.top + shift.title).toBeCloseTo(12 + compactBandTitle + 4);
    expect(shift.x).toBe(0);
  });

  it("帯の下端は、和文の下から 12px の位置に来る", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null, avatar: null });
    expect(220 + shift.band).toBeCloseTo(title.top + shift.title + title.height + 12);
  });

  it("だんごのマークをそろえる高さは、縮んだ見出しの2行の縦の中央", () => {
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null, avatar: null });
    const top = bandTitle.top + shift.bandTitle;
    const bottom = title.top + shift.title + title.height;
    expect(shift.middle).toBeCloseTo((top + bottom) / 2);
  });

  it("アバターは、縮んだ見出しの2行の縦の中央に来る", () => {
    const avatar = { top: 6, height: 44 };
    const shift = collapsedShift({ height: 220, bandTitle, title, back: null, avatar });
    expect(avatar.top + shift.avatar + avatar.height / 2).toBeCloseTo(shift.middle);
  });

  it("戻るボタンがあると、見出しは右へずれ、戻るボタンは見出しの2行の縦の中央に来る", () => {
    const back = { top: 56, height: 44 };
    const shifted = { top: 116, height: 60.8 };
    const below = { top: 180.8, height: 22.5 };
    const shift = collapsedShift({
      height: 280,
      bandTitle: shifted,
      title: below,
      back,
      avatar: null,
    });
    const titlesHeight = compactBandTitle + 4 + below.height;
    expect(shift.x).toBe(44 + 12);
    expect(back.top + shift.back + back.height / 2).toBeCloseTo(12 + titlesHeight / 2);
    expect(shifted.top + shift.bandTitle).toBe(12);
  });
});

describe("compactTitleWidth", () => {
  it("左右の余白・戻るボタン・右端のアバターとその手前の空きを除く", () => {
    expect(compactTitleWidth(393, 56, 44)).toBe(393 - 32 - 56 - 44 - 12);
  });

  it("右端に何も出さない(幅が 0)ときは右の端まで使う", () => {
    expect(compactTitleWidth(1000, 56, 0)).toBe(1000 - 32 - 56);
  });
});
