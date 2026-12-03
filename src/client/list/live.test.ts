import { describe, expect, it } from "vite-plus/test";
import { othersItems } from "./live";
import { item } from "./testItems";

describe("othersItems", () => {
  const items = [item({ id: "milk" })];

  it("自分の画面の操作の通知は無視する(返事で反映済み)", () => {
    expect(othersItems({ type: "items", items, clientId: "me" }, "me")).toBeNull();
  });

  it("ほかの画面の通知と、画面の id の無い操作の通知は当てる", () => {
    expect(othersItems({ type: "items", items, clientId: "other-tab" }, "me")).toBe(items);
    expect(othersItems({ type: "items", items, clientId: null }, "me")).toBe(items);
  });
});
