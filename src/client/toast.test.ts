import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  dismissToast,
  runToastAction,
  showErrorToast,
  showToast,
  toast,
  updateToast,
} from "./toast";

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

describe("updateToast", () => {
  it("出ているトーストは、id を変えずに文言だけ差し替える", () => {
    const first = showToast("「マスキングテープ」をその他に追加しました", undo());
    const id = updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア", undo());

    // id が同じなら、画面はリボンを出し直さない(AppToast の key が id)。
    expect(id).toBe(first);
    expect(toast.value).toMatchObject({
      id: first,
      tone: "success",
      message: "「マスキングテープ」はAIが判定:ドラッグストア",
    });
  });

  it("差し替えたら、消えるまでの時間を数え直す", () => {
    const first = showToast("「マスキングテープ」をその他に追加しました", undo());
    vi.advanceTimersByTime(3000);
    updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア", undo());

    // 先に出したトーストの4秒が来ても残り、差し替えた時から4秒出る。
    vi.advanceTimersByTime(3999);
    expect(toast.value?.message).toBe("「マスキングテープ」はAIが判定:ドラッグストア");
    vi.advanceTimersByTime(1);
    expect(toast.value).toBeNull();
  });

  it("取り消しを外すと、出る時間は3秒に戻る", () => {
    const first = showToast("「マスキングテープ」をその他に追加しました", undo());
    updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア");

    expect(toast.value?.action).toBeUndefined();
    vi.advanceTimersByTime(3000);
    expect(toast.value).toBeNull();
  });

  it("もう消えていたら、新しいトーストとして出す", () => {
    const first = showToast("「マスキングテープ」をその他に追加しました", undo());
    vi.advanceTimersByTime(4000);
    const id = updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア", undo());

    expect(id).not.toBe(first);
    expect(toast.value).toMatchObject({
      id,
      message: "「マスキングテープ」はAIが判定:ドラッグストア",
    });
  });

  it("別のトーストに替わっていたら、そちらを言い換えず、新しいトーストとして出す", () => {
    const first = showToast("「マスキングテープ」をその他に追加しました", undo());
    const second = showToast("「牛乳」を購入済みにしました", undo());
    const id = updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア", undo());

    expect(id).not.toBe(first);
    expect(id).not.toBe(second);
    expect(toast.value?.message).toBe("「マスキングテープ」はAIが判定:ドラッグストア");
  });

  it("差し替えても「取り消す」は押せる", () => {
    const action = undo();
    const first = showToast("「マスキングテープ」をその他に追加しました", action);
    updateToast(first, "「マスキングテープ」はAIが判定:ドラッグストア", action);
    runToastAction();

    expect(action.run).toHaveBeenCalledTimes(1);
    expect(toast.value).toBeNull();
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
