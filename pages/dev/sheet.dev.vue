<script setup lang="ts">
import { ref } from "vue";
import AppBottomSheet from "../../src/client/components/AppBottomSheet.vue";
import AppButton from "../../src/client/components/AppButton.vue";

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
        <AppButton
          variant="secondary"
          label="グループを切り替える"
          aria-haspopup="dialog"
          @click="switchOpen = true"
        />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">CONFIRM</h2>
      <p class="text-body">戻せない操作の確認。{{ result }}</p>
      <div>
        <AppButton
          variant="danger"
          label="パートナーさんを外す"
          aria-haspopup="dialog"
          @click="confirmOpen = true"
        />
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
    <AppButton variant="danger" label="外す" @click="confirm('外しました')" />
    <AppButton
      variant="secondary"
      label="キャンセル"
      autofocus
      @click="confirm('キャンセルしました')"
    />
  </AppBottomSheet>
</template>
