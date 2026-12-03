<script setup lang="ts">
import { Link } from "@void/vue";
import type { Href } from "void/routes";
import { onMounted, useTemplateRef } from "vue";
import AppIcon from "./AppIcon.vue";

defineProps<{
  /** 英字のラベル(GROUP READY!・WELCOME!)。 */
  label: string;
  heading: string;
  body: string;
  /** 主の行き先(白いピル)。 */
  primary: { href: Href; label: string };
  /** 次の行き先(下線の文字リンク)。 */
  secondary?: { href: Href; label: string };
}>();

const card = useTemplateRef<HTMLElement>("card");

// グループの作成・参加の結果は、出たらそこまでスクロールする(screen-rules §3、F-2.9)。
// 帯は上に貼り付いているので、カードを画面の中ほどに出す。
onMounted(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  card.value?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
});
</script>

<!-- C2 / E2 のつくった・参加した後の結果のカード。 -->
<template>
  <div
    ref="card"
    role="status"
    class="flex flex-col gap-4 rounded-card bg-navy p-6 text-ink-inverse"
  >
    <div class="flex flex-col gap-1">
      <span class="text-label-en">{{ label }}</span>
      <p class="text-heading">{{ heading }}</p>
    </div>
    <p class="text-body">{{ body }}</p>
    <Link
      :href="primary.href"
      class="flex min-h-button items-center justify-between gap-3 rounded-pill bg-surface pr-3 pl-6 text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
    >
      {{ primary.label }}
      <span
        class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-ink-inverse"
      >
        <AppIcon name="arrow-right" :size="16" />
      </span>
    </Link>
    <Link
      v-if="secondary"
      :href="secondary.href"
      class="flex min-h-touch items-center justify-center text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
    >
      {{ secondary.label }}
    </Link>
  </div>
</template>
