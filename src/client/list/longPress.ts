import { onBeforeUnmount } from "vue";

/** 長押しとみなすまでの時間。iOS の標準の長押し(おおよそ 0.5 秒)に合わせる。 */
export const LONG_PRESS_MS = 500;
/** 指がこれより動いたら、スクロールとみなして長押しをやめる。 */
const MOVE_TOLERANCE_PX = 10;

/**
 * タッチの長押しを見分ける。長押しになったら onLongPress を呼び、その直後のクリックを止める。
 * マウスは対象にしない(PC は「選ぶ」ボタンを使う)。キーボードと読み上げも「選ぶ」ボタンから入る。
 * enabled が false の間は何もしない(クリックも止めない)。
 */
export function useLongPress(enabled: () => boolean, onLongPress: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | null = null;
  let fired = false;
  let touch = false;

  const cancel = () => {
    clearTimeout(timer);
    start = null;
  };
  onBeforeUnmount(cancel);

  return {
    onPointerdown(event: PointerEvent) {
      fired = false;
      touch = event.pointerType === "touch" && enabled();
      if (!touch) {
        return;
      }
      start = { x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        fired = true;
        start = null;
        // 長押しが効いたことを指に返す。iOS の Safari には無いので、あれば使う。
        navigator.vibrate?.(10);
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointermove(event: PointerEvent) {
      if (
        start &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE_PX
      ) {
        cancel();
      }
    },
    onPointerup: cancel,
    onPointercancel: cancel,
    /** Android は長押しでメニューを開こうとするので、タッチのときは止める。マウスの右クリックは止めない。 */
    onContextmenu(event: Event) {
      if (touch) {
        event.preventDefault();
      }
    },
    /** 長押しの後に来るクリックなら true。呼ぶ側はそのクリックを無視する。 */
    consumeClick(): boolean {
      const was = fired;
      fired = false;
      return was;
    },
  };
}
