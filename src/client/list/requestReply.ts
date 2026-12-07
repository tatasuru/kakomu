import type { useRouter } from "@void/vue";
import { ref } from "vue";
import { reportGroupError } from "../groupErrors";
import { showToast } from "../toast";
import type { RequestApi } from "./requestApi";

/** 依頼に返す(引き受ける・ありがとう)。リストの帯とおしらせで使う。送っている間は、次の返事を受け付けない。 */
export function useRequestReply(
  api: RequestApi,
  router: ReturnType<typeof useRouter>,
  refresh: () => Promise<void>,
) {
  /** 返事を送っている依頼。 */
  const replyingId = ref<string | null>(null);

  async function reply(kind: "accept" | "thank", requestId: string) {
    if (replyingId.value !== null) {
      return;
    }
    replyingId.value = requestId;
    try {
      await (kind === "accept" ? api.accept(requestId) : api.thank(requestId));
    } catch (error) {
      await reportGroupError(error, router, "送れませんでした");
      return;
    } finally {
      replyingId.value = null;
    }
    showToast(kind === "accept" ? "引き受けました" : "ありがとうを送りました");
    await refresh();
  }

  return { replyingId, reply };
}
