<script setup lang="ts">
import { ref } from "vue";
import AppBottomSheet from "../../src/client/components/AppBottomSheet.vue";

const groups = ["わが家", "実家", "シェアハウス"];
const currentGroup = ref("わが家");
const switchOpen = ref(false);
const confirmOpen = ref(false);
const result = ref("");

function choose(group: string) {
  currentGroup.value = group;
  switchOpen.value = false;
}

function confirm(answer: string) {
  result.value = answer;
  confirmOpen.value = false;
}
</script>

<template>
  <main class="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
    <h1 class="text-section-title">SHEET</h1>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">SELECT</h2>
      <p class="text-body">いまのグループ: {{ currentGroup }}</p>
      <div>
        <button
          type="button"
          class="min-h-touch rounded-pill border border-ink px-4 text-title"
          aria-haspopup="dialog"
          @click="switchOpen = true"
        >
          グループを切り替える
        </button>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">CONFIRM</h2>
      <p class="text-body">戻せない操作の確認。{{ result }}</p>
      <div>
        <button
          type="button"
          class="min-h-touch rounded-pill border border-ink px-4 text-title text-error"
          aria-haspopup="dialog"
          @click="confirmOpen = true"
        >
          パートナーさんを外す
        </button>
      </div>
    </section>
  </main>

  <AppBottomSheet v-model:open="switchOpen" title="グループを切り替える" title-en="GROUPS">
    <ul class="flex flex-col">
      <li v-for="group in groups" :key="group">
        <button
          type="button"
          class="flex min-h-row w-full items-center border-b border-line text-left text-item"
          :aria-current="group === currentGroup ? 'true' : undefined"
          @click="choose(group)"
        >
          {{ group }}{{ group === currentGroup ? "(いま)" : "" }}
        </button>
      </li>
    </ul>
  </AppBottomSheet>

  <AppBottomSheet v-model:open="confirmOpen" title="パートナーさんを外す" title-en="MEMBERS">
    <p class="text-body">
      パートナーさんはこのグループのリストを見られなくなります。もう一度入るには招待が必要です。
    </p>
    <button
      type="button"
      class="min-h-input rounded-pill bg-error text-title text-ink-inverse"
      @click="confirm('外しました')"
    >
      外す
    </button>
    <button type="button" class="min-h-touch text-title" @click="confirm('キャンセルしました')">
      キャンセル
    </button>
  </AppBottomSheet>
</template>
