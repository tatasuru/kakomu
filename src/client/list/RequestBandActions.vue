<script setup lang="ts">
import AppIcon from "../components/AppIcon.vue";
import AppStarburst from "../components/AppStarburst.vue";

// リストの帯に置く、依頼の操作(docs/specs/web-push.md の「選ぶ」)。
// いつもは「頼む！」のスターバーストを出し、押すと頼むモードに入る。モードの間は「やめる」と「ぜんぶ選ぶ」を出す。
// スターバーストはポンと出て、ときどき小さく揺れて目を引く。押すと縮む。動きを減らす設定では止める。
defineProps<{ show: "start" | "mode" | "none"; allSelected: boolean }>();
const emit = defineEmits<{ start: []; cancel: []; toggleAll: [] }>();
</script>

<template>
  <Transition
    mode="out-in"
    enter-active-class="transition duration-300 ease-spring motion-reduce:transition-none"
    enter-from-class="scale-0 -rotate-45 opacity-0"
    leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
    leave-to-class="scale-50 opacity-0"
  >
    <button
      v-if="show === 'start'"
      key="start"
      type="button"
      aria-label="品目を選んで頼む"
      class="group -mb-14 block -rotate-8 rounded-full text-ink transition-transform duration-150 ease-spring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-90 motion-reduce:transition-none lg:-mb-12"
      @click="emit('start')"
    >
      <AppStarburst
        :size="104"
        class="animate-nudge group-hover:animate-none motion-reduce:animate-none"
      >
        <span class="text-title leading-none text-ink-inverse">頼む！</span>
        <span
          aria-hidden="true"
          class="mt-1 text-label-en text-[10px] leading-none text-ink-inverse"
          >REQUEST</span
        >
      </AppStarburst>
    </button>
    <div v-else-if="show === 'mode'" key="mode" class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="inline-flex min-h-touch items-center gap-2 rounded-pill border-control border-ink-inverse px-4 text-title text-ink-inverse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
        @click="emit('cancel')"
      >
        <AppIcon name="x" :size="16" />
        やめる
      </button>
      <button
        type="button"
        class="inline-flex min-h-touch items-center gap-2 rounded-pill bg-surface px-4 text-title text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
        @click="emit('toggleAll')"
      >
        {{ allSelected ? "ぜんぶ外す" : "ぜんぶ選ぶ" }}
      </button>
    </div>
  </Transition>
</template>
