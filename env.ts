import { defineEnv, number, oneOf, string } from "void/env";

// vp build で作った Worker でだけ true になる。vp dev と、void の CLI(deploy の前の確認を含む)は
// Node で env.ts を読むので、import.meta.env が無く true にならない。
const isProdBundle = import.meta.env?.PROD === true;

export default defineEnv({
  // log はコードをサーバーのログに出すローカル専用の値。本番のビルドでは log を Worker の起動で断る(設計 §4.1)。
  EMAIL_MODE: isProdBundle ? oneOf(["resend"]) : oneOf(["log", "resend"]),
  // 下の2つは log でも必須にする。deploy の前の確認は isProdBundle が false の形で必須かを見るので、
  // 「resend のときだけ必須」にすると、値を入れずに deploy が通り、本番でコードを送れなくなる。
  EMAIL_FROM: string(),
  RESEND_API_KEY: string(),
  // 無くても動く。無ければ AI を呼ばず、振り分けは「その他」にする(設計 §8.5)。
  ANTHROPIC_API_KEY: string().optional(),
  // アプリ全体の月の上限(設計 §8.4)。入れるまでは0で、AI を呼ばない。値の決め方は docs/guidelines/environments.md。
  // DISH(料理から)は P3-2 で使う。先に宣言して、void secret put で2つとも入れられるようにしておく。
  AI_APP_MONTHLY_LIMIT_CLASSIFY: number().default(0),
  AI_APP_MONTHLY_LIMIT_DISH: number().default(0),
  // レシピ(docs/specs/dish-recipe.md)。値は秘密ではないので、既定で動くようにする。
  AI_APP_MONTHLY_LIMIT_RECIPE: number().default(8000),
  // Web Push(試作。docs/specs/web-push.md)。3つとも無ければ通知の機能を出さない。鍵は npx web-push generate-vapid-keys で作る。
  // 公開鍵は秘密ではないが、秘密鍵と組で入れ替えるので、同じく void secret で置く(画面には API から渡す)。
  VAPID_PUBLIC_KEY: string().optional(),
  VAPID_PRIVATE_KEY: string().optional(),
  // 配達サーバーが困ったときの連絡先。mailto: か https: の URL。
  VAPID_SUBJECT: string().optional(),
});
