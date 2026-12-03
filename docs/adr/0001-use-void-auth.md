# ADR 0001: 認証は Void の組み込み(void/auth)に Better Auth のプラグインを足して作る

- 日付: 2026-12-03
- ステータス: Accepted(2026-12-03 の試作で前提を確かめた。下の「試作で確かめたこと」)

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

## 試作の前に確かめていなかったこと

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

## 試作で確かめたこと(2026-12-03、Void 1.12.2・Better Auth 1.7.29)

上の「確かめていないこと」を、使い捨ての試作で `pnpm dev` とローカル D1 を使って確かめた。

| 前提 | 結果 | 決めたこと |
|---|---|---|
| `better-auth` を直接の依存に足す必要 | 要る。足さないと `void prepare` が `Cannot find module 'better-auth/plugins/email-otp'` で止まる | `1.7.29` に固定して足す。Void の `package.json` は `^1.7.27` なので、Void を上げるときは一緒に上げる |
| 画面の `createAuthClient` にプラグイン | 動く。型も付く(存在しないメソッドは TS2339) | `src/client/auth.ts` で渡す |
| `additionalFields` が migration に入るか | 入る(`member.displayName`・`organization.liveEpoch`)。`defaultValue` は SQL の DEFAULT にならない | 設計 §4.2 |
| `input: false` でもサーバーから入れられるか | `createOrganization`・`addMember` の body では捨てられる。drizzle の update では入る | 作った直後に drizzle で入れる2段にする |
| `/api/auth/*` を許可リストで開ける | `middleware/` で動く。`hooks.before` でも断れるが、D1 の文が倍になる。`routes/api/auth/...` に置く上書きは効かない。サーバーの `getAuth(c).api` は断られない | `middleware/01.auth-allowlist.ts`。開けるパスは設計 §4.2 |
| `sendVerificationOTP` の中で送信を絞る | **成り立たない**。中の例外は HTTP で 200 になり、呼ばれた時点で新しいコードの行が入っている | 自前の `POST /api/login/code` で絞り、`createVerificationOTP` でコードを受け取って送る(設計 §4.1) |
| `rateLimit.storage: "database"` | 動くが、ブラウザから届くすべての `/api/auth/*` に D1 の読み1・書き1が足される | 使わない。IP ごとの制限は `login_code_send` で数える |
| `organizationLimit` を参加でも使えるか | `(user) => boolean` で、`createOrganization` の中でだけ呼ばれる。`addMember` は呼ばない | 参加では自前で `countMyGroups` を呼ぶ |

ほかに分かったこと:

- `auth.providers` を空にすると Void が "must not be empty" で断る。
- emailOTP で新しく登録すると、`user.name` は `""` になる。`databaseHooks.user.create.before` で入れる(P0-2a)。
- 開けたパスの一覧は、P0-2a で本物の許可リストを入れたときにここへ書き足す。

自前の Better Auth に切り替える理由はなかった。成り立たなかった2点(`sendVerificationOTP` で絞ること、`routes/` での上書き)は、同じ Better Auth 1.7.29 を自前で入れても同じく成り立たない。
