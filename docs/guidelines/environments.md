# 環境とデプロイ

作成日: 2026-12-03 / 更新日: 2026-12-04(本番のドメインを kakomu.app にした)

## 環境

| 環境 | 動かし方 | DB | メール | AI |
|---|---|---|---|---|
| local | `pnpm dev`(http://localhost:5173) | ローカルの D1(`.void/` の中) | 送らず、コードをサーバーのログに出す | `.env` にキーと上限があれば本物の Claude API を呼び、回数を使う。無ければ呼ばず、振り分けは「その他」 |
| prd | `main` への push で GitHub Actions が `void deploy --platform cloudflare` | Cloudflare の D1 | Resend | Claude API |

- stg は作らない。個人開発で、無料枠の中で動かすため。本番に出す前の確認は local で行う。
- 本番のドメインは `kakomu.app`(2026-12-04 に Cloudflare Registrar で取得。更新は年 $14.20)。Worker への割り当ては `void.config.ts` の `routes` に書き、デプロイのたびに Cloudflare に反映される。DNS と証明書は Cloudflare が作る。
- デプロイに使う API トークン(GitHub の `CLOUDFLARE_API_TOKEN`)には、`kakomu.app` のゾーンの Workers Routes Write が要る(`node_modules/void/docs/integrations/cloudflare.md`)。
- `workers.dev` の URL は 2026-12-04 に止めた(`void.config.ts` の `workers_dev: false`)。ログインのセッションと Web Push の購読はオリジンごとなので、`workers.dev` で使っていた人は `kakomu.app` でログインと通知のオンをやり直し、ホーム画面のアイコンも置き直す。プレビュー URL(`preview_urls`)は、デプロイ後の起動確認に使うので残す。
- ログインの baseURL と trustedOrigins は、Void がリクエストのオリジンから決める(`node_modules/void/dist/better-auth-shared-*.mjs`)。ドメインを変えても `auth.ts` は直さなくてよい。

## 環境変数

名前・型・必須かは `env.ts` に書く(`node_modules/void/docs/guide/env-vars.md`)。値は、ローカルは `.env`(コミットしない)、本番は `void secret put <NAME>`。

| 名前 | 用途 | 秘密 |
|---|---|---|
| `AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET` | Google でログイン | ○ |
| `BETTER_AUTH_SECRET` | セッションの署名。本番は Void がデプロイ時に作る | ○ |
| `RESEND_API_KEY` | ログインのコードの送信。`log` のときは使わない | ○ |
| `EMAIL_FROM` | 送信元(例: `KAKOMU <noreply@mail.kakomu.app>`)。`log` のときは使わない | |
| `EMAIL_MODE` | `log`(ローカル)/ `resend`。本番では `resend` 以外を受け付けない([mvp-design §4.1](../specs/mvp-design.md#41-ログインf-1)) | |
| `ANTHROPIC_API_KEY` | Claude API。任意で、無ければ AI を呼ばない | ○ |
| `AI_APP_MONTHLY_LIMIT_DISH` | アプリ全体の月の「料理から」の上限([mvp-design §8.4](../specs/mvp-design.md#84-上限))。既定は0(呼ばない)。P3-2 で使う | |
| `AI_APP_MONTHLY_LIMIT_RECIPE` | アプリ全体の月のレシピの上限([dish-recipe](../specs/dish-recipe.md))。既定は8000なので、入れなくてよい | |
| `AI_APP_MONTHLY_LIMIT_CLASSIFY` | アプリ全体の月の振り分けの上限(同上)。既定は0(呼ばない) | |

- `EMAIL_MODE`・`EMAIL_FROM`・`RESEND_API_KEY` は `env.ts` で必須にしてある。ローカルの `.env` にも3つとも要る。`EMAIL_MODE=log` なら Resend を呼ばないので、`EMAIL_FROM` と `RESEND_API_KEY` は形だけの値でよい(例: `EMAIL_FROM=dev@example.com`、`RESEND_API_KEY=unused`)。1つでも無いと、Worker が起動時の env の確認で止まり、`pnpm dev` ではすべてのリクエストが 500 になる(2026-12-03 に確かめた)。
- `EMAIL_FROM` と `RESEND_API_KEY` を「`resend` のときだけ必須」にはしない。`void deploy` の前の確認は `env.ts` を Node で読むので、`import.meta.env.PROD` が true にならない形で必須のキーを決める。条件付きにすると、本番に値が無くても deploy が通り、コードを送れなくなる。
- `vp preview` では、シェルで渡した `BETTER_AUTH_SECRET` が Worker に届かず、すべてのリクエストが 500 になる。ビルドが Worker の設定の `secrets.required` に `env.ts` の必須のキーだけを書き、`BETTER_AUTH_SECRET` は `void deploy` のビルドでだけ足すため(`node_modules/void/dist/index.mjs`)。P0-2b の確認では、`env.ts` に `BETTER_AUTH_SECRET: string()` を一時的に足してビルドし直し、Worker に届くようにした。
- `ANTHROPIC_API_KEY` は任意、2つの上限は既定が0。キーが無い、または上限が0のときは AI を呼ばず、振り分けは「その他」にする(追加は止めない)。どれも入れずに `pnpm dev`・CI・`void deploy` が通る。AI を使うには、キーと上限の両方を入れる。
- 上限は秘密ではないが、Void は `env.ts` に書いたサーバーの値をすべて Worker の secret として扱うので、本番は `void secret put` で入れる(`node_modules/void/docs/guide/env-vars.md`)。
- 秘密値は `.env`・`.dev.vars` に置き、Claude Code からは読まない(`.claude/settings.json` の deny)。
- `void secret`・`void deploy`・`void db ... --remote` は実行前に確認が出る設定にしてある。

## AI の上限の値

`AI_APP_MONTHLY_LIMIT_*` は、月の予算を1回あたりの料金で割って決める。

```
上限 = 割り当てた予算 ÷ (1回の料金 × 余裕の倍率)
1回の料金 = 入力のトークン数 × 入力の単価 + 出力のトークン数 × 出力の単価
```

| 値 | 中身 | 出どころ |
|---|---|---|
| 月の予算 | 100クレジット = 100ドルとして計算 | 推測。CLAUDE.md の「月100クレジット」を、Max プランに付く月100ドルの API クレジットと読んだ([API credits](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers))。違えば予算の行だけ直す |
| Haiku 5.5 の単価 | 入力 0.10ドル / 100万トークン、出力 0.50ドル / 100万トークン(プロンプトが10万トークン以下のとき) | 実測ではなく料金表の値([Pricing](https://platform.claude.com/docs/en/about-claude/pricing)、2026-12-03 に確認) |
| 振り分けのトークン数 | 入力 500、出力 40 | 推測。指示と品目名で約150、返事の形(単位21個と売り場の enum)で約300、端数を足して500。`@ai-sdk/anthropic` は Haiku 5.5 で `output_config.format` の構造化出力を使うので、ツールの指示(286トークン)は掛からない。考えるのを切っているので(`thinking: disabled`)、出力は JSON 1つ |
| 料理からのトークン数 | 入力 1,000、出力 1,500 | 推測。材料25件まで × 1件あたり約60。P3-2 で考えさせない(`thinking: disabled`)と決め、出力は `maxOutputTokens` の3,000で打ち切る。3,000まで出しても1回 0.0016ドルで、20,000回で32ドル。割り当ての40ドルに収まる |
| 余裕の倍率 | 2 | トークン数が推測なので、倍まで外れても予算に収まるようにした |
| 予算の割り当て | 振り分け 10ドル、料理から 40ドル、レシピ 10ドル | 決めた値。API のクレジットはほかの用途と同じ残高から引かれるので、4割を残す |

| 上限 | 1回の料金(推測) | 計算 | 入れる値 |
|---|---|---|---|
| `AI_APP_MONTHLY_LIMIT_CLASSIFY` | 500 × 0.10/100万 + 40 × 0.50/100万 = 0.00007ドル | 10 ÷ (0.00007 × 2) ≈ 71,000 | 50000(切り下げ) |
| `AI_APP_MONTHLY_LIMIT_DISH` | 1,000 × 0.10/100万 + 1,500 × 0.50/100万 = 0.00085ドル | 40 ÷ (0.00085 × 2) ≈ 23,500 | 20000 |
| `AI_APP_MONTHLY_LIMIT_RECIPE` | 700 × 0.10/100万 + 1,000 × 0.50/100万 = 0.00057ドル(トークン数は推測) | 10 ÷ (0.00057 × 2) ≈ 8,800 | 8000(`env.ts` の既定) |

- 3つを使い切ったときの料金は、推測のトークン数で 50,000 × 0.00007 + 20,000 × 0.00085 + 8,000 × 0.00057 = 約25ドル。トークン数が推測の3倍でも約75ドルで、100ドルに収まる。
- 振り分けの 50,000 回は、グループごとの1日50回(§8.4)を毎日使い切るグループが約33あるときの量。
- トークン数は推測のまま。本番で呼び始めたら Claude Console の Cost の画面で1回あたりを測り、この表の推測の行を実測に置き換えて、上限を計算し直す。
- 料金表が変わったら単価の行を直す。

## 外部サービスの準備(ユーザーが行う)

| サービス | すること |
|---|---|
| Google Cloud | OAuth クライアントをつくる。承認済みのリダイレクト URI に `http://localhost:5173/api/auth/callback/google` と本番の `https://kakomu.app/api/auth/callback/google` |
| Resend | API キーをつくる。送信用のサブドメイン(例: `mail.kakomu.app`)を登録し、指示された DNS レコードを Cloudflare に足す。通ったら `EMAIL_FROM` をそのドメインの宛先にする |
| Anthropic | API キーをつくる。月の上限(コンソールの Spend limit)を設定する |
| Cloudflare | `CLOUDFLARE_API_TOKEN` を GitHub の Secrets に入れる(済み) |

## 無料枠

| サービス | 無料枠 | 超えたら | 出典 |
|---|---|---|---|
| Cloudflare Workers | 1日10万リクエスト、1回あたり CPU 10ms | その日はリクエストが失敗する | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Cloudflare D1 | 1日に読み取り500万行・書き込み10万行、保存5GB | その日はクエリが失敗する | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |
| Durable Objects(`void/live`) | SQLite の DO だけ。1日にリクエスト10万、起きている時間 13,000 GB 秒(128MB × 経過時間で数える)、行の読み取り500万・書き込み10万、保存5GB。UTC 0時に戻る | その種類の操作がエラーになる(課金はされない) | [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)、[limits](https://developers.cloudflare.com/durable-objects/platform/limits/)(2026-12-03 に確認) |
| Resend | 1日100通、月3,000通 | 送信が失敗する | [Resend sending limits](https://resend.com/docs/knowledge-base/resend-sending-limits) |
| Claude API | 月100クレジット(ユーザーの枠) | — | — |

数字は技術スタックのドキュメント(2026-12-03 時点)から写した。変わることがあるので、上限に近づいたら出典を開き直す。

## デプロイ

- `main` に push すると本番に出る(migration も流れる)。作業はブランチで行い、`git push` はユーザーの確認を取ってから。
- migration は、前のバージョンのコードでも壊れない形にする([database-rules](./database-rules.md#スキーマと-migration))。
- 戻すときは `void project rollback`(確認が出る)。DB の migration は戻らないので、戻したコードが新しい列で壊れないかを先に見る。

### migration の流れ

1. `db/schema.ts`(または `auth.ts` のプラグイン)を変える。
2. `pnpm void db generate` で migration の SQL を作り、読んでからコミットする。
3. `pnpm void db migrate` でローカルの D1 に当て、`pnpm dev` で確かめる。
4. `main` に入ると、`void deploy` が本番の D1 に未適用の migration を当てる。スキーマが変わっているのに migration がないときは、デプロイが止まる。

- `void db push`(migration を作らずに当てる)はローカルで試すときだけ使う。本番に向けては使わない。
- どの migration が当たっていないかは `void db status` で見る。本番を見るときは `--remote` を付ける(確認が出る)。

### DB を戻す

- `void deploy` は migration を当てる前に D1 の復元点を残し、戻すためのコマンド(`void db restore --bookmark <b>`)をログに出す。デプロイのログから控えておく。
- `void db restore` で戻すと、復元点より後に書かれたデータ(ユーザーが足した品目など)は消える。migration が壊れたときなど、ほかに手がないときだけ使う。
- 戻す前に、そのとき本番で動いているコードが、戻した後のスキーマで動くかを見る。動かないなら、先に `void project rollback` でコードを戻す。
- `void db restore` は `.claude/settings.json` で実行前に確認が出る設定(ask)にしてある。
