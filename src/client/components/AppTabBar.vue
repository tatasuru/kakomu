<script setup lang="ts">
import { Link } from "@void/vue";
import { NAV_DESTINATIONS } from "../nav";
import { onBeforeUnmount, onMounted } from "vue";
import DinnerMark from "./DinnerMark.vue";
import NavIcon from "./NavIcon.vue";
import NewsBadge from "./NewsBadge.vue";
import { nextTabBarScroll } from "./tabBarScroll";

defineProps<{ groupId: string }>();

// 下へスクロールしたら隠し、上へスクロールしたら出す(SP のみ。隠し方は app.css)。
// タブの上に貼り付いた入力欄なども一緒に下げるので、印は html に付ける。
let state = { hidden: false, anchorY: 0 };

function onScroll() {
  // iOS は上下の端で引っ張ると範囲の外の位置を返すので、範囲の中に収める。
  const maxY = document.documentElement.scrollHeight - window.innerHeight;
  const next = nextTabBarScroll(state, Math.min(Math.max(window.scrollY, 0), maxY), maxY);
  if (next.hidden !== state.hidden) {
    document.documentElement.toggleAttribute("data-tabbar-hidden", next.hidden);
  }
  state = next;
}

onMounted(() => {
  state = { hidden: false, anchorY: window.scrollY };
  window.addEventListener("scroll", onScroll, { passive: true });
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  document.documentElement.removeAttribute("data-tabbar-hidden");
});
</script>

<!-- 形はデザインシステムの TabBar。行き先はアイコンと和文で示す。
     選ばれている行き先(Link が data-void-active を付ける)は、白の太字と、だんごの色で塗ったアイコン。 -->
<template>
  <nav
    aria-label="メインタブ"
    data-tabbar
    class="grid min-h-tabbar grid-cols-4 bg-ink px-4 pt-3 pb-safe-bottom"
  >
    <Link
      v-for="dest in NAV_DESTINATIONS"
      :key="dest.key"
      :href="dest.href(groupId)"
      :active-match="dest.match"
      class="group relative flex min-h-touch flex-col items-center gap-1 text-ink-on-dark-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse data-void-active:text-ink-inverse"
    >
      <NavIcon :name="dest.key" />
      <span class="text-caption font-medium group-data-void-active:font-bold">{{ dest.ja }}</span>
      <NewsBadge v-if="dest.key === 'news'" class="absolute -top-2 left-1/2 ml-1" />
      <DinnerMark v-if="dest.key === 'dish'" class="absolute -top-1 left-1/2 ml-3" />
    </Link>
  </nav>
</template>
