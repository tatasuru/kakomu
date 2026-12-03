import type { useRouter } from "@void/vue";
import { FetchError } from "void/client";
import { z } from "zod";
import { showErrorToast } from "./toast";

/** `/api/g/:groupId/...` が理由つきで断ったときの body(src/server/members.ts の memberResponse)。 */
const refusalSchema = z.object({ message: z.string() });

/**
 * グループの中の API が失敗したときに、トーストを出して画面を今の状態にそろえる。
 * 文言のない 404 は、もうメンバーでない(外された・グループが消えた)ので `/` へ送る(計画 P1-4)。
 * 403 はオーナーでなくなったので、画面を読み直してオーナーの操作を消す。
 */
export async function reportGroupError(
  error: unknown,
  router: ReturnType<typeof useRouter>,
  fallback: string,
): Promise<void> {
  if (!(error instanceof FetchError)) {
    showErrorToast(fallback);
    return;
  }
  const refusal = refusalSchema.safeParse(error.data);
  if (refusal.success) {
    showErrorToast(refusal.data.message);
    await router.refresh();
  } else if (error.status === 404) {
    showErrorToast("このグループのメンバーではなくなりました");
    await router.visit("/");
  } else if (error.status === 403) {
    showErrorToast("この操作はオーナーだけができます");
    await router.refresh();
  } else {
    showErrorToast(fallback);
  }
}
