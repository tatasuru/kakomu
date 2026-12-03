<script setup lang="ts">
import { routeUrl } from "void/routes";
import AppButton from "../src/client/components/AppButton.vue";
</script>

<!-- ないページと、メンバーでないグループのページ(設計 §3)。グループがあるかどうかを伝えないよう、同じ文言にする。 -->
<template>
  <main class="flex min-h-dvh flex-col items-start justify-center gap-6 px-4 lg:items-center">
    <h1 class="text-heading">ページが見つかりません</h1>
    <p class="text-body">
      URL
      が違うか、このグループのメンバーではありません。招待された場合は、届いたリンクから開いてください。
    </p>
    <AppButton variant="secondary" :href="routeUrl('/')" label="はじめの画面へ" />
  </main>
</template>
