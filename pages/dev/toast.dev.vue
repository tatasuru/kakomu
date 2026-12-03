<script setup lang="ts">
import { ref } from "vue";
import { showErrorToast, showToast } from "../../src/client/toast";

const items = ["牛乳", "卵", "食パン"];
const bought = ref<Array<string>>([]);

function buy(name: string) {
  if (!bought.value.includes(name)) {
    bought.value = [...bought.value, name];
  }
  showToast(`「${name}」を購入済みにしました`, {
    label: "取り消す",
    run: () => {
      bought.value = bought.value.filter((n) => n !== name);
    },
  });
}
</script>

<template>
  <main class="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8">
    <h1 class="text-section-title">TOAST</h1>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">UNDO</h2>
      <p class="text-body">取り消せる操作。4秒で消える。続けて押すと入れ替わる。</p>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="name in items"
          :key="name"
          type="button"
          class="min-h-touch rounded-pill border border-ink px-4 text-title"
          @click="buy(name)"
        >
          {{ name }}を買った
        </button>
      </div>
      <p class="text-caption text-ink-muted">購入済み: {{ bought.join("・") || "なし" }}</p>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">PLAIN</h2>
      <p class="text-body">取り消せない操作。3秒で消える。</p>
      <div>
        <button
          type="button"
          class="min-h-touch rounded-pill border border-ink px-4 text-title"
          @click="showToast('売り場の並びを保存しました')"
        >
          売り場を保存する
        </button>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">ERROR</h2>
      <p class="text-body">失敗。バツのアイコンで出し、3秒で消える。</p>
      <div>
        <button
          type="button"
          class="min-h-touch rounded-pill border border-ink px-4 text-title"
          @click="showErrorToast('保存できませんでした。もう一度お試しください')"
        >
          失敗させる
        </button>
      </div>
    </section>
  </main>
</template>
