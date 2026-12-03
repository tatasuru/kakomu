<script setup lang="ts">
import { Link } from "@void/vue";
import { NAV_DESTINATIONS } from "../nav";
import NavIcon from "./NavIcon.vue";

defineProps<{ groupId: string }>();
</script>

<!-- 形はデザインシステムの TabBar。行き先はアイコンと和文で示す。
     選ばれている行き先(Link が data-void-active を付ける)は、白の太字と、だんごの色で塗ったアイコン。 -->
<template>
  <nav
    aria-label="メインタブ"
    data-tabbar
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
      <span class="text-caption font-medium group-data-void-active:font-bold">{{ dest.ja }}</span>
    </Link>
  </nav>
</template>
