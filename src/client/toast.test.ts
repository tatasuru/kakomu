import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { dismissToast, runToastAction, showErrorToast, showToast, toast } from "./toast";

const undo = () => ({ label: "取り消す", run: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  dismissToast();
  vi.useRealTimers();
});

describe("showToast", () => {
  it("取り消しのないトーストは3秒で消える", () => {
    showToast("売り場を保存しました");
    vi.advanceTimersByTime(2999);
    expect(toast.value?.message).toBe("売り場を保存しました");
    vi.advanceTimersByTime(1);
    expect(toast.value).toBeNull();
  });

  it("取り消せるトーストは4秒で消える", () => {
    showToast("「牛乳」を購入済みにしました", undo());
    vi.advanceTimersByTime(3999);
    expect(toast.value?.message).toBe("「牛乳」を購入済みにしました");
    vi.advanceTimersByTime(1);
    expect(toast.value).toBeNull();
  });

  it("新しいトーストは前のものと入れ替わり、時間は新しいものから数え直す", () => {
    showToast("「牛乳」を購入済みにしました", undo());
    vi.advanceTimersByTime(3000);
    showToast("「卵」を購入済みにしました", undo());

    // 前のトーストの4秒が来ても、新しいトーストは残る。
    vi.advanceTimersByTime(1000);
    expect(toast.value?.message).toBe("「卵」を購入済みにしました");
    vi.advanceTimersByTime(2999);
    expect(toast.value?.message).toBe("「卵」を購入済みにしました");
    vi.advanceTimersByTime(1);
    expect(toast.value).toBeNull();
  });

  it("同じ文言を続けて出しても、別のトーストとして入れ替わる", () => {
    showToast("「牛乳」を購入済みにしました");
    const first = toast.value?.id;
    showToast("「牛乳」を購入済みにしました");
    expect(toast.value?.id).not.toBe(first);
  });
});

describe("runToastAction", () => {
  it("取り消しを1回だけ実行して、トーストを消す", () => {
    const action = undo();
    showToast("「牛乳」を購入済みにしました", action);
    runToastAction();
    runToastAction();
    expect(action.run).toHaveBeenCalledTimes(1);
    expect(toast.value).toBeNull();
  });

  it("取り消しの処理が出したトーストは消さない", () => {
    showToast("「牛乳」を購入済みにしました", {
      label: "取り消す",
      run: () => showToast("「牛乳」を買うものに戻しました"),
    });
    runToastAction();
    expect(toast.value?.message).toBe("「牛乳」を買うものに戻しました");
    vi.advanceTimersByTime(3000);
    expect(toast.value).toBeNull();
  });
});

describe("成功と失敗の見分け", () => {
  it("showToast は成功、showErrorToast は失敗として出す", () => {
    showToast("売り場を保存しました");
    expect(toast.value?.tone).toBe("success");
    showErrorToast("保存できませんでした");
    expect(toast.value).toMatchObject({ tone: "error", message: "保存できませんでした" });
  });

  it("失敗のトーストも3秒で消える", () => {
    showErrorToast("保存できませんでした");
    vi.advanceTimersByTime(3000);
    expect(toast.value).toBeNull();
  });
});
