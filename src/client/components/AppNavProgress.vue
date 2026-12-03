<script setup lang="ts">
import { useNavigation } from "@void/vue";
import { onBeforeUnmount, ref, watch } from "vue";

// ページを移る間、画面の上端に細いバーを出す(screen-rules §2)。Nuxt の <NuxtLoadingIndicator> と同じ考え方。
// 出すのは別のページ(パスかクエリが違う URL)へ移るときだけ。router.refresh() は同じ URL を読み直すだけで、
// 料理の生成待ちやリストの更新で裏で呼ぶので、出すと何もしていないのにバーが走って見える。
// 先読み済みのページはすぐ出るので、SHOW_DELAY_MS より早く終わればバーは出さない。

/** これより早く終わる遷移ではバーを出さない。 */
const SHOW_DELAY_MS = 200;
/** バーを進める間隔。残りの何割かずつ進め、終わるまでは 90% の手前で止まる。 */
const TICK_MS = 100;
const TICK_RATE = 0.1;
const MAX_BEFORE_DONE = 0.9;
/** 100% まで伸ばしてから消し終えるまで。下の CSS の transition と合わせる。 */
const FINISH_MS = 400;

const navigation = useNavigation();
const phase = ref<"idle" | "running" | "finishing">("idle");
const progress = ref(0);

let showTimer: ReturnType<typeof setTimeout> | undefined;
let tickTimer: ReturnType<typeof setInterval> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function isPageChange(): boolean {
  const to = navigation.location;
  if (navigation.state !== "loading" || !to) {
    return false;
  }
  return to.pathname + to.search !== window.location.pathname + window.location.search;
}

function start() {
  clearTimeout(hideTimer);
  if (phase.value === "running" || showTimer !== undefined) {
    return;
  }
  if (phase.value === "finishing") {
    // 消えかけのバーに次の遷移が来たら、初めから出し直す。
    phase.value = "idle";
    progress.value = 0;
  }
  showTimer = setTimeout(() => {
    showTimer = undefined;
    phase.value = "running";
    progress.value = 0.1;
    tickTimer = setInterval(() => {
      progress.value += (MAX_BEFORE_DONE - progress.value) * TICK_RATE;
    }, TICK_MS);
  }, SHOW_DELAY_MS);
}

function finish() {
  clearTimeout(showTimer);
  showTimer = undefined;
  clearInterval(tickTimer);
  if (phase.value !== "running") {
    return;
  }
  phase.value = "finishing";
  progress.value = 1;
  hideTimer = setTimeout(() => {
    phase.value = "idle";
    progress.value = 0;
  }, FINISH_MS);
}

watch(
  () => [navigation.state, navigation.location?.href],
  () => (isPageChange() ? start() : finish()),
);

onBeforeUnmount(() => {
  clearTimeout(showTimer);
  clearInterval(tickTimer);
  clearTimeout(hideTimer);
});
</script>

<!-- 色はブランドの5色を 16px ずつ並べた縞(黒と白は使わない。ユーザーの判断、2026-12-04)。帯は pink・orange・turquoise・
     sky・navy の5色あり、1色だと同じ色の帯の画面で消えるので、どの帯の上でも4色は見えるようにした。
     縞が縮まないよう、伸ばすのは scaleX ではなく clip-path で右を隠す。読み上げには出さない(Link が aria-current で知らせる)。prefers-reduced-motion のときは app.css が transition を
     止めるので、伸びずに段で進む。 -->
<template>
  <div
    aria-hidden="true"
    class="nav-progress pointer-events-none fixed inset-x-0 top-inset-top z-30 h-[3px]"
    :class="{
      'opacity-0': phase === 'idle',
      'transition-[clip-path] duration-200 ease-out': phase === 'running',
      'opacity-0 transition-[clip-path,opacity] duration-200 [transition-delay:0ms,200ms]':
        phase === 'finishing',
    }"
    :style="{ clipPath: `inset(0 ${(1 - progress) * 100}% 0 0)` }"
  />
</template>

<style scoped>
.nav-progress {
  background: repeating-linear-gradient(
    90deg,
    var(--color-pink) 0 16px,
    var(--color-orange) 16px 32px,
    var(--color-turquoise) 32px 48px,
    var(--color-sky) 48px 64px,
    var(--color-navy) 64px 80px
  );
}
</style>
