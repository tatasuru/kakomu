<script setup lang="ts">
import { runToastAction, toast } from "../toast";
</script>

<!-- 読み上げのため、role="status" の枠は文言を入れる前から置いておく。位置は置く側が決める。 -->
<template>
  <div role="status">
    <!-- 上から降りてきて、消えるときは上へ戻る。reduced motion では app.css の規則で即時になる。 -->
    <Transition
      enter-from-class="-translate-y-4 opacity-0"
      enter-active-class="transition"
      leave-active-class="transition"
      leave-to-class="-translate-y-4 opacity-0"
    >
      <div
        v-if="toast"
        :key="toast.id"
        class="ribbon flex items-center gap-3 bg-ink px-6 py-1 text-ink-inverse"
      >
        <p class="flex min-h-touch flex-1 items-center text-title">{{ toast.message }}</p>
        <button
          v-if="toast.action"
          type="button"
          class="min-h-touch shrink-0 px-2 text-title text-turquoise"
          @click="runToastAction"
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
