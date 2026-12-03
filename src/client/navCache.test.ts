import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fetch, onPagesForgotten, registerNavRouter } from "./navCache";

const voidFetch = vi.hoisted(() => vi.fn());
vi.mock("void/client", () => ({ fetch: voidFetch }));

const flushAll = vi.fn();
registerNavRouter({ flushAll });

beforeEach(() => {
  flushAll.mockClear();
  voidFetch.mockReset();
});

describe("fetch", () => {
  it("データを変える要求の後は、先読みを捨てて知らせる", async () => {
    voidFetch.mockResolvedValue({ item: 1 });
    const forgotten = vi.fn();
    const stop = onPagesForgotten(forgotten);
    await expect(
      fetch("/api/g/[groupId]/items", {
        method: "POST",
        params: { groupId: "g" },
        body: { id: "i", name: "牛乳" },
      }),
    ).resolves.toEqual({ item: 1 });
    stop();
    expect(flushAll).toHaveBeenCalledTimes(1);
    expect(forgotten).toHaveBeenCalledTimes(1);
  });

  it("断られても捨てる(サーバーの状態は変わっていることがある)", async () => {
    voidFetch.mockRejectedValue(new Error("409"));
    await expect(
      fetch("/api/g/[groupId]/items/[itemId]", {
        method: "DELETE",
        params: { groupId: "g", itemId: "i" },
      }),
    ).rejects.toThrow("409");
    expect(flushAll).toHaveBeenCalledTimes(1);
  });

  it("読むだけの要求では捨てない", async () => {
    voidFetch.mockResolvedValue({});
    await fetch("/api/g/[groupId]/log", { params: { groupId: "g" }, query: { before: "" } });
    expect(flushAll).not.toHaveBeenCalled();
  });
});
