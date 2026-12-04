import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { organization } from "better-auth/plugins/organization";
import { defineAuth } from "void/auth";
import { isAllowedAuthPath } from "./src/server/authAllowlist";
import { MAX_GROUPS_PER_USER } from "./src/shared/myGroups";

// 設定の中身は設計 §4.1(ログイン)と §4.2(グループ)。
export default defineAuth(({ defaults }) => ({
  ...defaults,
  emailAndPassword: { enabled: false },
  hooks: {
    // ブラウザから HTTP で届いたときだけ、許可リストのエンドポイントに絞る(設計 §4.2)。
    // サーバーの getAuth(c).api からの呼び出しは request を持たないので、ここでは断らない。
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.request && !isAllowedAuthPath(ctx.path)) {
        throw new APIError("NOT_FOUND");
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        // コードで新しく登録した人は name が "" になるので、メールアドレスの @ より前を入れる。
        before: async (user) => ({ data: { name: user.name || user.email.split("@")[0] } }),
      },
    },
  },
  plugins: [
    emailOTP({
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      storeOTP: "hashed",
      // コードを送るのは自前の POST /api/login/code だけ。Better Auth の送信の経路は許可リストで閉じている。
      // ここに来たら閉じ忘れなので、送らずに投げる。Better Auth は例外をログに出し、HTTP では 200 を返す。
      async sendVerificationOTP() {
        throw new Error(
          "auth: Better Auth の経路からはコードを送らない。送るのは POST /api/login/code だけ",
        );
      },
    }),
    organization({
      creatorRole: "owner",
      organizationLimit: async (user) => {
        // groups.ts は @auth-schema を読むので、フックの中で読み込む(node_modules/void/docs/guide/auth.md の Customization)。
        const { countMyGroups } = await import("./src/server/groups");
        return (await countMyGroups(user.id)) >= MAX_GROUPS_PER_USER;
      },
      schema: {
        organization: {
          additionalFields: {
            // あとで変えない。変えると organization を作り直す migration が出て、子の行が cascade で消える。
            liveEpoch: { type: "number", required: true, defaultValue: 0, input: false },
          },
        },
        member: {
          additionalFields: {
            // グループをつくった・入った直後に drizzle で入れるので、行を作る時点では空。
            displayName: { type: "string", required: false, input: false },
            // src/shared/avatars.ts のどれか。displayName と同じく、行を入れた直後か同じ文で入れる。
            avatar: { type: "string", required: false, input: false },
          },
        },
      },
    }),
  ],
}));
