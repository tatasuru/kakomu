# DB のルール(D1 + Drizzle)

作成日: 2026-12-03 / 更新日: 2026-12-03

表の一覧と列は [mvp-design §5](../specs/mvp-design.md#5-データ)。ここには、表を足す・変えるときに守ることを書く。

## スキーマと migration

- アプリの表は `db/schema.ts` に Drizzle で書く。`void/schema-d1` から import する。
- Better Auth の表(`user`・`session`・`account`・`verification`・`organization`・`member`・`invitation`)は Void が生成する(`.void/better-auth-schema.ts`)。参照するときは `@auth-schema` から import する。`db/schema.ts` に書き写さない。
- 列を足す・変えたら `pnpm void db generate` で migration を作り、生成された SQL を読んでからコミットする。`auth.ts` のプラグインを変えたときも同じ(Better Auth の表の変更も、この migration に入る)。
- 適用済みの migration は書き換えない。直すときは新しい migration を足す。
- `db/migrations/meta/` は生成物。手で直さない。
- `main` に push すると、GitHub Actions の `void deploy` が本番に migration を流す。列の削除・名前の変更は、古いコードが動いている間も壊れない順(足す → コードを替える → 消す)で、別々の PR に分ける。

## グループで分ける

- グループの本体は Better Auth の `organization` 表。アプリのコードでは group と呼び、Better Auth の API を呼ぶ所だけ `organizationId: groupId` のように読み替える。
- `group` は SQL の予約語(`GROUP BY`)なので、表の名前にしない。`group_id`・`group_invite` のように、列名や接頭辞として使う。
- グループにぶら下がる表は、すべて `group_id`(`organization.id` への外部キー)を持つ。
- 読み書きのクエリには必ず `eq(table.groupId, groupId)` を付ける。`groupId` は `requireMember` を通した値だけを使う。
- グループをまたぐ表は `dish_cache`、`ai_usage` のアプリ全体の行(`__app__`)、`ai_user_usage`、`email_quota`、`login_code_send`、`join_attempt` だけ。どれもグループのデータを持たない。
- 画面がつくった id で insert するときは、`onConflictDoUpdate({ target: id })` や `INSERT OR REPLACE` を使わない。主キーはグループをまたいで1つなので、ほかのグループの行を上書きしてしまう。先に `id` と `group_id` で引き、無ければ insert し、衝突したらエラーにする。
- ほかの表を指す id(`store_id` など)を画面から受け取ったら、同じグループの行かを確かめる。外部キーは行があるかしか見ない。

## 型と値

| 種類 | 型 | 決まり |
|---|---|---|
| ID | `text` | `crypto.randomUUID()`。Better Auth の表も text の ID |
| 時刻 | `integer` | UTC の Unix ミリ秒。列名は `*_at` |
| 真偽 | `integer({ mode: "boolean" })` | |
| 列挙 | `text({ enum: [...] })` | 値の一覧は `src/shared/` の定数から渡し、画面と同じものを使う |
| 数量 | `real` | 0.5 刻みまで。比べるときは `Math.round(x * 2) / 2` でそろえてから |

- 文字数などの条件は `src/shared/schemas.ts` の Zod に書き、API の入口で検証する。D1 に `check` 制約は付けない(Drizzle の D1 で migration に出しにくいため。入口の検証を必ず通す)。
- 入力の前後の空白は、保存の前に取り除く。

## 複数の書き込み

- D1 は対話的なトランザクションを使えない。複数の書き込みは `db.batch([...])` で1回にまとめる(batch の中は全部成功か全部失敗)。
- 「読んでから書く」処理(上限の確認、同じ品目のまとめ)は、1つの SQL の条件に入れる。例: `update ai_usage set dish_count = dish_count + 1 where group_id = ? and month = ? and dish_count < 60 returning dish_count`。読んだ値を画面やコードで比べてから書かない(同時に押されたときに上限を超えるため)。
- 品目のまとめ(F-4.4)も、`name_key`・`unit`・`status` が同じ行への `update ... set quantity = quantity + ?` を先に試し、0行なら `insert` する。

## 外部キー

- D1 は外部キーの制約を既定で効かせる(Cloudflare の D1 のドキュメント「Foreign keys」)。ローカルで `PRAGMA foreign_keys` は 1 で、`organization` の行を消すと `ON DELETE CASCADE` の `member`・`store` の行も消えた(2026-12-03 の P0 の試作)。
- **表を作り直す migration に気をつける。** drizzle-kit は列の変更で `PRAGMA foreign_keys=OFF` と表の作り直しを出すが、D1 では OFF が効かず、親を消した時点で子の行が cascade で消える(P0 の試作で `member`・`store` が全部消えた)。Void は `-- void:allow-destructive` が無いと当てないので、その行を足す前に SQL に `DROP TABLE` か作り直しが無いかを読む。
- グループの削除は、cascade に頼らずアプリから各表の行を消す([mvp-design §5.4](../specs/mvp-design.md#54-抜けた人消したグループ))。

## 読み取りの量

D1 の無料枠は1日に読み取り500万行・書き込み10万行。

- 一覧のクエリには索引を使う条件を付ける。`explain query plan` で `SCAN` になっていないかを見る。
- 履歴は14日ずつ読む。全件を一度に読まない。
- 候補(F-3.2)のために、入力のたびに DB を引かない(グループの `item_memory` をリストの loader でまとめて返し、画面で絞り込む)。

## 書き出したデータ

- 本番の D1 には、セッションのトークンが平文で入っている([mvp-design §4.1](../specs/mvp-design.md#41-ログインf-1))。漏れると、期限が切れるまで、その人としてログインできてしまう。
- 本番の D1 を書き出したファイル(`void db ... --remote` の書き出し、バックアップ)は、人に渡さない、リポジトリに入れない、使い終わったら消す。
- 調べものに本番のデータが要るときは、`session`・`verification`・`account` の表を除いて書き出す。
- 漏れたおそれがあるときは、`session` 表の行をすべて消す(全員がログアウトされ、もう一度ログインすれば元に戻る)。

## ローカルの仮データ

- `pnpm void db seed` は DB を空にしてから `db/seed.ts` を入れる。ローカル専用。
- 仮のユーザーはメールのコードでログインする(ローカルではコードがサーバーのログに出る)。
