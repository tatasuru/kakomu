import { defineHandler } from "void";
import { getAuth } from "void/auth";
import { LOGIN_CODE_ERRORS, sendLoginCode } from "../../../src/server/loginCode";
import { loginCodeRequestSchema } from "../../../src/shared/schemas";

/** ログインのコードをメールで送る(設計 §4.1)。コードを送る経路はこの API だけ。 */
export const POST = defineHandler.withValidator({ body: loginCodeRequestSchema })(async (
  c,
  { body },
) => {
  const result = await sendLoginCode(
    {
      email: body.email,
      // Cloudflare が付ける接続元の IP。pnpm dev では付かないので、全員が1つの枠を使う。
      ip: c.req.header("cf-connecting-ip") ?? "unknown",
      now: Date.now(),
    },
    (email) => getAuth(c).api.createVerificationOTP({ body: { email, type: "sign-in" } }),
  );
  if (result.ok) {
    return null;
  }
  const { status, message } = LOGIN_CODE_ERRORS[result.reason];
  return c.json({ message }, status);
});
