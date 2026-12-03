<script setup lang="ts">
import { Link } from "@void/vue";
import { NAV_DESTINATIONS } from "../nav";
import NavIcon from "./NavIcon.vue";

defineProps<{ groupId: string }>();
</script>

<!-- 形はデザインシステムの TabBar。行き先はアイコンと英字で示し、和文は読み上げの名前にだけ残す。
     選ばれている行き先(Link が data-void-active を付ける)は、白の英字 800 と、だんごの色で塗ったアイコン。 -->
<template>
  <nav
    aria-label="メインタブ"
    class="grid min-h-tabbar grid-cols-3 bg-ink px-6 pt-3 pb-safe-bottom"
  >
    <Link
      v-for="dest in NAV_DESTINATIONS"
      :key="dest.key"
      :href="dest.href(groupId)"
      :active-match="dest.match"
      class="group flex min-h-touch flex-col items-center gap-1 text-ink-on-dark-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:text-ink-inverse"
    >
      <NavIcon :name="dest.key" />
      <span class="text-label-en font-semibold group-data-void-active:font-extrabold">
        {{ dest.en }}
      </span>
      <span class="sr-only">{{ dest.ja }}</span>
    </Link>
  </nav>
</template>
