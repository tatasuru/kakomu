<script setup lang="ts">
import { ref, useId, watch } from "vue";
import type { RequestMember } from "../../shared/requests";
import { REQUEST_MESSAGE_MAX } from "../../shared/schemas";
import AppBottomSheet from "../components/AppBottomSheet.vue";
import AppButton from "../components/AppButton.vue";
import AppIcon from "../components/AppIcon.vue";
import { TEXT_FIELD_CLASS } from "../formStyles";

// 頼む前のシート(docs/specs/web-push.md の「送る」)。宛先は「みんな」か、自分以外のメンバー1人。
// 通知をオンにした端末が無い人には「通知オフ」と添える。頼めるが、通知は届かずリストの印だけになる。
const props = defineProps<{
  members: ReadonlyArray<RequestMember>;
  count: number;
  busy: boolean;
}>();
const emit = defineEmits<{ send: [to: string | null, message: string] }>();
const open = defineModel<boolean>("open", { required: true });

const to = ref<string | null>(null);
const message = ref("");
const labelId = useId();
const messageId = useId();

// 開くたびに「みんな」・一言なしから始める。
watch(open, (isOpen) => {
  if (isOpen) {
    to.value = null;
    message.value = "";
  }
});

const choices = () => [
  { userId: null, name: "みんな", notify: true },
  ...props.members.map((member) => ({ ...member, name: `${member.name}さん` })),
];
</script>

<template>
  <AppBottomSheet v-model:open="open" title-en="REQUEST" :title="`${count}品を頼む`">
    <form class="flex flex-col gap-3" @submit.prevent="emit('send', to, message)">
      <p :id="labelId" class="text-caption text-ink-muted">頼む相手</p>
      <ul
        role="radiogroup"
        :aria-labelledby="labelId"
        class="overflow-hidden rounded-card bg-surface"
      >
        <li
          v-for="choice in choices()"
          :key="choice.userId ?? 'all'"
          role="none"
          class="border-b border-line last:border-b-0"
        >
          <button
            type="button"
            role="radio"
            :aria-checked="to === choice.userId"
            class="flex min-h-touch w-full items-center gap-3 px-4 text-left text-title hover:bg-cream focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
            @click="to = choice.userId"
          >
            <span
              :class="to === choice.userId ? 'bg-ink text-ink-inverse' : 'bg-surface'"
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-control border-ink"
            >
              <AppIcon v-if="to === choice.userId" name="check" :size="16" />
            </span>
            <span class="min-w-0 flex-1 break-words">{{ choice.name }}</span>
            <span v-if="!choice.notify" class="shrink-0 text-caption text-ink-muted">通知オフ</span>
          </button>
        </li>
      </ul>
      <p
        v-if="to !== null && !members.find((m) => m.userId === to)?.notify"
        class="text-caption text-ink-muted"
      >
        この人は通知をオンにしていません。頼むと、リストに印だけが付きます。
      </p>
      <label :for="messageId" class="text-caption text-ink-muted"
        >ひとこと(任意・{{ REQUEST_MESSAGE_MAX }}文字まで)</label
      >
      <input
        :id="messageId"
        v-model="message"
        type="text"
        enterkeyhint="send"
        :maxlength="REQUEST_MESSAGE_MAX"
        placeholder="帰りにお願い"
        :class="TEXT_FIELD_CLASS"
      />
      <AppButton
        type="submit"
        variant="primary"
        label="頼む"
        :busy="busy"
        busy-label="送っています…"
      />
      <AppButton variant="secondary" label="キャンセル" :disabled="busy" @click="open = false" />
    </form>
  </AppBottomSheet>
</template>
