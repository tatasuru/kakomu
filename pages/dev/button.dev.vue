<script setup lang="ts">
import { ref } from "vue";
import AppButton from "../../src/client/components/AppButton.vue";

// 押すと3秒だけ処理中になる。処理中の幅が押す前と同じかを見るため。
const busy = ref<"primary" | "secondary" | "danger" | null>(null);
function press(target: "primary" | "secondary" | "danger") {
  busy.value = target;
  setTimeout(() => (busy.value = null), 3000);
}
</script>

<template>
  <main class="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8">
    <h1 class="text-section-title">BUTTON</h1>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">VARIANT</h2>
      <div class="flex max-w-sm flex-col gap-3">
        <AppButton variant="primary" label="材料を調べる" />
        <AppButton variant="secondary" label="あとで招待してリストへ進む" />
        <AppButton variant="danger" label="グループを削除する" />
        <AppButton variant="back" label="リストに戻る" />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">DISABLED</h2>
      <div class="flex max-w-sm flex-col gap-3">
        <AppButton variant="primary" label="材料を調べる" disabled />
        <AppButton variant="secondary" label="あとで招待してリストへ進む" disabled />
        <AppButton variant="danger" label="グループを削除する" disabled />
        <AppButton variant="back" label="リストに戻る" disabled />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">BUSY</h2>
      <p class="text-body">押すと3秒だけ「〜しています…」になり、押せなくなる。幅は変わらない。</p>
      <div class="flex max-w-sm flex-col gap-3">
        <AppButton
          variant="primary"
          label="グループをつくる"
          busy-label="グループをつくっています…"
          :busy="busy === 'primary'"
          data-testid="busy-primary"
          @click="press('primary')"
        />
        <AppButton
          variant="secondary"
          label="もっと見る"
          busy-label="読み込んでいます…"
          :busy="busy === 'secondary'"
          data-testid="busy-secondary"
          @click="press('secondary')"
        />
      </div>
      <!-- 幅が中身で決まるボタン。文言が長くなっても幅が変わらないことを見る。 -->
      <div class="flex flex-wrap items-start gap-3">
        <AppButton
          variant="danger"
          label="削除する"
          busy-label="削除しています…"
          :busy="busy === 'danger'"
          data-testid="busy-inline"
          @click="press('danger')"
        />
        <AppButton variant="primary" label="参加する" busy-label="参加しています…" busy />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">LINK</h2>
      <p class="text-body">href を渡すと、同じ形のリンク(a)になる。</p>
      <div class="flex max-w-sm flex-col gap-3">
        <AppButton variant="primary" label="色と文字の見本へ" href="/dev/tokens" />
        <AppButton variant="secondary" label="トップへ" href="/" />
        <AppButton variant="back" label="色と文字の見本に戻る" href="/dev/tokens" />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">ON NAVY</h2>
      <p class="text-body">戻るの枠と矢印は、置いた場所の文字の色になる。</p>
      <div class="flex items-center gap-3 rounded-card bg-navy p-4 text-ink-inverse">
        <AppButton variant="back" label="メンバー管理に戻る" />
        <span class="text-title">navy の帯の上</span>
      </div>
    </section>
  </main>
</template>
