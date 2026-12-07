<script setup lang="ts">
import { useParams } from "@void/vue";
import AppSidebar from "../../../src/client/components/AppSidebar.vue";
import AppTabBar from "../../../src/client/components/AppTabBar.vue";
import { usePrefetchTabs } from "../../../src/client/prefetchTabs";

// ログインとメンバーかは、ページごとの loader(page.ts の loadGroupPage)で確かめる。Void のレイアウトは loader を持てない。
const params = useParams<"/g/[groupId]">();
// タブを押した瞬間に移れるよう、開いていないタブのデータを先に読んでおく。
usePrefetchTabs(() => params.groupId);
</script>

<!-- lg(1024px)以上は左のサイドバー、未満は下のタブ(screen-rules §1)。
     下のタブを隠すとき、下へずらしたタブの分だけページが伸びないよう、縦にはみ出した分を切る。 -->
<template>
  <div class="lg:flex">
    <AppSidebar :group-id="params.groupId" class="max-lg:hidden" />
    <div class="flex min-h-dvh min-w-0 flex-1 flex-col overflow-y-clip">
      <slot />
      <div data-collapse-tail="layout" />
      <AppTabBar :group-id="params.groupId" class="sticky bottom-0 z-10 mt-auto lg:hidden" />
    </div>
  </div>
</template>
