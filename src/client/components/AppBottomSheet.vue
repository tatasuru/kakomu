<script setup lang="ts">
import { onBeforeUnmount, onMounted, useId, useTemplateRef, watch } from "vue";

defineProps<{ title: string; titleEn: string }>();

const open = defineModel<boolean>("open", { required: true });
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const titleId = useId();

// フォーカスを中へ移すのと、閉じたら開いたボタンへ戻すのは <dialog> の showModal() と close() がする。
// ただし Safari はクリックでボタンにフォーカスを移さないので、開く時点のフォーカスが body になり、
// 閉じても戻る先がない。そのときは直前に押した要素を覚えておき、閉じたらそこへ戻す。
let lastPressed: HTMLElement | null = null;
let opener: HTMLElement | null = null;

function rememberPressed(event: PointerEvent) {
  const target = event.target as Element | null;
  lastPressed = target?.closest<HTMLElement>("button, a") ?? null;
}

function sync(isOpen: boolean) {
  const el = dialog.value;
  if (!el || el.open === isOpen) {
    return;
  }
  if (isOpen) {
    const active = document.activeElement as HTMLElement | null;
    opener = active && active !== document.body ? active : lastPressed;
    el.showModal();
  } else {
    el.close();
  }
}

function onClose() {
  open.value = false;
  if (!document.activeElement || document.activeElement === document.body) {
    opener?.focus();
  }
  opener = null;
}

onMounted(() => {
  document.addEventListener("pointerdown", rememberPressed, { capture: true });
  sync(open.value);
});
onBeforeUnmount(() =>
  document.removeEventListener("pointerdown", rememberPressed, { capture: true }),
);
// showModal() は「中の最初の操作」にフォーカスを移す(screen-rules §9)。既定の watch は描画の前に走るので、
// 開くのと同じ描画で中身を出すシート(品目の「…」など)では、まだ中身が無いまま開き、末尾の「キャンセル」へ移ってしまう。
// post にして、中身が出てから開く。
watch(open, sync, { flush: "post" });

// 背面(::backdrop)を押したときだけ target が <dialog> になる。中身は内側の div が覆っている。
function closeOnBackdrop(event: MouseEvent) {
  if (event.target === event.currentTarget) {
    open.value = false;
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="mt-auto w-full max-w-none bg-transparent text-ink backdrop:bg-scrim lg:m-auto lg:max-w-md"
    @close="onClose"
    @click="closeOnBackdrop"
  >
    <div
      class="flex flex-col gap-3 rounded-t-sheet bg-cream px-4 pt-6 pb-8 lg:rounded-sheet lg:p-6"
    >
      <div class="flex items-baseline gap-2">
        <span class="text-compact-title">{{ titleEn }}</span>
        <h2 :id="titleId" class="text-title">{{ title }}</h2>
      </div>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
@reference "../styles/app.css";

/* 開閉の動き(screen-rules §7)。スマホは下から出し、PC は中央でフェードする。 */
dialog {
  transition-property: translate, opacity, display, overlay;
  transition-duration: 300ms;
  transition-timing-function: ease-out;
  transition-behavior: allow-discrete;
  translate: 0 100%;
}

dialog[open] {
  translate: 0 0;
}

@starting-style {
  dialog[open] {
    translate: 0 100%;
  }
}

@variant lg {
  dialog {
    opacity: 0;
    translate: 0 --spacing(4);
  }

  dialog[open] {
    opacity: 1;
    translate: 0 0;
  }

  @starting-style {
    dialog[open] {
      opacity: 0;
      translate: 0 --spacing(4);
    }
  }
}

dialog::backdrop {
  opacity: 0;
  transition: opacity 300ms ease-out;
}

dialog[open]::backdrop {
  opacity: 1;
}

@starting-style {
  dialog[open]::backdrop {
    opacity: 0;
  }
}

/* app.css の reduced motion の規則は * に当たり、::backdrop には当たらない。 */
@media (prefers-reduced-motion: reduce) {
  dialog::backdrop {
    transition: none;
  }
}
</style>

<style>
/* 開いている間は背面のページをスクロールさせない。showModal() だけでは、背面をなぞるとページが動く。 */
html:has(dialog[open]) {
  overflow: hidden;
}
</style>
