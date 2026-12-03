<script setup lang="ts">
import "../src/client/styles/app.css";
import AppToast from "../src/client/components/AppToast.vue";
</script>

<!-- トーストはどのページでも画面の上に重ねて出す(screen-rules §4)。下の内容は押し下げない。
     スマホは左右いっぱい、PC(lg 以上)は文言の幅で中央に置く。 -->
<template>
  <slot />
  <div class="pointer-events-none fixed inset-x-0 top-0 z-20 pt-inset-top">
    <AppToast class="pointer-events-auto mt-2 lg:mx-auto lg:w-fit" />
  </div>
</template>
