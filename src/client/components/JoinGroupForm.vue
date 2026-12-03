<script setup lang="ts">
import { Link } from "@void/vue";
import { FetchError } from "void/client";
import { fetch } from "../navCache";
import { routeUrl } from "void/routes";
import { ref } from "vue";
import { z } from "zod";
import { TEXT_FIELD_CLASS } from "../formStyles";
import { DISPLAY_NAME_MAX, displayNameSchema, inviteCodeSchema } from "../../shared/schemas";
import AppButton from "./AppButton.vue";
import GroupResultCard from "./GroupResultCard.vue";

const props = defineProps<{
  /** 招待リンクから来たときのコード。 */
  initialCode: string | null;
  /** 表示名の初期値(設計 §4.4 の user.name)。 */
  initialDisplayName: string;
}>();

const code = ref(props.initialCode ?? "");
const codeError = ref("");
// user.name(メールアドレスの @ より前など)は上限より長いことがあるので、上限で切って入れる。
const displayName = ref(props.initialDisplayName.slice(0, DISPLAY_NAME_MAX));
const displayNameError = ref("");
const submitError = ref("");
/** すでにメンバーだったグループ。断りの文の下に、そのグループを開くリンクを出す。 */
const memberOf = ref<string | null>(null);
const joining = ref(false);
const joined = ref<{
  groupId: string;
  groupName: string;
  ownerName: string | null;
  memberCount: number;
} | null>(null);

/** POST /api/join が断ったときの body(routes/api/join.ts)。 */
const refusalSchema = z.object({ message: z.string(), groupId: z.string().optional() });

const CODE_ERROR = "コードは8文字です(例: ABCD-EFGH)。";
const DISPLAY_NAME_ERROR = "表示名を入力してください。";

function checkCode() {
  codeError.value = inviteCodeSchema.safeParse(code.value).success ? "" : CODE_ERROR;
}

function checkDisplayName() {
  displayNameError.value = displayNameSchema.safeParse(displayName.value).success
    ? ""
    : DISPLAY_NAME_ERROR;
}

async function join() {
  checkCode();
  checkDisplayName();
  if (codeError.value || displayNameError.value || joining.value || joined.value) {
    return;
  }
  joining.value = true;
  submitError.value = "";
  memberOf.value = null;
  try {
    joined.value = await fetch("/api/join", {
      method: "POST",
      body: { code: code.value, displayName: displayName.value },
    });
  } catch (error) {
    const refusal = refusalSchema.safeParse(error instanceof FetchError ? error.data : undefined);
    submitError.value = refusal.success
      ? refusal.data.message
      : "参加できませんでした。もう一度お試しください。";
    memberOf.value = refusal.data?.groupId ?? null;
  } finally {
    joining.value = false;
  }
}

/** 結果のカードの文(キャンバス C2)。人数は自分を除いて数える。 */
function welcomeBody(group: { ownerName: string | null; memberCount: number }): string {
  const others = group.memberCount - 1;
  if (group.ownerName === null) {
    return `${others}人と、同じリストを使えます。`;
  }
  const rest = others - 1;
  return rest > 0
    ? `オーナーの${group.ownerName}さんほか${rest}人と、同じリストを使えます。`
    : `オーナーの${group.ownerName}さんと、同じリストを使えます。`;
}
</script>

<!-- C2 / E2 の参加する側(F-2.5)。キャンバスの入力欄はコードだけだが、設計 §4.4 どおり表示名も置く。 -->
<template>
  <form novalidate class="flex flex-col gap-6" @submit.prevent="join">
    <div class="flex flex-col gap-2">
      <label for="invite-code" class="flex items-baseline gap-2">
        <span class="text-label-en">INVITE CODE</span>
        <span class="text-caption text-ink-muted">オーナーから届いた8文字</span>
      </label>
      <input
        id="invite-code"
        v-model="code"
        type="text"
        maxlength="16"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        placeholder="ABCD-EFGH"
        :disabled="joined !== null"
        :aria-invalid="codeError ? 'true' : undefined"
        aria-describedby="invite-code-hint"
        :aria-errormessage="codeError ? 'invite-code-error' : undefined"
        class="min-h-row rounded-card border-control border-ink bg-surface px-6 text-center text-numeral tracking-widest text-ink uppercase placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:border-disabled disabled:bg-line disabled:text-ink-muted"
        @blur="code && checkCode()"
        @input="codeError = ''"
      />
      <p id="invite-code-hint" class="text-caption text-ink-muted">
        招待リンクから開いたときは、コードが入っています。
      </p>
      <p v-if="codeError" id="invite-code-error" role="alert" class="text-body text-error">
        {{ codeError }}
      </p>
    </div>

    <div class="flex flex-col gap-2">
      <label for="join-display-name" class="flex items-baseline gap-2">
        <span class="text-label-en">YOUR NAME</span>
        <span class="text-caption text-ink-muted">グループの中での表示名</span>
      </label>
      <input
        id="join-display-name"
        v-model="displayName"
        type="text"
        :maxlength="DISPLAY_NAME_MAX"
        autocomplete="nickname"
        placeholder="例: はな"
        :disabled="joined !== null"
        :aria-invalid="displayNameError ? 'true' : undefined"
        :aria-describedby="displayNameError ? 'join-display-name-error' : undefined"
        :class="TEXT_FIELD_CLASS"
        @blur="checkDisplayName"
        @input="displayNameError = ''"
      />
      <p
        v-if="displayNameError"
        id="join-display-name-error"
        role="alert"
        class="text-body text-error"
      >
        {{ displayNameError }}
      </p>
    </div>

    <AppButton
      variant="primary"
      type="submit"
      :label="joined ? '参加しました' : 'メンバーとして参加する'"
      busy-label="参加しています…"
      :busy="joining"
      :disabled="joined !== null"
    />
    <div v-if="submitError" role="alert" class="flex flex-col gap-2">
      <p class="text-body text-error">{{ submitError }}</p>
      <Link
        v-if="memberOf"
        :href="routeUrl('/g/[groupId]', { params: { groupId: memberOf } })"
        class="flex min-h-touch items-center text-title underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        このグループのリストを開く
      </Link>
    </div>

    <GroupResultCard
      v-if="joined"
      label="WELCOME!"
      :heading="`「${joined.groupName}」に参加しました`"
      :body="welcomeBody(joined)"
      :primary="{
        href: routeUrl('/g/[groupId]', { params: { groupId: joined.groupId } }),
        label: 'リストを見る',
      }"
    />
  </form>
</template>
