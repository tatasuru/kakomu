import type { ToastAction } from "../toast";
import type { StoreGroup } from "./model";
import type { Undo } from "./state";

/**
 * 品目の行の中のボタンを、品目の id で探す(買うもの・購入済みのどちらの行も data-item-id を持つ)。
 * 行は移す・取り消すと描き直されて別の要素になるので、フォーカスを戻すときは要素を覚えず、そのつど探す。
 * 移した直後は、同じ品目の行が消えていく行(inert)と移った先の行の2つあるので、消えていく方は数えない。
 */
export function rowControl(itemId: string, selector: string): HTMLElement | null {
  for (const row of document.querySelectorAll(`[data-item-id="${CSS.escape(itemId)}"]`)) {
    if (!row.closest("[inert]")) {
      return row.querySelector<HTMLElement>(selector);
    }
  }
  return null;
}

/**
 * 「…」のメニュー・シートを閉じたあとの戻り先。品目の行の「…」。移した行は描き直されるので、id で探し直す。
 * 行が無い(リストが空になった・ほかの人が消した)ときは「買うもの」のタブ。
 */
export function menuReturnTarget(itemId: string | null): HTMLElement | null {
  return (itemId && rowControl(itemId, "[aria-haspopup]")) || document.getElementById("to-buy-tab");
}

/** 品目を消したら、その位置に繰り上がる行(最後の行なら1つ上の行)。並びは画面と同じ、売り場の順・売り場の中の順。 */
export function nextRowId(groups: ReadonlyArray<StoreGroup>, itemId: string): string | null {
  const ids = groups.flatMap((group) => group.items.map((item) => item.id));
  const index = ids.indexOf(itemId);
  if (index === -1) {
    return null;
  }
  return ids[index + 1] ?? ids[index - 1] ?? null;
}

/**
 * 品目の操作のトーストの「取り消す」。取り消したら、戻った行の最初のボタンにフォーカスを置く。
 * 行が残らない取り消し(足した行を消す)は rowId を null にし、トーストに入る前の場所へ戻す(AppToast)。
 */
export function undoAction(undo: Undo | undefined, rowId: string | null): ToastAction | undefined {
  return (
    undo && {
      label: "取り消す",
      run: undo,
      returnFocus: () => (rowId ? rowControl(rowId, "button") : null),
    }
  );
}
