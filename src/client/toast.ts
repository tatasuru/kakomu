import { readonly, shallowRef } from "vue";

export type ToastAction = {
  label: string;
  run: () => void;
  /** 押したあとにフォーカスを置く先。描き直したあとに探す。無い・見つからなければ、トーストに入る前の場所(AppToast)。 */
  returnFocus?: () => HTMLElement | null;
};

/** 成功(チェック)か失敗(バツ)か。アイコンの形と色で見分ける(screen-rules §4)。 */
export type ToastTone = "success" | "error";

export type Toast = {
  id: number;
  tone: ToastTone;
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
/** 消えるのを止めているトーストの id(holdToast)。 */
let heldId: number | null = null;

export const toast = readonly(current);

/** 操作が通ったことを知らせる。取り消せる操作なら action に「取り消す」を渡す。返す id は updateToast に渡す。 */
export function showToast(message: string, action?: ToastAction): number {
  return show({ tone: "success", message, action });
}

/** 操作が失敗したことを知らせる。画面の状態は呼ぶ側が元に戻す。 */
export function showErrorToast(message: string): void {
  show({ tone: "error", message });
}

/**
 * 同じ知らせを言い換える(追加したあとに AI が売り場を決めたときなど)。
 * そのトーストがまだ出ていれば、id を変えずに文言だけ差し替え、出ている時間を数え直す。
 * id が同じなので、出し直しの動き(上から降りて上へ戻る)は起きず、リボンは1枚のまま入れ替わる。
 * すでに消えている・別のトーストに替わっているなら、新しいトーストとして出す。
 */
export function updateToast(id: number, message: string, action?: ToastAction): number {
  const shown = current.value;
  if (shown?.id !== id) {
    return showToast(message, action);
  }
  return put({ ...shown, message, action, durationMs: durationFor(action) });
}

// 取り消せるトーストは長く出す(screen-rules §4)。
const durationFor = (action?: ToastAction) => (action ? TOAST_MS.withAction : TOAST_MS.plain);

function show(next: { tone: ToastTone; message: string; action?: ToastAction }): number {
  lastId += 1;
  return put({ id: lastId, ...next, durationMs: durationFor(next.action) });
}

/** 出すトーストを1つに決め、消えるまでを数え直す。止めている間(holdToast)は数えない。 */
function put(next: Toast): number {
  clearTimeout(timer);
  current.value = next;
  if (heldId !== next.id) {
    heldId = null;
    timer = setTimeout(dismissToast, next.durationMs);
  }
  return next.id;
}

/**
 * 取り消せるトーストは、「取り消す」にフォーカスがある間とポインタが乗っている間は消さない(screen-rules §4)。
 * 離れたら、そこから改めて同じ時間(4秒)出す。取り消しの無いトーストは止めない。
 */
export function holdToast(id: number, held: boolean): void {
  const shown = current.value;
  if (shown?.id !== id || (held && !shown.action) || (heldId === id) === held) {
    return;
  }
  heldId = held ? id : null;
  clearTimeout(timer);
  if (!held) {
    timer = setTimeout(dismissToast, shown.durationMs);
  }
}

export function dismissToast(): void {
  clearTimeout(timer);
  heldId = null;
  current.value = null;
}

// 先に消してから実行する。取り消しの処理が新しいトーストを出しても、それを消さないため。
export function runToastAction(): void {
  const action = current.value?.action;
  dismissToast();
  action?.run();
}
