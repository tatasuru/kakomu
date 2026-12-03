/** コードを送れなかったときの文言のうち、サーバーの文言が届かなかった(通信の失敗など)ときに出すもの。 */
export const SEND_FAILED_MESSAGE = "送れませんでした。時間をおいてもう一度";

/** コードでのログインに失敗したときに出すもの。`dead` は、そのコードがもう通らない(再送が要る)こと。 */
export type VerifyError = { message: string; dead: boolean };

// キーは Better Auth の emailOTP のエラーコード(better-auth/dist/plugins/email-otp/error-codes.mjs)。
const VERIFY_ERRORS = {
  INVALID_OTP: { message: "コードが違います。メールをもう一度確認してください。", dead: false },
  OTP_EXPIRED: {
    message: "コードの期限(10分)が切れました。コードを再送してください。",
    dead: true,
  },
  TOO_MANY_ATTEMPTS: {
    message: "間違いが続いたので、このコードは使えなくなりました。コードを再送してください。",
    dead: true,
  },
} satisfies Record<string, VerifyError>;

function isKnownCode(code: string): code is keyof typeof VERIFY_ERRORS {
  return Object.hasOwn(VERIFY_ERRORS, code);
}

const UNKNOWN_VERIFY_ERROR: VerifyError = {
  message: "ログインできませんでした。時間をおいてもう一度",
  dead: false,
};

export function verifyErrorMessage(code: string | undefined): VerifyError {
  return code !== undefined && isKnownCode(code) ? VERIFY_ERRORS[code] : UNKNOWN_VERIFY_ERROR;
}
