// 解釈の基準にする仮のオリジン。.invalid は名前解決されないドメイン(RFC 6761)なので、実在のサイトと一致しない。
const BASE_ORIGIN = "https://kakomu.invalid";

/**
 * ログイン後の戻り先を、同じオリジンのパスだけに絞る(architecture の「認証と権限」)。
 * 文字列の先頭では判定しない。`/\evil.example` や `/\t/evil.example` は、ブラウザが `//evil.example` と読むため。
 * URL として解釈し、オリジンが変わらないときだけ `pathname + search + hash` を返す。それ以外は `/`。
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== "string" || value === "") {
    return "/";
  }
  let url: URL;
  try {
    url = new URL(value, BASE_ORIGIN);
  } catch {
    return "/";
  }
  if (url.origin !== BASE_ORIGIN) {
    return "/";
  }
  // `/.//evil.example` は解釈すると pathname が `//evil.example` になる。返すと別のホストとして読まれる。
  if (url.pathname.startsWith("//")) {
    return "/";
  }
  return url.pathname + url.search + url.hash;
}

/** 未ログインのときに送るログインの画面の URL。戻り先 `returnTo` を `redirect` に入れる。 */
export function loginPath(returnTo: string): string {
  return returnTo === "/" ? "/login" : `/login?redirect=${encodeURIComponent(returnTo)}`;
}
