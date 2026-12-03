<script setup lang="ts">
import { Link } from "@void/vue";
import { BAND_DOT_CLASS, NAV_DESTINATIONS } from "../nav";

defineProps<{ groupId: string }>();
</script>

<!-- 形はデザインシステムの TabBar。選ばれている行き先(Link が data-void-active を付ける)は白の英字 800 と帯の色の点、
     ほかは ink-on-dark-muted の英字 600 と和文のラベル。 -->
<template>
  <nav
    aria-label="メインタブ"
    data-tab-bar
    class="grid min-h-tabbar grid-cols-3 bg-ink px-6 pt-3 pb-safe-bottom"
  >
    <Link
      v-for="dest in NAV_DESTINATIONS"
      :key="dest.key"
      :href="dest.href(groupId)"
      :active-match="dest.match"
      class="group flex min-h-touch flex-col items-center gap-1 text-ink-on-dark-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:text-ink-inverse"
    >
      <span class="text-label-en font-semibold group-data-void-active:font-extrabold">
        {{ dest.en }}
      </span>
      <!-- 選ばれているときは和文を点に替える。和文は読み上げの名前に残す。 -->
      <span class="text-caption group-data-void-active:sr-only">{{ dest.ja }}</span>
      <span
        aria-hidden="true"
        :class="BAND_DOT_CLASS[dest.band]"
        class="hidden size-1.5 rounded-full group-data-void-active:block"
      />
    </Link>
  </nav>
</template>
