import { emailOTPClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "void/client/vue";

/** 画面から Better Auth を呼ぶクライアント。呼べるのは許可リストのパスだけ(src/server/authAllowlist.ts)。 */
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [emailOTPClient(), organizationClient()],
});
