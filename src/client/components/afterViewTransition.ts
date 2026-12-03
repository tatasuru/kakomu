export const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

function viewTransitionAnimations() {
  return document.getAnimations().filter((animation) => {
    const effect = animation.effect;
    return (
      effect !== null &&
      "pseudoElement" in effect &&
      typeof effect.pseudoElement === "string" &&
      effect.pseudoElement.startsWith("::view-transition")
    );
  });
}

/**
 * 画面の切り替え(View Transitions)のアニメーションが終わるまで待つ。切り替えの最中に呼ばれても、
 * アニメーションが始まるのは次の描画からなので、2回描画を待ってから探す。切り替えが続けて起きる
 * (読み込み中の画面の後に本当の画面へ替わる)こともあるので、切り替えが無くなるまで繰り返す。
 * finished は最後の描画の前に解決し、片付けはその後に来るので、また描画を待ってから探し直す。
 */
export async function afterViewTransition(remaining = 5): Promise<void> {
  await nextFrame();
  await nextFrame();
  const animations = viewTransitionAnimations();
  if (animations.length === 0 || remaining === 0) {
    return;
  }
  await Promise.allSettled(animations.map((animation) => animation.finished));
  return afterViewTransition(remaining - 1);
}
