<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { holdToast, runToastAction, toast } from "../toast";
import AppIcon from "./AppIcon.vue";

// 「取り消す」(screen-rules §4)。トーストは DOM の最後にあり、Tab で順にたどると4秒のうちに着かない。
// そこで取り消せるトーストが出ている間は、次の Tab を「取り消す」へ回す(トーストごとに1回。body からは回さない)。
// 「取り消す」で Tab を押すと来た場所へ戻ってその次へ進み、Shift+Tab なら来た場所へ戻る。
// 「取り消す」にフォーカスがある間とポインタが乗っている間は、トーストを消さない(holdToast)。
const action = useTemplateRef<HTMLButtonElement>("action");
/** 「取り消す」へ来る前にフォーカスがあった要素。抜けるときと、取り消したあとに戻る先。 */
let cameFrom: HTMLElement | null = null;
/** 次の Tab を「取り消す」へ回したトーストの id。 */
let offeredId: number | null = null;
const hovered = ref(false);
const focused = ref(false);

watch(
  () => toast.value?.id,
  () => {
    hovered.value = false;
    focused.value = false;
  },
);
watch([hovered, focused], ([isHovered, isFocused]) => {
  if (toast.value) {
    holdToast(toast.value.id, isHovered || isFocused);
  }
});

function onFocusin(event: FocusEvent) {
  focused.value = true;
  const ribbon = event.currentTarget as HTMLElement;
  if (!ribbon.contains(event.relatedTarget as Node | null)) {
    cameFrom = event.relatedTarget as HTMLElement | null;
  }
}

function onFocusout(event: FocusEvent) {
  const ribbon = event.currentTarget as HTMLElement;
  if (!ribbon.contains(event.relatedTarget as Node | null)) {
    focused.value = false;
  }
}

function onKeydown(event: KeyboardEvent) {
  const button = action.value;
  const shown = toast.value;
  if (event.key !== "Tab" || event.defaultPrevented || event.isComposing || !button || !shown) {
    return;
  }
  if (document.activeElement === button) {
    // 来た場所へ戻す。Tab は止めないので、ブラウザがそこから次へ進める。
    if (cameFrom?.isConnected) {
      cameFrom.focus();
      if (event.shiftKey) {
        event.preventDefault();
      }
    }
    return;
  }
  // フォーカスが body にあるとき(行を買って行が消えた後など)は回さない。ブラウザは消えた行の位置から
  // 次へ進めるので、その Tab で着いた場所から回す。
  const from = document.activeElement;
  if (event.shiftKey || offeredId === shown.id || !from || from === document.body) {
    return;
  }
  button.focus();
  // 開いているシートの外にあるとフォーカスできない(背面は inert)。そのときは Tab をふつうに進める。
  if (document.activeElement === button) {
    offeredId = shown.id;
    event.preventDefault();
  }
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));

/** 押したら、取り消して戻った行(returnFocus)か、来た場所へフォーカスを移す。ボタンと一緒に body へ落とさない。 */
async function runAction() {
  const returnFocus = toast.value?.action?.returnFocus;
  const from = cameFrom;
  runToastAction();
  await nextTick();
  const target = returnFocus?.() ?? from;
  if (target?.isConnected && !target.closest("[inert]")) {
    target.focus();
  }
}
</script>

<!-- 読み上げのため、role="status" の枠は文言を入れる前から置いておく。位置は置く側が決める。 -->
<template>
  <div role="status">
    <!-- 上から降りてきて、消えるときは上へ戻る。reduced motion では app.css の規則で即時になる。
         入れ替えは out-in。前のリボンが上へ戻りきってから次を降ろす。同時に出すと2枚が縦に並び、
         前のリボンが消えた瞬間に次が1枚ぶん跳ね上がる。 -->
    <Transition
      mode="out-in"
      enter-from-class="-translate-y-4 opacity-0"
      enter-active-class="transition"
      leave-active-class="transition"
      leave-to-class="-translate-y-4 opacity-0"
    >
      <div
        v-if="toast"
        :key="toast.id"
        class="ribbon flex items-center gap-3 bg-ink px-6 py-1 text-ink-inverse"
        @pointerenter="hovered = true"
        @pointerleave="hovered = false"
        @focusin="onFocusin"
        @focusout="onFocusout"
      >
        <!-- 成功は turquoise のチェック(ink 上 8.8:1)、失敗は error のバツ(ink 上 3.4:1)。形でも見分けられる。
             読み上げは文言だけにする。 -->
        <AppIcon
          :name="toast.tone === 'success' ? 'check' : 'x'"
          :size="20"
          class="shrink-0"
          :class="toast.tone === 'success' ? 'text-turquoise' : 'text-error'"
        />
        <p class="flex min-h-touch flex-1 items-center text-title">{{ toast.message }}</p>
        <button
          v-if="toast.action"
          ref="action"
          type="button"
          class="min-h-touch shrink-0 px-2 text-title text-turquoise focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
          @click="runAction"
        >
          {{ toast.action.label }}
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
@reference "../styles/app.css";

/* 両端が V 字に切れ込んだリボン(デザインシステムの Toast)。 */
.ribbon {
  clip-path: polygon(
    0 0,
    100% 0,
    calc(100% - --spacing(3)) 50%,
    100% 100%,
    0 100%,
    --spacing(3) 50%
  );
}
</style>
