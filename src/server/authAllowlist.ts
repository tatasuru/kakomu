/**
 * ブラウザから呼んでよい Better Auth のエンドポイント(設計 §4.2)。`/api/auth` より後ろのパスで書く。
 * グループの操作は自前の API だけを通すので、`/organization/*` は一覧と切り替えだけを開ける。
 */
const ALLOWED_AUTH_PATHS: ReadonlySet<string> = new Set([
  "/sign-in/email-otp",
  "/get-session",
  "/sign-out",
  "/organization/list",
  "/organization/set-active",
]);

/**
 * 許可リストのパスと完全に一致するときだけ true を返す。auth.ts の hooks.before が、エンドポイントのパス(ctx.path)を渡す。
 * 末尾のスラッシュや大文字などをそろえない。そろえた値と Better Auth が読む値がずれると、許可していないパスが通るおそれがある。
 */
export function isAllowedAuthPath(path: string): boolean {
  return ALLOWED_AUTH_PATHS.has(path);
}
