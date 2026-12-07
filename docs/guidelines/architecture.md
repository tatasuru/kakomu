# アーキテクチャ

作成日: 2026-12-03 / 更新日: 2026-12-03

Void(Vite + Hono)の1つのアプリを Cloudflare Workers に載せる。画面は Vue のページ、サーバーの処理は `routes/` と `pages/*.server.ts`、データは D1。機能の仕様は [mvp-design](../specs/mvp-design.md)。

## 構成

```
auth.ts                 # Better Auth の設定(defineAuth。emailOTP・organization)
env.ts                  # 環境変数の名前・型・必須か
void.config.ts          # Void の設定(auth.providers・routing など)
db/
  schema.ts             # アプリの表(Drizzle)。一部は schema/ に分ける。Better Auth の表は @auth-schema に生成される
  seed.ts               # ローカル専用の仮データ
  migrations/           # void db generate で作る SQL
pages/                  # 画面(Vue)と、その loader / action(*.server.ts)
  login/  groups/  g/[groupId]/
routes/
  api/                  # 画面から fetch する API
    groups.ts  join.ts
    g/[groupId]/          # グループの中の API(invite・items・stores・members・dish・ai-usage)
  join/[code].ts        # 招待リンク。ログインさせてから C2 の参加のタブ(/groups/new?code=)へ送る
  live.ts               # void/live の接続(GET)と購読の変更(POST)
middleware/             # 全リクエストに効くミドルウェア(番号順)
crons/                  # 定期処理(削除した品目・古いキャッシュの掃除)
src/
  shared/               # 画面とサーバーの両方で使う純関数(正規化・単位・入力の読み取り・スキーマ・時刻)
  dictionary/           # 共通の辞書(定数)
  server/               # サーバー専用(権限・振り分け・AI・メール・live)
  client/               # 画面専用(composable・コンポーネント)
public/                 # manifest.webmanifest・sw.js・アイコン
tests/                  # テスト(routes/ と pages/ に置くとルートになるため、ここか src/ に置く)
```

- `src/shared/` は副作用を持たない。DB・`void/*` のサーバー機能・ブラウザの API を import しない。単体テストはここに集める。
- `src/server/` は画面から import しない。秘密値(`ANTHROPIC_API_KEY`・`RESEND_API_KEY`)を使うコードはここだけに置く。画面のバンドルに入っていないかは、`pnpm build` の後に `dist/client` を秘密値の名前で grep して確かめる(テスト戦略に書く)。
- `routes/` と `pages/*.server.ts` のハンドラは薄くする。入力の検証 → `requireMember` → `src/server/` の関数を呼ぶ、の順にする。

## 画面とサーバーの分担

| 処理 | 置き場所 | 理由 |
|---|---|---|
| 最初の表示に要るデータ | ページの `loader` | サーバー描画で、開いてすぐ使えるようにする |
| フォームで送るもの(グループをつくる・売り場の編集など) | ページの `action` か `routes/api/` | 送信中はボタンを止めて、文言を「〜しています…」に替える([screen-rules §3](./screen-rules.md#3-ボタンと読み込み)) |
| リストの操作(追加・購入済みなど) | `routes/api/g/[groupId]/items` を `fetch` | 楽観的更新をするため。ページの遷移を伴わない |
| 料理から | `routes/api/g/[groupId]/dish` | AI の返事を流すため(`useObject`) |
| ほかのメンバーの変更 | `routes/live.ts`(SSE) | §「リアルタイム」 |

`fetch` は `void/client` のものを使う(`routing.typedRoutes` で URL と型が付く)。

## 認証と権限

- 認証は `void/auth`(Better Auth 1.7 系)。プラグインは `auth.ts` の `defineAuth` で足す。経緯は [ADR 0001](../adr/0001-use-void-auth.md)。
- グループは Better Auth の organization。役割は `owner` と `member` だけ。
- グループの操作(つくる・参加・メンバーの追加と削除・役割の変更・削除)は自前の API だけを通す。Better Auth の `/api/auth/*` は許可リストで開け、リストにないパスは 404 にする(`disabledPaths` の禁止リストにしない。[mvp-design §4.2](../specs/mvp-design.md#42-グループorganization))。Better Auth の版を上げたら、増えたパスが閉じたままかを確かめる。
- **権限の判定は `src/server/access.ts` の `requireMember` / `requireOwner` だけで行う**。ページの loader だけは、404 にせず `/` へ送るために同じファイルの `findMember` を使う(`src/server/page.ts` の `loadGroupPage`)。セッションの `activeOrganizationId` は権限に使わない(URL の `groupId` を信じて、毎回 `member` 表を引く)。
- グループにぶら下がる表のクエリには、必ず `group_id` の条件を付ける。品目などの id だけで引かない。
- 未ログインで要ログインのページを開いたら、`requireAuth(c, { throwRedirect })` でログインの画面へ送り、今の URL を `?redirect=` に入れる(`src/server/page.ts` の loader。`/g/:groupId` の下は `loadGroupPage` がメンバーかも確かめ、メンバーでなければ `/` へ送る)。ログイン後に戻す先は `src/shared/redirect.ts` の `safeRedirect` で確かめる。文字列の先頭だけで判定しない(`/\evil.example` や、タブ・改行を挟んだ `/\t/evil.example` は、ブラウザが `//evil.example` と読む)。決まった仮のオリジンを基準に `new URL` で解釈し、`origin` がその仮のオリジンのままのときだけ `pathname + search + hash` を使う。それ以外と、パスが `//` で始まるもの(`/.//evil.example` は解釈すると `//evil.example` になる)は `/` にする。
- 画面から受け取る値は Zod の `.strict()` で、受け取ってよい項目だけにする。`groupId` は URL の値、作った人・時刻などはサーバーが入れる。ほかの表の id(`storeId` など)は、同じグループのものかを確かめる([mvp-design §6.6](../specs/mvp-design.md#66-操作と楽観的更新))。
- POST などの書き込みは、ほかのオリジンからだとセッションが付かない(Void の既定。`trustedOrigins` を足さない)。

## リアルタイム

- `void/live` を使う。トピックは `group:<groupId>:<liveEpoch>` の1種類。`onSubscribe` でメンバーかと `liveEpoch` が今の値かを確かめる。メンバーを外したら `liveEpoch` を上げ、外された人の古い購読に何も届かないようにする。
- void/live は D1 を見張らない。品目を書き換えたら、`src/server/items.ts`・`addItem.ts` の書き込み関数の中で必ず publish する。ハンドラから `item` 表を直接書かない。
- SSE は画面が前面にある間だけつなぐ(`visibilitychange`)。つないでいる間は Durable Objects の無料枠を使うため([mvp-design §7.4](../specs/mvp-design.md#74-費用))。
- 届くのは「最大1回」。画面は再接続時とタブが前面に戻ったときに読み直す。通知だけに頼る作りにしない。
- 詳細は [mvp-design §7](../specs/mvp-design.md#7-ほかのメンバーへの反映f-310)。

## AI

- AI SDK(`ai`・`@ai-sdk/anthropic`、画面は `@ai-sdk/vue`)で Claude API を呼ぶ。バージョンは固定する(`^` を付けない)。
- 呼ぶのは「料理から」「品目の振り分け」「レシピ」([dish-recipe](../specs/dish-recipe.md))の3か所だけ。どれも `src/server/ai/` に置き、ほかから Claude API を呼ばない。
- 送るのは品目名・料理名・売り場名と、人数・分量だけ。プロンプトに表示名・メールアドレス・グループの名前を入れない。
- 返事は Zod で検証する。売り場はグループの売り場の中からだけ選ばせる。
- 呼ぶ前に利用回数を増やし、上限を超えるなら呼ばない([mvp-design §8.4](../specs/mvp-design.md#84-上限))。回数を戻すのは Anthropic の API がエラーを返したときだけ。利用者が接続を切ったときは戻さない。
- Workers の CPU 10ms の制限は、AI の返事を待つ時間には数えない。Zod の検証と JSON の組み立てで超えないかは、P3 の検証で測る。

## メール

- Resend の HTTP API を `fetch` で呼ぶ(`src/server/email.ts`)。SDK は入れない(Workers で動く `fetch` 1回で足りるため)。経緯は [ADR 0002](../adr/0002-resend-for-email.md)。
- 送るのはログインのコードだけ。招待はリンクを画面から共有する(メールは送らない)。
- ローカルでは Resend を呼ばず、コードをサーバーのログに出す(`env.EMAIL_MODE === "log"`)。

## 時刻

- DB には UTC の Unix ミリ秒を入れる。
- 「今日」「今月」は JST で決める。`src/shared/time.ts` の `jstDayStart` / `jstMonth` を使い、`new Date().getDate()` などの実行環境のタイムゾーンに依存する書き方をしない(Workers は UTC で動く)。
- 画面の表示は `Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo" })`。
