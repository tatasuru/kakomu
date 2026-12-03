# ADR 0001: 認証は Void の組み込み(void/auth)に Better Auth のプラグインを足して作る

- 日付: 2026-12-03
- ステータス: Proposed(P0-2 の検証で確定する)

## 背景

技術スタックのドキュメント(Claude Docs「買い物×献立アプリ 技術スタック」)は、「Void の組み込み認証で必要なプラグインが使えるか確認できていないため、Better Auth を最初から自前で組み込む」としていた。

必要なのは、メールの6桁コード(`emailOTP`)、Google、グループ(`organization`)の3つ。

## 確かめたこと(2026-12-03、Void 1.12.2)

- `void/auth` は Better Auth を設定して出すもので、ルートの `auth.ts` に `defineAuth(({ defaults }) => ({ ...defaults, ... }))` を置くとオプションを足せる。設定の説明に「provider-specific options, scopes, plugins, or custom OAuth flows は `auth.ts` の `defineAuth` で」とある(`node_modules/void/docs/reference/config.md` の auth)。
- `getAuth(c)` は「`auth.ts` から推論したプラグインの API を含む」Better Auth のインスタンスを返す(`node_modules/void/docs/reference/api/auth.md`)。
- プラグインの表は `void db generate` で migration に入る(`node_modules/void/docs/guide/auth.md` の Database and Migrations)。
- Void が入れている Better Auth は 1.7.29 で、`better-auth/plugins/email-otp` と `better-auth/plugins/organization` を含む。

## 決定

`void/auth` を使い、`auth.ts` に `emailOTP` と `organization` を足す。Google は `void.config.ts` の `auth.providers` で有効にする。

## 理由

1. DB の接続、`/api/auth/*` のルート、セッションの読み出し(`requireAuth`・`getUser`)、ログイン中の応答の `no-store`、Cloudflare でのレート制限を Void が持っている。自前にすると、これを全部書いて保つことになる。
2. Better Auth の表を `@auth-schema` で型付きで引け、アプリの表から外部キーを張れる。
3. Better Auth のバージョンを Void と揃えられる。自前で入れると、Void が内部で使う版と2つ入るおそれがある。

## 確かめていないこと(P0-2 で確かめる)

- 画面側: `void/client` の `createAuthClient` に `emailOTPClient()` と `organizationClient()` を渡して、型が付き、動くか。
- `better-auth/plugins` を `auth.ts` から import するのに、`better-auth` をアプリの依存に足す必要があるか(pnpm は直接の依存でないパッケージを import させない)。足すなら Void と同じ版(1.7.29)に固定する。
- `organization` の `schema.member.additionalFields`(`displayName`)が、Void の生成する表に入るか。
- `organizationLimit` に関数を渡したとき、参加(自前の `addMember`)でも同じ数え方ができるか。
- `/api/auth/*` を許可リストで開けられるか(`hooks.before` か、Better Auth の手前のミドルウェア)。断っても、サーバーの `getAuth(c).api` からは呼べるか。グループの操作を自前の API だけに通すために要る(設計 §4.2)。`disabledPaths` はあるが、完全一致の禁止リストなので使わない(1.7.29 の `dist/api/index.mjs` で確かめた。2026-12-03)。開けたパスの一覧をここに残す。
- 同じアドレスへのコードの送り直しを60秒あける処理と、1日の送信数の上限を、`sendVerificationOTP` の中に置けるか(送信の経路が複数あるため。設計 §4.1)。
- `rateLimit.storage: "database"` で、レート制限の回数が Worker のインスタンスをまたいで数えられるか。D1 の書き込みがどれだけ増えるか。
- `additionalFields` に `input: false` を付けても、サーバーから値を入れられるか。

## 代替案

| 案 | 結論 | 理由 |
|---|---|---|
| Better Auth を自前で組み込む | P0-2 で上のどれかが動かなかったときに切り替える | 動くなら、Void が持っている部分を書き直すだけになる |
| Void の組み込みを使い、グループは自前の表で作る | 不採用 | 役割・メンバーの追加・削除・引き継ぎを書き直すことになる |

## 戻すときの影響

自前に切り替えても、表の形(Better Auth の表)は同じ。変わるのは `auth.ts` とルート、`requireMember` の中で人を取る1行。
