<script setup lang="ts">
import { useParams } from "@void/vue";
import AppSidebar from "../../../src/client/components/AppSidebar.vue";
import AppTabBar from "../../../src/client/components/AppTabBar.vue";
import AppToast from "../../../src/client/components/AppToast.vue";

// ログインとメンバーかは、ページごとの loader(groupPageLoader)で確かめる。Void のレイアウトは loader を持てない。
const params = useParams<"/g/[groupId]">();
</script>

<!-- lg(1024px)以上は左のサイドバー、未満は下のタブ(screen-rules §1)。 -->
<template>
  <div class="lg:flex">
    <AppSidebar :group-id="params.groupId" class="max-lg:hidden" />
    <div class="flex min-h-dvh min-w-0 flex-1 flex-col">
      <slot />
      <div class="sticky bottom-0 z-10 mt-auto">
        <!-- トーストはタブの上に 8px 空けて重ねる。黒いリボンが黒いタブに接すると、下の縁が見えなくなるため。
             PC ではタブがないので、メインの列の下端から 8px 上に出る。 -->
        <div class="absolute inset-x-0 bottom-full mb-2">
          <AppToast />
        </div>
        <AppTabBar :group-id="params.groupId" class="lg:hidden" />
      </div>
    </div>
  </div>
</template>
