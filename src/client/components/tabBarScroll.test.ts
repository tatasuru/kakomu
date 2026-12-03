import { describe, expect, it } from "vite-plus/test";
import { nextTabBarScroll } from "./tabBarScroll";

// 上の端から順にスクロールした位置を渡す。
const run = (ys: Array<number>, maxY = 1000) =>
  ys.reduce((state, y) => nextTabBarScroll(state, y, maxY), { hidden: false, anchorY: 0 });

describe("nextTabBarScroll", () => {
  it("下へ 12px 動いたら隠す", () => {
    expect(run([40, 51]).hidden).toBe(false);
    expect(run([40, 52]).hidden).toBe(true);
  });

  it("隠した後、上へ 12px 動いたら出す", () => {
    expect(run([40, 200, 189]).hidden).toBe(true);
    expect(run([40, 200, 188]).hidden).toBe(false);
  });

  it("逆へ少し戻ってから同じ向きへ動いても、切り替えない", () => {
    expect(run([40, 200, 195, 205]).hidden).toBe(true);
    expect(run([40, 200, 150, 160]).hidden).toBe(false);
  });

  it("上の端の近くでは、隠していても出す", () => {
    expect(run([40, 200, 47]).hidden).toBe(false);
  });

  it("下の端まで来たら、隠していても出す", () => {
    expect(run([40, 200, 995], 1000).hidden).toBe(true);
    expect(run([40, 200, 996], 1000).hidden).toBe(false);
  });
});
