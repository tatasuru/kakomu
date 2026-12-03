import { describe, expect, it } from "vite-plus/test";
import { STORE_KIND_NAMES, STORE_KINDS, storeKindOfName } from "./stores";

describe("storeKindOfName", () => {
  it.each(STORE_KINDS)("初期の売り場の名前から %s を返す", (kind) => {
    expect(storeKindOfName(STORE_KIND_NAMES[kind])).toBe(kind);
  });

  it.each(["八百屋", "スーパーA", "すーぱー", "ｽｰﾊﾟｰ"])("%s は初期の売り場ではない", (name) => {
    expect(storeKindOfName(name)).toBeNull();
  });
});
