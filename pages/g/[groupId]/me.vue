<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed, ref, watch } from "vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import AvatarPicker from "../../../src/client/components/AvatarPicker.vue";
import NavIcon from "../../../src/client/components/NavIcon.vue";
import PushSettings from "../../../src/client/components/PushSettings.vue";
import { TEXT_FIELD_CLASS } from "../../../src/client/formStyles";
import { reportGroupError } from "../../../src/client/groupErrors";
import { fetch } from "../../../src/client/navCache";
import { useSignOut } from "../../../src/client/signOut";
import { showToast } from "../../../src/client/toast";
import { DISPLAY_NAME_MAX, displayNameSchema } from "../../../src/shared/schemas";
import type { Props } from "./me.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();
const { signingOut, signOut } = useSignOut();
const listHref = computed(() => routeUrl("/g/[groupId]", { params: { groupId: params.groupId } }));

// このグループでの自分の表示名。上限は DISPLAY_NAME_MAX。
const draft = ref(props.displayName ?? "");
watch(
  () => props.displayName,
  (next) => {
    draft.value = next ?? "";
  },
);
const displayNameError = ref("");
const renaming = ref(false);

async function rename() {
  const parsed = displayNameSchema.safeParse(draft.value);
  if (!parsed.success) {
    displayNameError.value = "表示名を入力してください。";
    return;
  }
  if (renaming.value || parsed.data === props.displayName) {
    return;
  }
  renaming.value = true;
  try {
    await fetch("/api/g/[groupId]/members/me", {
      method: "PATCH",
      params: { groupId: params.groupId },
      body: { displayName: parsed.data },
    });
    showToast("表示名を変えました");
    await router.refresh();
  } catch (error) {
    await reportGroupError(error, router, "表示名を変えられませんでした。もう一度お試しください");
  } finally {
    renaming.value = false;
  }
}
</script>

<!-- 自分の情報。帯の右上のメニュー(AccountMenu)と PC のサイドバーから開く。自分だけに関わる設定(名前・アバター・この端末の通知・ログアウト)を置き、
     グループの設定(メンバーの画面)と分ける。 -->
<template>
  <AppHeader
    band="navy"
    band-title="ME"
    title="自分の情報"
    :back="{ href: listHref, label: 'リストに戻る' }"
  />

  <main class="flex flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <div class="flex w-full max-w-xl flex-col gap-8 lg:max-w-none">
      <section aria-labelledby="name-title" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <h2 id="name-title" class="text-section-title">YOUR NAME</h2>
          <span class="text-title">このグループでのあなたの名前</span>
        </div>
        <form novalidate class="flex flex-col gap-2" @submit.prevent="rename">
          <label for="display-name" class="text-caption text-ink-muted">
            ほかのメンバーに見える名前です({{ DISPLAY_NAME_MAX }}文字まで)。
          </label>
          <div class="flex gap-2">
            <input
              id="display-name"
              v-model="draft"
              type="text"
              :maxlength="DISPLAY_NAME_MAX"
              autocomplete="nickname"
              :aria-invalid="displayNameError ? 'true' : undefined"
              :aria-errormessage="displayNameError ? 'display-name-error' : undefined"
              :class="TEXT_FIELD_CLASS"
              class="min-w-0 flex-1"
              @input="displayNameError = ''"
            />
            <AppButton
              variant="secondary"
              type="submit"
              label="保存"
              :busy="renaming"
              busy-label="保存中…"
            />
          </div>
          <p
            v-if="displayNameError"
            id="display-name-error"
            role="alert"
            class="text-body text-error"
          >
            {{ displayNameError }}
          </p>
        </form>
      </section>

      <AvatarPicker :avatar="avatar" />

      <PushSettings />

      <!-- PC のログアウトはサイドバーにある。スマホはここに置く。 -->
      <button
        type="button"
        :disabled="signingOut"
        :aria-busy="signingOut || undefined"
        class="group inline-flex min-h-touch items-center justify-center gap-2 self-center text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:text-ink-muted lg:hidden"
        @click="signOut"
      >
        <NavIcon name="logout" />
        <span class="underline underline-offset-4">{{
          signingOut ? "ログアウトしています…" : "ログアウト"
        }}</span>
      </button>
    </div>
  </main>
</template>
