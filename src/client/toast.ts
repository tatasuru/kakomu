import { readonly, shallowRef } from "vue";

export type ToastAction = { label: string; run: () => void };

export type Toast = {
  id: number;
  message: string;
  action?: ToastAction;
  durationMs: number;
};

// 取り消せるトーストは4秒、それ以外は3秒(docs/guidelines/screen-rules.md §4)。
export const TOAST_MS = { withAction: 4000, plain: 3000 } as const;

// トーストは画面に1つだけ。新しいものが来たら前のものと入れ替える。
const current = shallowRef<Toast | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let lastId = 0;

export const toast = readonly(current);

export function showToast(message: string, action?: ToastAction): void {
  const durationMs = action ? TOAST_MS.withAction : TOAST_MS.plain;
  clearTimeout(timer);
  lastId += 1;
  current.value = { id: lastId, message, action, durationMs };
  timer = setTimeout(dismissToast, durationMs);
}

export function dismissToast(): void {
  clearTimeout(timer);
  current.value = null;
}

// 先に消してから実行する。取り消しの処理が新しいトーストを出しても、それを消さないため。
export function runToastAction(): void {
  const action = current.value?.action;
  dismissToast();
  action?.run();
}
