<script setup lang="ts">
import { Link } from "@void/vue";
import { FetchError, fetch } from "void/client";
import { routeUrl } from "void/routes";
import { nextTick, ref, useTemplateRef } from "vue";
import AppButton from "../../src/client/components/AppButton.vue";
import AppIcon from "../../src/client/components/AppIcon.vue";
import BandFrame from "../../src/client/components/BandFrame.vue";
import { displayNameSchema, groupNameSchema } from "../../src/shared/schemas";
import { STORE_KIND_NAMES, STORE_KINDS } from "../../src/shared/stores";
import type { StoreKind } from "../../src/shared/stores";
import type { Props } from "./new.server";

const { groupCount, maxGroups } = defineProps<Props>();

const lead = `グループは、家族や夫婦で1つの買い物リストを共有する単位です。つくった人がオーナー、招待で入った人がメンバーになります。つくる・参加するを合わせて、1人${maxGroups}つまで持てます(いま ${groupCount} / ${maxGroups})。`;
// グループが1つでもあれば、`/` が最後に開いたグループのリストへ送る。
const back = groupCount > 0 ? { href: routeUrl("/"), label: "リストに戻る" } : undefined;
// 分割代入した props をテンプレートで読むと、開発サーバーで "not defined" の警告が出て値が無かった。ここで文言にしておく。
const limitMessage =
  groupCount >= maxGroups
    ? `グループは1人${maxGroups}つまでです。ほかのグループから抜けると、新しくつくれます。`
    : "";

const name = ref("");
const nameError = ref("");
const displayName = ref("");
const displayNameError = ref("");
const storeKinds = ref<Set<StoreKind>>(new Set(STORE_KINDS));
const storeError = ref("");
const submitError = ref("");
const creating = ref(false);
/** つくったグループ。入ったら、フォームを止めて結果のカードを出す(F-2.9)。 */
const created = ref<{ groupId: string; name: string } | null>(null);
const resultCard = useTemplateRef<HTMLElement>("resultCard");

const NAME_ERROR = "グループの名前を入力してください。";
const DISPLAY_NAME_ERROR = "表示名を入力してください。";
const STORE_ERROR = "売り場を1つ以上選んでください。";

function checkName() {
  nameError.value = groupNameSchema.safeParse(name.value).success ? "" : NAME_ERROR;
}

function checkDisplayName() {
  displayNameError.value = displayNameSchema.safeParse(displayName.value).success
    ? ""
    : DISPLAY_NAME_ERROR;
}

function toggleStore(kind: StoreKind) {
  const next = new Set(storeKinds.value);
  if (!next.delete(kind)) {
    next.add(kind);
  }
  storeKinds.value = next;
  storeError.value = next.size > 0 ? "" : STORE_ERROR;
}

/** つくれなければ、サーバーの文言(上限)か、決まった文言を返す。 */
async function requestCreate(): Promise<{ groupId: string } | { message: string }> {
  try {
    return await fetch("/api/groups", {
      method: "POST",
      body: {
        name: name.value,
        displayName: displayName.value,
        storeKinds: STORE_KINDS.filter((kind) => storeKinds.value.has(kind)),
      },
    });
  } catch (error) {
    const message: unknown = error instanceof FetchError ? error.data?.message : undefined;
    return {
      message:
        typeof message === "string"
          ? message
          : "グループをつくれませんでした。もう一度お試しください。",
    };
  }
}

async function create() {
  checkName();
  checkDisplayName();
  storeError.value = storeKinds.value.size > 0 ? "" : STORE_ERROR;
  if (nameError.value || displayNameError.value || storeError.value) {
    return;
  }
  if (creating.value || created.value) {
    return;
  }
  creating.value = true;
  submitError.value = "";
  const result = await requestCreate();
  creating.value = false;
  if ("message" in result) {
    submitError.value = result.message;
    return;
  }
  created.value = { groupId: result.groupId, name: name.value.trim() };
  await nextTick();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 帯は上に貼り付いているので、カードを画面の中ほどに出す。
  resultCard.value?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
}

/** 売り場のチップの色。つくった後に止めても、どれを選んだかが分かるよう、選んだものは濃く残す。 */
function chipClass(kind: StoreKind): string {
  const pressed = storeKinds.value.has(kind);
  if (created.value) {
    return pressed
      ? "cursor-not-allowed border-ink-muted bg-ink-muted text-ink-inverse"
      : "cursor-not-allowed border-disabled bg-transparent text-ink-muted";
  }
  return pressed ? "border-ink bg-ink text-ink-inverse" : "border-ink bg-transparent text-ink";
}

const inputClass =
  "h-input rounded-pill border-control border-ink bg-surface px-6 text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:border-disabled disabled:bg-line disabled:text-ink-muted";
</script>

<!-- C2 / E2 のつくる側。参加(コードを入れる側)は P1-3 で足す。 -->
<template>
  <BandFrame band="turquoise" band-title="GROUP" title="グループをつくる" :lead="lead" :back="back">
    <p v-if="limitMessage" class="rounded-card bg-surface p-4 text-body">{{ limitMessage }}</p>

    <form v-else novalidate class="flex flex-col gap-6" @submit.prevent="create">
      <div class="flex flex-col gap-2">
        <label for="group-name" class="flex items-baseline gap-2">
          <span class="text-label-en">GROUP NAME</span>
          <span class="text-caption text-ink-muted">グループの名前</span>
        </label>
        <input
          id="group-name"
          v-model="name"
          type="text"
          maxlength="20"
          autocomplete="off"
          placeholder="例: わが家"
          :disabled="created !== null"
          :aria-invalid="nameError ? 'true' : undefined"
          :aria-describedby="nameError ? 'group-name-error' : undefined"
          :class="inputClass"
          @blur="name && checkName()"
          @input="nameError = ''"
        />
        <p v-if="nameError" id="group-name-error" role="alert" class="text-body text-error">
          {{ nameError }}
        </p>
      </div>

      <div class="flex flex-col gap-2">
        <label for="display-name" class="flex items-baseline gap-2">
          <span class="text-label-en">YOUR NAME</span>
          <span class="text-caption text-ink-muted">グループの中での表示名</span>
        </label>
        <input
          id="display-name"
          v-model="displayName"
          type="text"
          maxlength="20"
          autocomplete="nickname"
          placeholder="例: たつ"
          :disabled="created !== null"
          :aria-invalid="displayNameError ? 'true' : undefined"
          :aria-describedby="displayNameError ? 'display-name-error' : undefined"
          :class="inputClass"
          @blur="displayName && checkDisplayName()"
          @input="displayNameError = ''"
        />
        <p
          v-if="displayNameError"
          id="display-name-error"
          role="alert"
          class="text-body text-error"
        >
          {{ displayNameError }}
        </p>
      </div>

      <fieldset
        class="flex flex-col gap-2"
        :aria-describedby="storeError ? 'store-error' : undefined"
      >
        <legend class="mb-2 flex items-baseline gap-2">
          <span class="text-label-en">STORES</span>
          <span class="text-caption text-ink-muted">使う売り場(あとで変えられます)</span>
        </legend>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="kind in STORE_KINDS"
            :key="kind"
            type="button"
            :aria-pressed="storeKinds.has(kind)"
            :disabled="created !== null"
            :class="chipClass(kind)"
            class="min-h-touch rounded-pill border-control px-4 text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            @click="toggleStore(kind)"
          >
            {{ STORE_KIND_NAMES[kind] }}
          </button>
        </div>
        <p v-if="storeError" id="store-error" role="alert" class="text-body text-error">
          {{ storeError }}
        </p>
      </fieldset>

      <AppButton
        variant="primary"
        type="submit"
        :label="created ? 'グループをつくりました' : 'オーナーとしてグループをつくる'"
        busy-label="グループをつくっています…"
        :busy="creating"
        :disabled="created !== null"
      />
      <p v-if="submitError" role="alert" class="text-body text-error">{{ submitError }}</p>

      <div
        v-if="created"
        ref="resultCard"
        role="status"
        class="flex flex-col gap-4 rounded-card bg-navy p-6 text-ink-inverse"
      >
        <div class="flex flex-col gap-1">
          <span class="text-label-en">GROUP READY!</span>
          <p class="text-heading">「{{ created.name }}」ができました</p>
        </div>
        <p class="text-body">
          あなたがオーナーです。次は家族やパートナーを招待して、同じリストを使いましょう。
        </p>
        <!-- 招待の画面(C3)は P1-3 で作る。できたら、主の行き先を「メンバーを招待する」に替える。 -->
        <Link
          :href="routeUrl('/g/[groupId]', { params: { groupId: created.groupId } })"
          class="flex min-h-button items-center justify-between gap-3 rounded-pill bg-surface pr-3 pl-6 text-item text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-inverse"
        >
          リストを見る
          <span
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-ink-inverse"
          >
            <AppIcon name="arrow-right" :size="16" />
          </span>
        </Link>
      </div>
    </form>
  </BandFrame>
</template>
