<script setup lang="ts">
import { Link } from "@void/vue";
import { BAND_DOT_CLASS, NAV_DESTINATIONS } from "../nav";
import AppIcon from "./AppIcon.vue";

defineProps<{ groupId: string }>();
</script>

<!-- PC の左のサイドバー。デザインシステムに部品がないので、組み方はキャンバス D1、値はトークンから取る(screen-rules §0.5)。
     選ばれている行き先の地(ink-raised)は ink との差が 1.25:1 しかない。文字の色と太さ、帯の色で塗った点でも示す(screen-rules §6)。 -->
<template>
  <aside
    class="sticky top-0 flex h-dvh w-62 shrink-0 flex-col gap-6 overflow-y-auto bg-ink px-4 py-6"
  >
    <!-- グループの切り替え(P1-4)を置く場所。それまでは形だけ。 -->
    <p
      class="flex min-h-input items-center justify-between gap-2 rounded-pill bg-surface px-6 text-title text-ink"
    >
      グループ
      <AppIcon name="chevron-down" :size="16" />
    </p>

    <nav aria-label="メインメニュー">
      <ul class="flex flex-col gap-1">
        <li v-for="dest in NAV_DESTINATIONS" :key="dest.key">
          <Link
            :href="dest.href(groupId)"
            :active-match="dest.match"
            class="group flex min-h-input items-center gap-3 rounded-card px-4 text-ink-on-dark-muted hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:bg-ink-raised data-void-active:text-ink-inverse"
          >
            <span
              aria-hidden="true"
              class="size-2 shrink-0 rounded-full border-control border-ink-muted group-data-void-active:hidden"
            />
            <span
              aria-hidden="true"
              :class="BAND_DOT_CLASS[dest.band]"
              class="hidden size-2 shrink-0 rounded-full group-data-void-active:block"
            />
            <span class="text-label-en font-semibold group-data-void-active:font-extrabold">
              {{ dest.en }}
            </span>
            <span class="text-caption text-ink-on-dark-muted">{{ dest.ja }}</span>
          </Link>
        </li>
      </ul>
    </nav>
  </aside>
</template>
