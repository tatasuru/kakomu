import { useRouter } from "@void/vue";
import { ref } from "vue";
import { authClient } from "./auth";
import { showErrorToast } from "./toast";

/**
 * ログアウト(F-1.5)。セッションを消してからログインの画面へ送る(mvp-design §4.1)。
 * PC はサイドバー、スマホはメンバーの画面(C4)に置く。
 */
export function useSignOut() {
  const router = useRouter();
  const signingOut = ref(false);

  async function signOut() {
    signingOut.value = true;
    const { error } = await authClient.signOut();
    if (error) {
      signingOut.value = false;
      showErrorToast("ログアウトできませんでした。もう一度お試しください");
      return;
    }
    await router.visit("/login");
  }

  return { signingOut, signOut };
}
