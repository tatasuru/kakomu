<script setup lang="ts">
import { useParams } from "@void/vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import GroupSwitcher from "../../../src/client/components/GroupSwitcher.vue";

const params = useParams<"/g/[groupId]">();
</script>

<!-- 仮の画面。リストは P2-3 で作る。グループの切り替えはスマホだけ帯に置く(キャンバス B1)。PC はサイドバーにある。 -->
<template>
  <AppHeader band="pink" band-title="LIST" title="買い物リスト">
    <div class="lg:hidden">
      <GroupSwitcher :group-id="params.groupId" variant="band" />
    </div>
  </AppHeader>
  <main class="px-4 py-8">
    <p class="text-body">この画面は準備中です。</p>
  </main>
</template>
