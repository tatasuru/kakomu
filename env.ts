import { defineEnv, oneOf, string } from "void/env";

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
});
