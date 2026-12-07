<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { ref, watch } from "vue";
import { AVATARS } from "../../shared/avatars";
import type { Avatar } from "../../shared/avatars";
import { reportGroupError } from "../groupErrors";
import { fetch } from "../navCache";
import AppIcon from "./AppIcon.vue";
import DangoAvatar from "./DangoAvatar.vue";

const props = defineProps<{ avatar: Avatar }>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();

const COLOR_NAMES: Record<Avatar, string> = {
  pink: "ピンク",
  sky: "水色",
  orange: "オレンジ",
  matcha: "抹茶",
  turquoise: "ターコイズ",
  white: "白",
};

const selected = ref(props.avatar);
let saving = false;
watch(
  () => props.avatar,
  (next) => {
    if (!saving) {
      selected.value = next;
    }
  },
);

/** 押した瞬間に選び、裏で保存する。続けて選んだら、前の保存が終わってから最後の色を送る(順番が入れ替わらないように)。 */
async function save() {
  if (saving) {
    return;
  }
  saving = true;
  const { groupId } = params;
  let saved = props.avatar;
  try {
    while (selected.value !== saved) {
      const avatar = selected.value;
      await fetch("/api/g/[groupId]/members/me", {
        method: "PATCH",
        params: { groupId },
        body: { avatar },
      });
      saved = avatar;
      // 帯とグループの切り替えのアバターも替える。
      await router.refresh();
    }
  } catch (error) {
    selected.value = saved;
    await reportGroupError(
      error,
      router,
      "アバターの色を変えられませんでした。もう一度お試しください",
    );
  } finally {
    saving = false;
  }
}
</script>

<!-- 選んだ色は、色だけでなく輪とチェックでも示す。 -->
<template>
  <section aria-labelledby="avatar-title" class="flex flex-col gap-3">
    <div class="flex flex-col items-center">
      <h2 id="avatar-title" class="text-section-title">YOUR COLOR</h2>
      <span id="avatar-label" class="text-title">アバターの色</span>
    </div>
    <div
      role="radiogroup"
      aria-labelledby="avatar-label"
      class="mx-auto grid w-full max-w-sm grid-cols-6"
    >
      <label
        v-for="choice in AVATARS"
        :key="choice"
        class="group relative flex min-h-touch cursor-pointer items-center justify-center"
      >
        <input
          v-model="selected"
          type="radio"
          name="avatar"
          :value="choice"
          class="sr-only"
          @change="save"
        />
        <span class="sr-only">{{ COLOR_NAMES[choice] }}</span>
        <span
          :class="selected === choice ? 'border-ink' : 'border-transparent'"
          class="relative inline-flex size-12 items-center justify-center rounded-full border-control group-has-focus-visible:outline-2 group-has-focus-visible:outline-offset-2 group-has-focus-visible:outline-ink"
        >
          <DangoAvatar :avatar="choice" :size="36" />
          <span
            v-if="selected === choice"
            class="absolute right-0 bottom-0 inline-flex size-5 items-center justify-center rounded-full bg-ink text-ink-inverse"
          >
            <AppIcon name="check" :size="16" />
          </span>
        </span>
      </label>
    </div>
  </section>
</template>
