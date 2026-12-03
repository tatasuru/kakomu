@AGENTS.md

# KAKOMU

家族や夫婦が1つの買い物リストを共有するアプリ。料理名を入れると AI が材料を出し、そのままリストに追加できる。スマホファーストの PWA で、PC 表示にも対応する。個人開発なので、運営費は月0円(Cloudflare・Resend の無料枠、Claude API は月100クレジット)に収める。

要件は [KAKOMU 要件定義書](https://claude.ai/artifact/1xzqDdackmMo8YRcQxGi7a)(Claude Docs。読むときは Claude Docs の MCP を使う)にある。機能 ID(F-3.5 など)と未決事項はそちらを見る。

## 技術スタック

導入済み: Void 1.12(Vite+ / Cloudflare Workers)、Vue 3 + TypeScript、Hono、D1 + Drizzle(`void/db`)、Zod 4、oxlint(`@cloudflare/oxlint-config`)。

予定: Better Auth(organization 機能。Google とメールの6桁コードでログイン)、Resend、AI SDK 経由の Claude API、Tailwind CSS。入れるときは Void のドキュメント(`node_modules/void/docs/guide/auth.md`、`email.md`、`ai.md`)を先に読み、Void の機能で済むかを確かめる。

## Commands

Node と pnpm は mise が `mise.toml` で固定している。非対話シェルでは自動で切り替わらないため、`mise exec -- <command>` で実行する(複数なら `mise exec -- bash -c '...'`)。グローバルの node・pnpm で動かすと、CI とバージョンがずれる。

- 開発サーバ: `pnpm dev`
- 確認: `pnpm check`(整形・lint)/ `pnpm typecheck`(`tsc --noEmit`)。整形は `pnpm check --fix` で直す
- DB: `db/schema.ts` を変えたら `pnpm void db generate` で migration を作る。ローカルを作り直すのは `pnpm void db seed`(リセットしてから `db/seed.ts` を入れる)
- Void の CLI は `node_modules/void/docs/reference/cli.md` を見る

編集のたびに PostToolUse フックがそのファイルを oxlint にかけ(`scripts/claude-post-edit.sh`)、ターンの終わりに Stop フックが TS / Vue の変更があれば `check` と `typecheck` を通す(`scripts/claude-stop-check.sh`)。`.vue` のテンプレートは `tsc` では型検査されない(vue-tsc は未導入)。

## Conventions

- 箱(organization)がデータの単位。業務データはすべて箱にぶら下げ、読み書きのたびにその人がその箱のメンバーかを確かめる。ほかの箱のデータは読めず、書けない。
- AI を呼ぶのは「料理から」と「品目の振り分け」の2か所だけ。返事は JSON で受け取り、売り場はその箱の売り場の中から選ばせる。振り分けの結果は `item_memory` に保存し、同じ品目で AI を呼ぶのは箱ごとに1回にする。AI が失敗しても上限を超えても、リストへの追加は止めない(売り場は「その他」にする)。
- AI に送るのは品目名・料理名・売り場名だけ。メールアドレスや表示名は送らない。
- 品目名は全角半角・カタカナひらがな・空白の違いをそろえてから覚える。「牛乳」と「ぎゅうにゅう」は同じ品目、「牛乳」と「低脂肪乳」は別の品目。
- 履歴専用のテーブルは作らない。購入済みの `item` と `dish_log` から出す。
- 品目の追加・購入済みは押した瞬間に画面に出し、保存は裏で行う。待ちが入るボタンは、押したら押せなくしてスピナーに替える。
- アクセシビリティ: ボタンとリンクは本物の要素で作る。押せる場所は 44px 以上、コントラストは 4.5:1 以上。`prefers-reduced-motion` のときは動きを止める。
- 日本語の文章(docs/、CLAUDE.md、PR 説明、コミット本文)を書いたら、仕上げに yomiyasu スキルで推敲する。
- specs / plans のファイル名に日付を入れない。作成日・更新日は本文に書く。

## 議論の仕方

ユーザーの意見に合わせるのではなく、事実に照らして批判的に検討する。

- ユーザーの意見・前提・指示は、同意する前にコード・公式ドキュメント・実行結果で確かめる。確かめられないときは、その旨を言う。
- 誤り、根拠の弱さ、見落としているリスクや代案があれば、求められていなくても先に指摘する。指示どおりに進める場合も、懸念は伝えてから進める。
- 自分の提案にも同じ基準を当てる。数値や「ベストプラクティス」には出典を付け、根拠の無いものはそう明記する。
- 事実と推測を分けて書く。反論に足る根拠が示されたら、考えを改めてそう言う。

## Gotchas

- `main` への push で GitHub Actions が `void deploy` を実行し、本番に出る(migration も流れる)。作業は別ブランチで行い、`git push` はユーザーの確認を取ってから行う。
- `void deploy`、`void db ... --remote`、`void secret`、`void project rollback`、`wrangler` は確認が出る設定にしてある(`.claude/settings.json`)。D1 の削除系 MCP は deny にしてある。
- `.env`、`.env.*`、`.dev.vars` などの秘密値のファイルは読まない(deny 設定でも禁止)。新しい名前の秘密ファイルを作るときは、`.claude/settings.json` の deny にも足す。
- `.void/` と `db/migrations/meta/` は生成物。手で直さない。

## 公式ドキュメント

ライブラリの API・設定・バージョンごとの違いは、記憶で書かずに公式ドキュメントで確かめる(Context7 MCP でもよい)。Void はインストール済みの `node_modules/void/docs/` がバージョンに合っている。

- Void: `node_modules/void/docs/`(https://void.cloud)
- Vite+: https://viteplus.dev/
- Vue: https://ja.vuejs.org/
- Hono: https://hono.dev/docs/
- Drizzle ORM: https://orm.drizzle.team/docs/overview
- Zod: https://zod.dev/
- Cloudflare(Workers / D1): https://developers.cloudflare.com/
- Better Auth: https://www.better-auth.com/docs
- Resend: https://resend.com/docs
- AI SDK: https://ai-sdk.dev/docs
- Tailwind CSS v4: https://tailwindcss.com/docs
