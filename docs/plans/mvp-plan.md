# KAKOMU MVP 実装計画

作成日: 2026-12-03 / 更新日: 2026-12-03(P0 を PR 単位に分けた。P1-3 の結果を書いた)

> **For agentic workers:** タスクは上から順に進める。各タスクのチェックボックス(`- [ ]`)を、終わったら `- [x]` にする。superpowers:executing-plans か superpowers:subagent-driven-development で進める。

**Goal:** 要件の MVP(F-1〜F-8)を、Void + D1 + void/auth + Claude API で作り、Cloudflare Workers Free に出す。

**Spec:** [docs/specs/mvp-design.md](../specs/mvp-design.md)(以下「設計」)。要件は [KAKOMU 要件定義書](https://claude.ai/artifact/1xzqDdackmMo8YRcQxGi7a)。

## Global Constraints

全タスクの要件に暗黙で含まれる。

- コマンドは `mise exec -- <command>` で実行する(この計画では省略して書く)。
- Void の機能を使う前に `node_modules/void/docs/` の該当ページを読む。ライブラリの API は記憶で書かず、公式ドキュメント(Context7 でもよい)で確かめる。
- グループで分ける: グループの中の読み書きは `requireMember` / `requireOwner` を通し、クエリに `group_id` を付ける([architecture](../guidelines/architecture.md#認証と権限))。
- AI に送るのは品目名・料理名・売り場名だけ。
- 時刻は UTC の Unix ミリ秒で保存し、日付・月は `src/shared/time.ts` で JST にする。
- 画面は [screen-rules](../guidelines/screen-rules.md) をチェックリストとして使う。
- 各タスクの終わりに `pnpm check`・`pnpm typecheck`・`pnpm test` を通す(Stop フックも `check` と `typecheck` を回す)。
- 表を変えたら `pnpm void db generate` で migration を作り、SQL を読んでからコミットする。
- ブランチを切って作業する。`main` への push は本番へのデプロイになる。`git push` はユーザーに確かめてから。
- PR を作る前に、変更したファイルの一覧を code-reviewer のサブエージェントに渡してレビューさせる。
- 日本語の文書(docs/、PR 説明、コミット本文)は、仕上げに yomiyasu スキルで推敲する。
- コミットは Conventional Commits。

## Review Focus

タスクのテストが素直には踏まないが、壊れると大きい所。担当タスクでテストか手の確認を入れる。

1. **ほかのグループのデータ**: ほかのグループの `groupId`、ほかのグループの品目の id を API に渡しても、読めない・変わらない(P1-2・P2-2)。
2. **live の購読**: メンバーでない人が `group:<他のグループ>:<epoch>` を購読できない。外されたメンバーの、つないだままの購読に、外された後の変更が届かない(P3-3)。
3. **AI の上限の同時押し**: 2つのタブで同時に「料理から」を押しても30回を超えない(P3-1)。
4. **招待コードの総当たり**: 10分に11回目の参加が止まる。期限切れ・取り消し済みのコードで入れない(P1-3)。
5. **最後のオーナー**: オーナーが1人のグループで、オーナーが抜けられない・外せない(P1-4)。
6. **秘密値の漏れ**: `dist/client` に API キーの名前が無い(grep)。画面のコードがサーバー専用のモジュールを import していない(lint)。どちらも P0-1a で CI に入れる。
7. **ログイン後の戻り先**: `/login?redirect=//evil.example`・`/\evil.example`・`/\t/evil.example` で外に飛ばない(P1-1)。
8. **Better Auth のエンドポイントの直叩き**: 許可リストにないパス(`/api/auth/organization/create`・`get-full-organization`・`/api/auth/forget-password/email-otp`・`/api/auth/email-otp/send-verification-otp` など)をブラウザから呼ぶと 404 になる(P0-2a・P1-2)。
9. **外したメンバーの再参加**: 外された人が、手元に残った招待リンクで戻れない(P1-4)。
10. **メールの送りすぎ**: 同じアドレスへの60秒以内の再送と、1日81通目が送られない。コードを送れるのは自前の `/api/login/code` だけで、Better Auth の送信の経路はすべて 404(P0-2b・P1-1)。
11. **AI の枠の使い切り**: 振り分けの日次の上限で止まる。「料理から」の途中で接続を切っても回数が戻らない(P3-1・P3-2)。
12. **画面から渡す id**: ほかのグループの品目と同じ id での追加、ほかのグループの `storeId` での移動が断られる(P2-2)。

## 全体の順序

```mermaid
flowchart TB
  P01[P0-1 道具とテスト] --> P02[P0-2 認証]
  P01 --> P03[P0-3 画面の枠とテーマ]
  %% P0 の PR ごとの順序は「P0 の順序と触るファイル」
  P02 --> P11[P1-1 ログイン]
  P03 --> P11
  P11 --> P12[P1-2 グループをつくる・権限]
  P12 --> P13[P1-3 招待と参加]
  P12 --> P14[P1-4 メンバー・切り替え]
  P12 --> P15[P1-5 売り場の編集]
  P01 --> P21[P2-1 純関数と辞書]
  P12 --> P22[P2-2 品目の API]
  P21 --> P22
  P22 --> P23[P2-3 リストの画面]
  P23 --> P24[P2-4 候補]
  P23 --> P31[P3-1 振り分けの AI と上限]
  P31 --> P32[P3-2 料理から]
  P23 --> P33[P3-3 リアルタイム]
  P23 --> P41[P4-1 履歴]
  P32 --> P41
  P24 & P32 & P33 & P41 --> P42[P4-2 PC の仕上げ]
  P42 --> P43[P4-3 PWA・掃除・リリース]
```

---

## P0 土台

P0 は 11 本の PR に分ける。1本の PR は1つの変更で、自分の確認で終わる。各 PR の「確かめること」は、単体(テスト)・手(実物を動かす場面と合否)・性能(測るもの・main での値・落とす値)の3つで、全部に印が付くまでマージしない。

前提は 2026-12-03 の試作で確かめた(使い捨て。`.claude/worktrees/agent-*` に残してある。結果は [ADR 0001](../adr/0001-use-void-auth.md) と下の各 PR に書いた)。main の基準値(手元・warm・3回): `pnpm check` 0.9秒、`pnpm typecheck` 0.75秒、`pnpm build` 0.5秒、`dist/client` 164KB(最大の JS は gzip 44.0KB)。この規模ではどれもプロセスの起動で決まるので、時間は「倍になったら調べる」程度の目安にする。

### P0 の順序と触るファイル

```mermaid
flowchart LR
  A[P0-1a CI] --> B[P0-1b テスト] --> C[P0-1c vue-tsc] --> D[P0-1d スターター削除] --> E[P0-1e Tailwind]
  D --> F[P0-2a 認証の土台] --> G[P0-2b コードの送信]
  E --> H[P0-3a テーマ]
  H --> I[P0-3b Button・Header]
  H --> J[P0-3c Toast・BottomSheet]
  I & J --> K[P0-3d 枠]
  G & I --> P11[P1-1]
```

| PR | 待つ PR | 触るファイル | ユーザーの確認が要る |
|---|---|---|---|
| P0-1a | — | `.github/workflows/ci.yml`、`.oxlintrc.json` か `vite.config.ts` の lint 設定、`docs/guidelines/testing-strategy.md` | |
| P0-1b | 1a | `package.json`、`ci.yml`、`src/shared/time.ts`・`time.test.ts`、`tsconfig.json`、`.jscpd.json` | |
| P0-1c | 1b | `package.json`、`CLAUDE.md`、`scripts/claude-stop-check.sh` | |
| P0-1d | 1c | `pages/`、`routes/api/hello.ts`、`db/schema.ts`、`db/seed.ts`、`db/migrations/`、`vite.config.ts`(fmt の除外) | マージ前(本番の `messages` 表が消える) |
| P0-1e | 1d | `package.json`、`vite.config.ts`、`pages/layout.vue`、`src/client/styles/app.css` | |
| P0-2a | 1d | `package.json`、`auth.ts`、`src/server/authAllowlist.ts`、`src/server/groups.ts`、`src/client/auth.ts`、`db/migrations/`、`docs/adr/0001-use-void-auth.md` | |
| P0-2b | 2a | `env.ts`、`tsconfig.json`、`db/schema.ts`、`db/migrations/`、`src/server/email.ts`、`src/server/loginCode.ts`、`routes/api/login/code.ts` | マージ前(本番に `EMAIL_MODE` などの secret を入れる) |
| P0-3a | 1e | `src/client/styles/app.css`、`package.json`(`@fontsource`)、`pages/dev/tokens.dev.vue`、`docs/guidelines/screen-rules.md` | |
| P0-3b | 3a | `src/client/components/AppButton.vue`・`AppHeader.vue`・`AppIcon.vue`・`icons.ts`、`pages/dev/button.dev.vue`・`header.dev.vue` | 見た目(操作が変わる) |
| P0-3c | 3a | `src/client/components/AppToast.vue`・`AppBottomSheet.vue`、`pages/dev/toast.dev.vue`・`sheet.dev.vue` | 見た目(操作が変わる) |
| P0-3d | 3a・3b・3c | `src/client/nav.ts`、`src/client/components/AppTabBar.vue`・`AppSidebar.vue`・`icons.ts`(足す)、`pages/g/[groupId]/layout.vue`・`index.vue`・`dish/index.vue`・`log.vue`(仮) | 見た目(操作が変わる) |

- 1a〜1e は `package.json`・`ci.yml` を順に書き換えるので、並べずに1本ずつ入れる。
- 2a・2b と 3a〜3d は別のファイルを触るので、1d・1e が入れば並べて進めてよい。見本は部品ごとに `pages/dev/<名前>.dev.vue` の別ページに分け、ぶつからないようにする。`.dev` を付けたページは開発サーバーにだけあり、本番のビルドには入らない(`node_modules/void/docs/guide/pages-routing/overview.md` の Environment-only pages)。`_` で始まるディレクトリは Void のルーティングから外れるため、`pages/_dev/` は使えない。
- 必須の環境変数は、それを使う PR で足す。`void deploy` は、`env.ts` の必須のキーがすべて本番にないと止まる(`node_modules/void/docs/guide/env-vars.md`)。

### P0 の前にユーザーがすること

- [x] ホームの `~/package.json`・`~/bun.lock`・`~/node_modules`(12/03 11:20 作成、`void` 入り)を `~/.home-node-backup-20261203/` に移した(2026-12-03)。Node が親のディレクトリをさかのぼってここの `better-auth` を見つけ、依存の足し忘れが手元で隠れていた(試作で TS2345)

### P0-1a CI に build・migrate・バンドルの確認を足す

- [ ] 待つ PR: なし
- [ ] 触るファイル: 上の表
- [ ] 変更: 今の `ci.yml`(`.node-version` と pnpm/action-setup)の check ジョブに、`pnpm build`、`dist/client` の grep、`pnpm void db migrate`(新しいローカル D1 に全部当たるか)を足す。`pages/**`・`src/client/**` から `src/server/**`・`void/db`・`void/auth` などのサーバー専用の import を `no-restricted-imports` で禁じる。testing-strategy の「バンドルの確認」を、grep(秘密値の名前だけ)と lint(サーバー専用の import)の2つに書き直す
- [ ] 見える結果: PR の CI に build と migrate の手順が出て緑になる
- [ ] 単体: なし(CI の手順そのものを足す PR)
- [ ] 手: (1) `dist/client` に `ANTHROPIC_API_KEY` の文字を混ぜたコミットで grep の手順が赤になり、外すと緑。(2) `pages/` に `import "../src/server/x"` を書くと `pnpm check` が lint のエラーで落ちる。どちらも捨てるコミットで試し、PR には入れない
- [ ] 性能: CI の check ジョブの時間。この PR の前の main の実行時間を先に控え、手順を足した後が2倍を超えたら調べる

試作で分かったこと: `src/server/` を grep しても捕まらない。Vite はクライアントのバンドルにモジュールのパスを残さないため。資格情報も `void connect` も要らず、build と migrate は手元で完結する。

### P0-1b テストを動かす

- [ ] 待つ PR: P0-1a
- [ ] 変更: `"test": "vp test"` を足し、CI に `pnpm test` を足す。最初のテストは捨てずに残す本物にする。P2-1 の `jstDayStart` / `jstMonth`(`src/shared/time.ts`)をここで作り、テストを付ける。`.jscpd.json` の `path` に `src` を足す(スターターを消した後に "analyzed no files" になるため)
- [ ] 見える結果: `pnpm test` が緑。CI に test の手順が出る
- [ ] 単体: `time.test.ts`。JST の 0:00 の前後(UTC 14:59:59.999 と 15:00:00.000)で日が変わる。月末から月初への境目でも同じことを確かめる
- [ ] 手: テストを1本わざと落とすと `pnpm test` が exit 1 になり、CI が赤になる
- [ ] 性能: `pnpm test` の時間(試作では 0.5秒)。5秒を超えたら調べる

試作で分かったこと: テストファイルが0本だと `vp test` は exit 1 になる。もとの計画のように「1本動かしてから消す」と、P2-1 まで CI が赤のままになる。`void/db` を `vi.mock` で差し替えたテストは動く。

### P0-1c `.vue` のテンプレートを型検査する

- [ ] 待つ PR: P0-1b
- [ ] 変更: `vue-tsc`(3.3.x)を入れ、`typecheck` を `vue-tsc --noEmit` にする。CLAUDE.md の「vue-tsc は未導入」の文と、Stop フックの説明を直す。TypeScript は 6.0.3 のままにする。npm の latest は 7 だが、上げない
- [ ] 見える結果: `pnpm typecheck` が `.vue` のテンプレートの型の誤りを捕まえる
- [ ] 単体: なし
- [ ] 手: 数値に `.toUpperCase()` を呼ぶテンプレートを `pages/index.vue` に書く。`pnpm typecheck` が TS2339 で exit 2 になる。試作では、`tsc` はこの誤りを見逃して exit 0 だった
- [ ] 性能: `pnpm typecheck` の時間。main では 0.75秒、試作では 1.14秒。3秒を超えたら調べる

### P0-1d スターターを消す

- [ ] 待つ PR: P0-1c
- [ ] 変更: スターターの `pages/index.*`・`pages/style.css`・`routes/api/hello.ts`・`messages` の表を消す。`pnpm void db generate` で DROP の migration を作り、先頭に `-- void:allow-destructive` を足す。`fmt.ignorePatterns` に `db/migrations/meta/**` を足す(生成された JSON で `vp check` が落ちるため)。`/` には中身の空の `pages/index.vue` を残す。`20261203022742_fluffy_mole_man.sql` は本番に流れている前提で、書き換えない
- [ ] 見える結果: `pnpm dev` の `/` が 200 で空のページを返す
- [ ] 単体: なし
- [ ] 手: (1) `.void/` を消した新しいローカル D1 に `pnpm void db migrate` が2本当たり、`pnpm void db generate` をもう一度実行しても差分が出ない。(2) `curl -s -o /dev/null -w '%{http_code}' localhost:5173/` が 200、`/api/hello` が 404
- [ ] 性能: `dist/client` の大きさ。main の 164KB より小さくなる
- [ ] **マージ前にユーザーに確かめる。** main に入ると、本番の `messages` 表が DROP される

試作で分かったこと: Void は破壊的な migration を、pragma の行がないと当てない(dev では "No migrations were applied")。`pnpm build` はこの行がなくても通るので、気づけるのは P0-1a の migrate の手順だけ。

### P0-1e Tailwind CSS v4

- [ ] 待つ PR: P0-1d
- [ ] 変更: `tailwindcss` と `@tailwindcss/vite`(4.3.x)を入れる。`pages/layout.vue` で `src/client/styles/app.css` を読み、そこに `@import "tailwindcss"` を置く。テーマはまだ入れない(P0-3a)
- [ ] 見える結果: `pages/index.vue` に付けたクラスが効く
- [ ] 単体: なし
- [ ] 手: `pnpm build` の後、`dist/client/assets/*.css` に `index.vue` で使ったクラスがある。`pnpm dev` で新しく足したクラスが、保存してすぐ効く
- [ ] 性能: `dist/client` の CSS の大きさ。P0-1d の後の値を先に控え、増えたのが 10KB(gzip)を超えたら調べる

### P0-2a 認証の土台(void/auth と許可リスト)

- [ ] 待つ PR: P0-1d
- [ ] 変更:
  - `better-auth` を `1.7.29` に固定して直接の依存に足す。Void の `package.json` は `^1.7.27` で固定していないので、Void を上げるときは一緒に上げる
  - `auth.ts`: `emailOTP`(設計 §4.1)と `organization`(`creatorRole: "owner"`、`organizationLimit`)。`organization.liveEpoch` は最初から `required: true`・`defaultValue: 0`・`input: false`、`member.displayName` は `input: false`。`emailAndPassword: { enabled: false }`。新しく登録した人の `user.name` が `""` になるので、`databaseHooks.user.create.before` でメールアドレスの @ より前を入れる
  - `auth.ts` の `hooks.before`: ブラウザから届いた `/api/auth/` の下は許可リストのパスだけを通し、ほかは 404 にする(設計 §4.2)。`middleware/` には置かない。置くと Void が静的ファイルもすべて Worker に通すようになる([ADR 0001](../adr/0001-use-void-auth.md))
  - `src/client/auth.ts`: `createAuthClient({ plugins: [emailOTPClient(), organizationClient()] })`
  - Better Auth の表の migration を作る
- [ ] 見える結果: 許可リストのパスだけが答える
- [ ] 単体: `authAllowlist.test.ts`。許可リストの判定を純関数にし、末尾のスラッシュ・`//`・`%2F`・大文字・`;x`・`../` が通らないことを確かめる
- [ ] 手: 一時的な確認用のスクリプトで、次の2つを確かめる(PR には入れない。試作の `proto-evidence/allowlist-test.sh` を元にする)。(1) curl で `organization/create`・`update-member-role`・`get-full-organization`・`list-members`・`forget-password/email-otp`・`email-otp/request-password-reset`・`email-otp/send-verification-otp` が 404、`sign-in/email-otp`・`get-session`・`sign-out`・`organization/list`・`organization/set-active` が 404 以外。(2) サーバーの `getAuth(c).api.createOrganization` を一時的なルートから呼ぶと通る。結果を ADR 0001 の「開けたパス」に書く
- [ ] 性能: 断ったリクエスト1回あたりの D1 の文の数。試作では、ミドルウェアで断ると2文、`hooks.before` で断ると4文だった。3文以上なら、断る場所がレート制限の後ろに回っていないかを調べる
- [ ] migration の SQL を読み、`organization` と `user` の表を作り直す文がないことを確かめる。試作で `liveEpoch` を後から `required` に変えたら、表を作り直す migration が出た。D1 では `foreign_keys=OFF` が効かないので、ローカルで流すと `member` と `store` の行が全部消えた

### P0-2b ログインのコードを送る

- [ ] 待つ PR: P0-2a
- [ ] 変更:
  - `env.ts` に `EMAIL_MODE`・`EMAIL_FROM`・`RESEND_API_KEY` を足す。`EMAIL_MODE` は `import.meta.env?.PROD === true ? oneOf(["resend"]) : oneOf(["log", "resend"])` にする。`tsconfig.json` の `include` に `env.ts` を足す
  - `POST /api/login/code`(自前の API。設計 §4.1)を作る。次の順に確かめる: IP ごとの数 → アドレスごとの60秒 → 1日80通(`email_quota`)。通ったら `getAuth(c).api.createVerificationOTP({ body: { email, type: "sign-in" } })` でコードを受け取り、`src/server/email.ts` で送る。送れなければ 502 を返し、画面に「送れませんでした」を出す。`/email-otp/send-verification-otp` は許可リストに入れない
  - 送信の記録の表 `login_code_send` と `email_quota` の migration を作る。`rateLimit.storage` は既定のままにする
- [ ] 見える結果: 自前の API でコードが届き(ローカルではログに出る)、`/sign-in/email-otp` でログインできる
- [ ] 単体: `loginCode.test.ts`。`void/db` を mock にし、60秒以内の再送・81通目・同じ IP の上限超えが、それぞれの文言で断られることを確かめる。断ったときに `createVerificationOTP` を呼ばないことも確かめる
- [ ] 手:
  - (1) `pnpm dev` で、本物の `authClient` を使う。2つのアドレスがコードを受け取ってログインし、サーバー側で片方がグループをつくり、もう片方を `addMember` で入れて `displayName` を drizzle で入れる。ここまで通す(試作の `src/proto/client-e2e.mjs` と同じ流れ。一時的なルートは PR に入れない)
  - (2) 上限を一時的に2にして、3通目が 429 になる
  - (3) `vp build` の後に `EMAIL_MODE=log` で `vp preview` すると起動時に 500、`resend` なら 200
  - (4) `EMAIL_MODE=resend` のとき、ログに6桁のコードが出ない(`grep -E '[0-9]{6}'` が0件)
- [ ] 性能: コードの送信1回あたりの D1 の文の数を数える。上限の確認と記録で6文以下ならよしとする(推測。試作の `rateLimit` の database 方式で送信が6文だった)
- [ ] **マージ前にユーザーと一緒に、本番に `EMAIL_MODE=resend`・`EMAIL_FROM`・`RESEND_API_KEY` を `void secret put` で入れる。** 入れていないと `void deploy` が止まる

試作で分かったこと:
- `sendVerificationOTP` の中で投げた例外は HTTP では `200 {"success":true}` になる。Better Auth がバックグラウンドの処理として握りつぶすため
- `sendVerificationOTP` が呼ばれた時点で、そのアドレスの新しいコードの行がもう入っている。そのため `verification` 表で「前回から60秒」は見られない
- `rateLimit.storage: "database"` にすると、ブラウザから届くすべての `/api/auth/*` に読み1・書き1が足される
- dev では IP が取れず、全員が1つの枠を共有する

### P0 で確かめ終えたこと(PR にしない)

- D1 の外部キー: `PRAGMA foreign_keys` は 1。`organization` の行を消すと、`ON DELETE CASCADE` の子の行(`member`・`store`)も消えた。[database-rules](../guidelines/database-rules.md#外部キー) に書いた
- 2人目が `addMember` で同じグループに入れる(試作。P0-2b の手の確認でもう一度通す)
- `organizationLimit` は `(user) => boolean`(`true` が上限到達)で、`createOrganization` の中でだけ呼ばれる。参加では自前で `countMyGroups` を呼ぶ(P1-3)

### P0-3 の前に決めること(ユーザー)

2026-12-03 に、すべて下の案で決めた。中身は [screen-rules §0.7](../guidelines/screen-rules.md#07-キャンバスとトークンの食い違いの扱い) に書いた。

- [x] `#262626`: デザインシステムに `ink-raised` として足す(P0-3a でデザインシステムの `tokens.json` も直す)
- [x] アイコン: `AppIcon` 1つにパスを持たせ、線を 2px にそろえる。アイコンセットは入れない
- [x] PC の帯の大きさ: トークンの 64px のままにする
- [x] PC のメニューの影: 使わず、枠線で区切る
- [x] 帯が縮む動き: 文字は scale で縮め、外の入れ物は高さを切り替えるだけにする。P0-3b で、高さも変えずに transform だけで動かす形に改めた(理由は screen-rules §0.7)

### P0-3a テーマと書体

- [ ] 待つ PR: P0-1e
- [ ] 変更:
  - デザインシステムの `tokens.json` に `ink-raised`(`#262626`)を足す。`tokens.json` の値を `@theme` に置く(screen-rules §0.2)。`--color-*`・`--radius-*`・`--text-*`・`--shadow-*` を `initial` にして、既定の値を消す。英字の文字スタイル5つは `--text-*` に書体を持てないので、`@utility` にする
  - `@fontsource/jost`(600・800)と `@fontsource-variable/noto-sans-jp`(可変フォント)を入れる
  - `prefers-reduced-motion` の共通の CSS を足す
  - 色の組み合わせのコントラストを測り、screen-rules §6 に表で残す
  - `pages/dev/tokens.dev.vue` に色と文字の見本を出す。`.dev` を付けたページは本番のビルドに入らず、`/dev/tokens` は本番で 404 になる
- [ ] 見える結果: `/dev/tokens` に17色(`ink-raised` を足した)と10の文字スタイルが出る
- [ ] 単体: なし
- [ ] 手:
  - (1) 360px と 1280px で `/dev/tokens` を撮る
  - (2) `grep -rE '\[#|\[[0-9]+px\]|\b(p|m|gap|space-[xy])[trblxy]?-(5|7|9|1[0-9])\b' src pages` が0件。余白のトークンにない段を見つけるため
  - (3) `bg-red-500` を書いてもビルドの CSS に出ない
  - (4) `vp build` の後の `vp preview` で `/dev/tokens` が 404
- [ ] 性能: `/dev/tokens` を開いたときの書体の転送量を測る(DevTools の Network、Font)。Noto Sans JP は unicode-range で分かれて届く。ページの文字に要る分だけが届き、合計が 500KB 以下ならよしとする。ここで値を測り、P0-3b 以降の基準値にする

### P0-3b AppButton と AppHeader

- [ ] 待つ PR: P0-3a
- [ ] 変更: `AppIcon` を作る(ボタンの矢印に要るので、P0-3d から移した)。`AppButton` を作る。主・次点・戻る・戻せない操作の4つ。処理中は文言が「〜しています…」に替わり、幅は変わらず、`aria-busy` が付く。`AppHeader` を作る。帯の5色、slot、120px のスクロールで縮み、8px 未満で戻る
- [ ] 見える結果: `/dev/button`・`/dev/header` に全部の形が出る
- [ ] 単体: `AppHeader` の縮む・戻るの判定を純関数にしてテストする(119px → 縮まない、120px → 縮む、縮んだ後に 9px → 縮んだまま、7px → 戻る)
- [ ] 手:
  - (1) 360px と 1280px で撮る
  - (2) スクロールで縮み・戻る様子を録画する
  - (3) 処理中のボタンの幅が、押す前と同じ px のまま(DevTools で見る)
  - (4) reduced motion にすると、縮むのが即時になる
- [ ] 性能: スクロール中のレイアウトのやり直しを測る。DevTools の Performance で、帯が縮む間に Layout が出ない(transform と opacity だけで動いている)
- [ ] マージ前に、ユーザーが見た目を確かめる

### P0-3c AppToast と AppBottomSheet

- [ ] 待つ PR: P0-3a
- [ ] 変更: `AppToast` を作る。1つだけ出し、新しいものと入れ替える。「取り消す」のボタンを持ち、4秒か3秒で消える。`role="status"`。`AppBottomSheet` を作る。`<dialog>` の `showModal()` で開き、フォーカスを移して戻す。Esc と背面のタップで閉じる
- [ ] 見える結果: `/dev/toast`・`/dev/sheet` で動く
- [ ] 単体: なし(振る舞いはブラウザで確かめる)
- [ ] 手:
  - (1) VoiceOver で、トーストの文言とシートの見出しが読まれる
  - (2) シートを開くとフォーカスが中へ移り、Esc で閉じると開いたボタンに戻る
  - (3) 背面を押すと閉じる
  - (4) iOS Safari でも (2)(3) を試す
  - 結果を録画で残す
- [ ] 性能: シートを開いてから表示されるまでの時間。DevTools の Performance で 100ms 以下
- [ ] マージ前に、ユーザーが見た目を確かめる

### P0-3d グループの中の枠

- [ ] 待つ PR: P0-3a。`AppIcon`(P0-3b)と `AppToast`(P0-3c)も使う
- [ ] 変更: `AppTabBar`(スマホ)、`AppSidebar`(`lg` 以上)、`pages/g/[groupId]/layout.vue` を作る。`AppIcon` には要るアイコン(`chevron-down`)を足す。中身は仮でよい。メンバーかの確認(loader)は P1-2 で入れる。それまでは誰でも `/g/<任意>` で空の枠を見られる。中身がないので、承知の上で進める
  - 行き先(LIST・DISH・LOG)は `src/client/nav.ts` の1つの表にし、タブとサイドバーはそれを並べる。いまの行き先は表に持たず、Void の `Link` が URL から決めて `aria-current="page"` と `data-void-active` を付ける
  - グループの切り替えは、サイドバーに形だけ置く(中身は P1-4)。サイドバーの設定のリンク(メンバー・売り場)は、ページができる P1-4・P1-5 で足す。ないページへのリンクは `typedRoutes` が型で断る
  - トーストはタブの 8px 上に出す(screen-rules §4)。サイドバーの選択中の示し方は screen-rules §6
- [ ] 見える結果: `/g/x` が、スマホでは下のタブ、PC では左のサイドバーで出る
- [ ] 単体: なし
- [ ] 手:
  - (1) 360px と 1280px のスクショを、キャンバスの B1・D1 と並べる
  - (2) 1023px と 1024px の間で、タブとサイドバーが入れ替わる
  - (3) タブを Tab キーで順にたどれ、今のページに `aria-current="page"` が付く
- [ ] 性能: 枠だけの `/g/x` の JS の大きさ(gzip)。P0-3a の後の `/` と比べて 20KB 以上増えたら調べる
- [ ] マージ前に、ユーザーが見た目を確かめる

### P0 で確かめていないこと

- GitHub Actions 上での実行。CI の手順は手元で同じ順に流しただけ
- Google でのログイン(資格情報がまだない)。`auth.providers` を空にすると Void が "must not be empty" で断るので、試作では Google を外して `emailAndPassword: false` にした。`["google"]` にしたとき、資格情報がないローカルで起動できるかは P0-2a で見る
- 本番(Cloudflare)での IP の取れ方。Void は `advanced.ipAddress` を設定していないときだけ `cf-connecting-ip` を使う。試作は dev なので、全員が1つの IP の枠を共有した
- 本番(Cloudflare)で CSS が何 KB で届くか。P0-3a で書体の `@font-face` が124個入り、ビルドの CSS は 107KB(gzip 35KB)になった。手元の `vp preview` は圧縮せずに返すので、本番の圧縮後の値は見ていない

---

## P1 認証とグループ

### P1-1 ログイン(F-1)

Google の資格情報がまだないので、2本の PR に分ける(2026-12-03)。`auth.providers` に `google` を入れて資格情報が無いと、Void は `/` を含むすべてのリクエストを 500 にする([ADR 0001](../adr/0001-use-void-auth.md))。

#### P1-1a メールのコードでのログイン

**Files:** `pages/login/index.vue`・`email.vue`(と `.server.ts`)、`src/client/components/LoginFrame.vue`・`AppSidebar.vue`、`src/client/loginMessages.ts`、`src/shared/redirect.ts`、`src/server/page.ts`、各ページの `.server.ts`

- [x] C1/E1: 「メールアドレスで続ける」。Google のボタンは P1-1b で、キャンバスどおりこのリンクの上に主のボタンとして入れる
- [x] C1-2/E1-2: メールアドレス → コードの入力(`inputmode="numeric"`・`autocomplete="one-time-code"`)。再送は60秒止める(F-1.3)。期限切れと打ち間違いの上限では文言を出し、再送するまでログインのボタンを止める
- [x] 要ログインのページは、loader で `requireAuth(c, { throwRedirect })` を呼ぶ。戻り先は今の URL で、ログインの画面の loader が `safeRedirect` に通す。`safeRedirect` は `new URL` で解釈し、オリジンが同じで、パスが `//` で始まらないものだけを通す(`/.//evil.example` は解釈すると `//evil.example` になる)
- [x] ログアウト(F-1.5): PC はサイドバーの下端(キャンバス D1・E4 で設定のリンクを置く場所)。スマホはキャンバスどおり P1-4 のメンバー管理(C4)に置く
- [x] 送信の上限(アドレスごと・1日・IP ごと)に当たったときは、`/api/login/code` が返す文言をフォームに出す
- [x] すべてのページの応答に `Content-Security-Policy: frame-ancestors 'none'` を付ける(設計 §10.1)。付け方は下の「決めたこと」
- [x] 確かめたこと(`pnpm dev`、2026-12-03): 新しいアドレスでログインすると `user` の行ができ、戻り先(`/g/x?tab=1`)に戻る(F-1.4)。違うコードで「コードが違います」、期限を過ぎたコード(ローカル D1 の `expiresAt` を過去にした)で期限切れの文言、6回目で打ち間違いの上限の文言が出る。再送は60秒止まる。続けて送ると IP ごとの上限の文言が出る。ログアウトすると `/login` へ移り、`/g/x/log` を開くと `/login?redirect=%2Fg%2Fx%2Flog` に送られる。ログイン中に `/login?redirect=//evil.example` を開くと `/` に送られる

決めたこと:

- **CSP はページの loader で付ける。** `middleware/` だけでなく `void.config.ts` の `routing.headers` も、静的ファイルの Worker の迂回を止める(`node_modules/void/dist/headers-*.mjs` の `resolveAssetWorkerBypass` が `headerRuleCount > 0` でも迂回しない)。`routing.headers` を足してビルドすると、`dist/ssr/wrangler.json` の `run_worker_first` が `["/**"]` になり、ハッシュ付きの JS の `_headers` も出なくなった。`<meta http-equiv>` では `frame-ancestors` が効かない。そこで `src/server/page.ts` の `pageHeaders` を loader のミドルウェアにして付ける。loader のないページには付かないので、`src/server/page.test.ts` で、`pages/` の本番のページすべてに `page.ts` の loader があるかを確かめる
- **ログインの確認はページごとの loader で行う。** Void のレイアウトは `.server.ts` を持てない(`node_modules/void/dist/scan-*.mjs` の `scanPages` は `layout` に loader を探さない)。`/g/:groupId` の下のページは、どれも `authPageLoader` を使う。P1-2 の `requireMember` も同じ所に足す(P1-2 で `groupPageLoader` に替えた)

#### P1-1b Google でのログイン

ユーザーが Google の OAuth クライアントを作り、本番に `AUTH_GOOGLE_CLIENT_ID`・`AUTH_GOOGLE_CLIENT_SECRET` を入れてから進める([environments](../guidelines/environments.md#外部サービスの準備ユーザーが行う))。

- [ ] `void.config.ts` の `auth.providers` に `google`。ローカルのリダイレクト URI で通す
- [ ] 許可リストに `/sign-in/social` と `/callback/google` を足す(設計 §4.2)
- [ ] C1/E1 に「Googleで続ける」の主のボタンを足す。ログイン後は `safeRedirect` で確かめた戻り先へ送る

**確かめること:** Google で入れる。資格情報を入れた本番で、`/` が 500 にならない。

### P1-2 グループをつくる・権限(F-2.1〜F-2.3、F-2.9)

**Files:** `db/schema.ts`(`store`)、`src/shared/stores.ts`、`src/shared/schemas.ts`、`src/server/access.ts`、`src/server/groups.ts`、`routes/api/groups.ts`、`pages/groups/new.vue`(と `.server.ts`)、`pages/index.server.ts`、`pages/_not-found.vue`、`src/server/page.ts`、`src/client/components/BandFrame.vue`(`LoginFrame` から名前を替えた)

- [x] `store` の表と migration(表を足すだけ。作り直しや `DROP` は無い)
- [x] `requireMember` / `requireOwner`(ほかのグループで 404・オーナーでなければ 403。単体テスト)
- [x] `countMyGroups` と `organizationLimit`(3つまで)。同時に送られたときのために、作った後にも数える(下の「決めたこと」)
- [x] `POST /api/groups`: 名前・表示名・使う売り場 → グループ・メンバーの表示名・`store` の行。途中で失敗したらグループを消す
- [x] C2/E2 の「つくる」: ボタンは一度押したら止め、結果のカードまでスクロールする(F-2.9)
- [x] `/`: 最後に開いたグループへ。グループが0なら `/groups/new`
- [x] `/g/:groupId` の下のページの loader(`groupPageLoader`)で `requireMember`。Void のレイアウトは loader を持てない(P1-1a)
- [x] 確かめたこと(`pnpm dev`、2026-12-03): 3つ持つ人の4つ目は 403 で、行は増えない。2つ持つ人が3つ同時に送ると、1つだけでき、2つは 403 になる。ほかの人のグループの `/g/:groupId`・`/log`・`/dish` は 404。グループが0の人の `/` は `/groups/new` へ、つくった後の `/` は最後につくったグループへ送られる。未ログインの `/` は `/login` へ送られる。`body` に `liveEpoch` などの余分な項目があると 400

**確かめること:** 4つ目のグループをつくれない。ほかの人のグループの URL を開くと 404。

決めたこと:

- **上限は、作った後にもう一度数える。** `organizationLimit` は数えてから作るので、同時に送られると4つ目ができる。`pnpm dev` で2つ持つ人が3つ同時に送ると、少なくとも2つが `organizationLimit` を通った(1つだけなら数え直しで消えないが、3つとも消えた)。作った後に「その人の何番目に入ったグループか」を `member.createdAt`(同じなら `id`)の順で数え、4番目以降なら消して 403 を返す。どの要求から数えても順番は同じなので、上限までは残る。初めは「作った後の数が3を超えたら消す」にしたが、同時の要求がどれも超えたと数え、全部が消えた
- **売り場の行は、選んだものだけを入れる。** 選ばなかった初期の売り場は入れない。あとから使うときは P1-5 の「追加」で足す。隠した行として入れておく案もあったが、8つまでの枠を使ってしまうのでとらなかった
- **ないページとメンバーでないグループで、同じ 404 の画面を出す**(`pages/_not-found.vue`)。グループがあるかを伝えないため(設計 §3)。グループのページの 404 には loader の `pageHeaders` が CSP を付けるが、どのページにも当たらない URL の 404 には付かない(loader が無いため)。画面にはリンクが1つあるだけなので、そのままにした
- **ディレクトリごとのミドルウェアは Void に無い。** `node_modules/void/docs/guide/server-routing.md` の Middleware は、全体(`middleware/`)とハンドラごとの2つだけ。`/g/:groupId` の下は、ページごとの loader に `groupPageLoader` を置き、置き忘れは `page.test.ts` で捕まえる
- **ログインの画面の枠を `BandFrame` にした。** C2・E2 もログインと同じ「帯と1つのフォーム」の組み方で、帯の色だけが違うため

キャンバスと違えたところ:

- 結果のカードのスターバースト(「1 NEW BOX」)は置かない。`AppStarburst` がまだ無く、「NEW」は screen-rules §0.6 の「意味のない英字の飾り」に当たる
- 結果のカードの主の行き先は「リストを見る」だけにした。「メンバーを招待する」は招待の画面(C3)ができる P1-3 で足す
- 参加のタブ(「招待で参加する」)は P1-3 で足す。それまでは見出しを、キャンバスの「つくる・参加する」ではなく「グループをつくる」にした
- 表示名の上限は、はじめ設計 §4.2 の20文字にしたが、2026-12-03 にユーザーがキャンバスと同じ12文字に決めた(P1-3 で直した。`src/shared/schemas.ts` の `DISPLAY_NAME_MAX`)。グループの名前の上限は設計に無いので、キャンバスの20文字にした

### P1-3 招待と参加(F-2.4〜F-2.6)

**Files:** `db/schema.ts`(`group_invite`・`join_attempt`)、`src/shared/inviteCode.ts`、`src/shared/schemas.ts`、`src/server/invites.ts`、`src/server/page.ts`(`invitePageLoader`)、`routes/api/join.ts`、`routes/api/g/[groupId]/invite.ts`、`routes/join/[code].ts`、`pages/g/[groupId]/invite.vue`、`pages/groups/new.vue`、`src/client/components/JoinGroupForm.vue`・`GroupResultCard.vue`

- [x] 表と migration(表を足すだけ。取り消していないコードはグループごとに1つ、を部分一意索引で守る)
- [x] コードの生成(32文字から8文字。偏りのない作り方。入力のハイフン・空白・小文字・全角をそろえる。単体テスト)
- [x] C3/E3: コードとリンクを出す(`ABCD-EFGH` の形)。Web Share API(無ければコピー)。オーナーは再発行できる(F-2.6)
- [x] `POST /api/join`(コードと表示名): 期限・取り消し・3つの上限・すでにメンバー・試行の上限(人ごと10分に10回、アプリ全体で1時間に300回)、をそれぞれの文言で返す。試行はコードを引く前に `join_attempt` に入れる
- [x] `/join/:code`: 未ログインならログインしてから戻る。コードを入れた状態で C2 の参加を出す(F-2.5)
- [x] C2 に参加のタブを足し、P1-2 の結果のカードの主の行き先を「メンバーを招待する」にした
- [x] 確かめたこと(`pnpm dev`、2026-12-03): 2つのブラウザで、リンクから参加できた。再発行した後の古いコードは「取り消されました」で入れない。期限を過ぎたコード(D1 で `expires_at` を過去にした)は「有効期限が切れています」。オーナーがもう一度開くと、新しいコードが出る。すでにメンバー・無いコード・3つの上限・人ごとの11回目・アプリ全体の301回目(D1 に300行入れた)は、それぞれの文言になる。2つ持つ人が2つのグループに同時に参加すると1つだけ入る。2つ持つ人が、つくるのと参加を同時に送っても3つで止まる。メンバー(オーナーでない人)の招待の画面と再発行は 403、メンバーでない人の招待の画面は 404。未ログインで `/join/:code` を開くと、ログインの画面を経て戻る

**確かめること:** 2つのブラウザで、リンクから参加できる。再発行した後、古いコードで入れない。

決めたこと:

- **`member` の行は、Better Auth の `addMember` を使わずに自前の1文で入れる。** 設計は `addMember` の後に表示名を入れる2段だった。1文の `insert ... select` にすると、コードが有効・まだメンバーでない・入っているグループが3つ未満、をすべて同じ文の条件にでき、表示名も同じ文で入る。`addMember` だと表示名(`input: false`)を入れられず、同じ人が同時に送ると2行入りうる
- **参加でも、入った後に何番目かを数える。** 参加の1文の数え方だけでは、つくる側(`organizationLimit` は数えてから作る)と同時に送られたとき4つ目ができうる。つくる側と同じ `membershipRank` で数え、4番目以降なら自分の行を消す
- **断る理由は、コードが無い → すでにメンバー → 期限切れ → 取り消し済み → 3つの上限、の順に見る。** すでにメンバーの人が古いリンクを開いたら、期限や取り消しより「すでにメンバー」を伝え、そのグループを開くリンクを出す。期限切れのコードは、オーナーが C3 を開くと取り消されるが、参加する人には「期限切れ」と出す
- **断った試行は `join_attempt` に入れない。** 入れると、上限に当たった人が試すたびに待つ時間が延びる。上限の確かめと記録は1文にした(ログインのコードと同じ形)
- **`/join/:code` はページではなく `routes/join/[code].ts` にし、`/groups/new?code=` へ送る。** C2 は1つの画面で、参加のタブを開くだけなので、同じ画面を2つ作らない
- **招待のコードは、オーナーが C3 を開いたときに出す。** グループをつくるときに出しても7日で切れるので、開いたときに出し直す処理はどのみち要る

キャンバスと違えたところ:

- C2 の参加のタブに表示名の入力欄を足した(キャンバスはコードだけ)。設計 §4.4 どおり。初期値は `user.name`
- コードは8文字(キャンバスは6文字)。設計 §4.4 どおり
- C3 の「7 DAYS」のスターバーストと、メンバー一覧の「招待を待っています」の行は置かない。期限は日付の文で出す。戻るの行き先は、P1-4 ができるまでリストにしていた。いまはキャンバスどおりメンバーの画面(2026-12-03)
- オーナーでないメンバーには、C3 への入り口を出さない。開くと 403 になる。オーナーの入り口は今のところ P1-2 の結果のカードだけで、メンバーの画面(C4)からのリンクは P1-4 で足す

### P1-4 メンバー・切り替え(F-2.7、F-2.8)

**Files:** `src/server/members.ts`、`src/server/groups.ts`(`deleteGroup`・`myGroups`)、`src/server/page.ts`(`loadGroupPage`・`membersPageLoader`)、`routes/api/g/[groupId]/index.ts`・`owner.ts`・`members/me.ts`・`members/[memberId].ts`、`pages/g/[groupId]/members.vue`、`src/client/components/GroupSwitcher.vue`・`AppSidebar.vue`、`pages/g/[groupId]/index.vue`(スマホの切り替え)

- [x] C4/E4: メンバーの一覧(表示名・役割・参加日)。オーナーは外す・引き継ぐ・グループの削除(確認のボトムシート)
- [x] メンバーは自分で抜けられる。最後のオーナーは抜けられない
- [x] 引き継ぎは「相手を owner」→「自分を member」の順(設計 §4.2)。2回目を失敗させてもオーナーが0人にならないことを確かめる
- [x] 外す・抜けるときに `liveEpoch` を上げる。順番は「`liveEpoch` を上げる → `member` を消す」(設計 §4.2。live は P3-3。ここでは値を上げるところまで)
- [x] 外すときに、そのグループの有効な招待コードを取り消す(設計 §4.2)。外された人が古いリンクで入れないことを確かめる
- [x] グループの削除で、アプリの表の行も消す(設計 §5.4)
- [x] グループの切り替え(F-2.7)。`setActiveOrganization` で `/` の行き先を覚える
- [x] 自分の表示名を変えられる
- [x] スマホのログアウトを C4 に置く(P1-1a から持ち越し)
- [x] C4 に「売り場の編集」のカードを置き、C5 の戻るを C4 に向けた。サイドバーでは「メンバー・グループの設定」を「売り場の編集」の上に置いた(P1-5 から持ち越し)
- [x] 確かめたこと(`pnpm dev`、2026-12-03。3人を API と2つのブラウザで動かした): 外したメンバーの行が消え、`liveEpoch` が1上がり、有効な招待コードが0になる。外された人の次のページは `/` へ送られ、API は 404、手元のリンクでの再参加は「取り消されました」。開いたままの画面で保存を押すと `/` へ移る(グループが0なら `/groups/new`)。D1 に「オーナーを member に戻す更新」だけを断るトリガーを入れて引き継ぐと 500 になり、オーナーは元の1人のまま。トリガーを消すと引き継げる。オーナー1人のグループで抜けると 409、メンバーは抜けられ `liveEpoch` が上がる。メンバーの外す・削除は 403。招待コードを2つ出したグループを消すと、`organization`・`member`・`store`・`group_invite` にそのグループの行が残らない。切り替えでほかのグループを選ぶと、`/` の行き先がそのグループになる(行き来の両方で確かめた)。表示名は13文字で 400

**確かめること:** 外された人の画面は、次の操作で `/` に戻る。消したグループの品目が D1 に残っていない(品目の表はまだ無い。P2 で表を足したら `deleteGroup` にも足す。P2-2 で足した)。

決めたこと:

- **メンバーの操作は Better Auth の `removeMember` などを使わず、drizzle の1つの `db.batch` で行う。** `liveEpoch` を上げることと `member` を消すことを同じ batch にでき、途中で止まった状態が残らない。抜けられるか(最後のオーナーでないか)の確かめも、消す文の条件に入れた
- **引き継ぎの2回の更新も1つの batch にする。** 2回目は「相手がもう `owner` か」を条件にした。相手が先に抜けていたとき、自分だけが `member` に下がるのを防ぐ
- **メンバーでない人が `/g/:groupId` の下のページを開くと、404 ではなく `/` へ送る。** 外された人の画面を `/` に戻すため。グループが無いときも同じ応答なので、グループがあることは知られない。API は 404 のままで、画面が受けて `/` へ移る
- **切り替えの一覧は、ページの loader が Void の shared に入れる。** レイアウトは loader を持てない。画面を開いてから取りに行くと、チップのグループ名が遅れて出る。その分、`/g/:groupId` の下のページを開くたびに D1 の読みが1文増える
- **アクティブなグループは、切り替えで選んだときだけ変える(画面から `/organization/set-active`)。** URL で直接開いただけでは変えない。設計 §3 の「タブごとに別のグループを開ける」を守るため
- **`MAX_GROUPS_PER_USER` は `src/shared/myGroups.ts` に移した。** 切り替えの一覧に「あと何つ」を出すため

キャンバスと違えたところ:

- 「箱」は、アプリの言葉にそろえて「グループ」と書く
- アバターの丸(頭文字と色)は置かない。色の決め方がまだ無い
- PC の切り替えの一覧は、影の代わりに ink の枠で囲む(デザインシステムに影の値が無い)
- C4 に「YOUR NAME」(自分の表示名)の欄を足した。キャンバスには無い
- 抜けるボタンを足した。最後のオーナーには、ボタンの代わりに「引き継いでから抜ける」と出す
- C4 の「売り場の編集」のカードの説明は、表示している売り場の名前を2つまで出し、残りを「ほかNつ」と数える
- 外した・消したときのトーストは、`/groups/new` へ移ると出ない(`/groups/new` に AppToast が無い)

### P1-5 売り場の編集(F-5.1、F-5.2)

**Files:** `routes/api/g/[groupId]/stores.ts`、`pages/g/[groupId]/stores.vue`(と `.server.ts`)、`src/server/stores.ts`、`src/shared/schemas.ts`・`stores.ts`、`src/server/page.ts`、`src/client/components/AppSidebar.vue`・`icons.ts`

- [x] C5/E5: 名前の変更・並べ替え・表示の切り替え・追加。最大8つ・表示は1つ以上(サーバーでも確かめる)。名前に「その他」は使えない
- [x] 並べ替えはドラッグと「上へ」「下へ」のボタンの両方(キーボードで操作できるように)
- [x] 売り場の削除(2026-12-03 に足した)。初期の5つを使うと、自分で足せる売り場は3つまでになるため。削除も「保存する」でまとめて送る
- [x] 確かめたこと(`pnpm dev`、2026-12-03): 9つを送ると 400、全部を非表示で送ると 400、「その他」の名前で 400。5つあるグループに3つずつ足す保存を同時に2つ送ると、片方が 200、もう片方が 409 で、売り場は8つのまま。8つある状態で1つ足すと 409。ほかの人が付けた名前と同じ名前にすると 409。ほかの人のグループの `/g/:groupId/stores` と `PUT /api/g/:groupId/stores` は 404。画面では、「上へ」を Enter、「下へ」を Space で押して並びが変わり、端に着いたら反対のボタンにフォーカスが移る。つまみのドラッグで並びが変わる。最後の1つの表示を消そうとすると文言が出て、消えない。「その他」と同じ名前の追加は、項目の下に文言が出る。8つになると追加の欄が止まる。保存して読み直すと、並び・名前・表示が残っている
- [x] 削除で確かめたこと(`pnpm dev`、2026-12-03): 初期の5つのグループで、スーパーとホームセンターを消して5つ足して保存すると 200 で、読み直すと 8 / 8。表示中が1つだけのときにその売り場を消そうとすると、文言が出てシートは開かない。`deletedIds` にほかのグループの売り場の id を入れると 404 で、その売り場は残る。古い画面からの保存は、その画面が知らない売り場(ほかの人が後から足した行)を消さない

**確かめること:** 非表示にした売り場の品目が「その他」に出る。品目は P2 で入るので、P1-5 では確かめられない。P2-3 で、リストの売り場ごとのまとめ方(設計 §6.1)を純関数にして「非表示の売り場の品目は『その他』に入る」を単体テストで確かめ、`pnpm dev` で「スーパーに品目を足す → `/stores` でスーパーを非表示にして保存 → リストで品目が『その他』に出る → 表示に戻すとスーパーに戻る」を見る。

決めたこと:

- **編集はメンバーなら誰でもできる。** 設計 §3 で `/g/:groupId/stores` は「要・メンバー」なので、`requireMember` だけを通す。キャンバス C4 の「できること」では、メンバーの欄に売り場の編集が書かれていない(オーナーの欄にも書かれていない)。**どちらにするかはユーザーに確かめる**
- **保存は1回の `PUT` で、売り場の全部を並べたい順に送る。** キャンバスどおり、画面の中で変えてから「保存する」でまとめて送る。サーバーは送られた順を `position` にし、名前・表示を上書きし、id の無い行を足す。書き込みは `db.batch` 1回なので、全部が通るか、どれも残らないかになる。同時に保存されたら後の保存が勝つ。送られなかった行(ほかの人が同時に足した行)は元の `position` のままで、同じ値の行はつくった順に並べる
- **8つまでは、足す行の SQL の中で数える。** `insert ... select` の `position` を「数えて8未満なら番号、そうでなければ null」にし、NOT NULL で batch ごと失敗させる。読んでから比べないので、同時に足されても9つ目は入らない(database-rules の「複数の書き込み」)。このとき D1 は `NOT NULL constraint failed: store.position` のエラーを返すので、それを 409 にする
- **表示は1つ以上を、batch の最後の文で守る。** 表示中の行が残っていなければ `name` を null にした行を入れ、NOT NULL で batch ごと失敗させて 409 にする。削除を足す前は「送られた行のどれかは表示で、送られた行は全部その値で上書きされる」ことで守っていたが、送った行をほかの人が同時に消すと、その行の表示は残らない
- **名前の入れ替えは、先に仮の名前(id)を付けてから付け直す。** 一意の索引(`group_id, name`)は1文ごとに確かめられ、A→B・B→A を順に書くと途中で当たるため
- **ほかのグループの売り場の id が入っていたら、どの行も書かずに 404。** `stores` の id も `deletedIds` も、先に引いたグループの売り場と比べる。売り場がほかのグループへ移ることはないので、引いた後にほかのグループの行になることもない。ほかの人が先に消した売り場の id も 404 になる(画面を読み込み直す)
- **削除は `deletedIds` に id で書いたものだけを消す。** 「送らなかった行を消す」にすると、古い画面からの保存が、ほかの人が後から足した売り場を消してしまう。`delete` は batch の先頭に置くので、消した数だけ、同じ保存の中で足せる(8つは insert の SQL が消した後に数える)
- **削除は画面の中で外し、「保存する」で送る。** 名前・並び・表示と同じ扱いにした。すぐに消す API にすると、名前・並び・表示は「保存する」まで保存されないのに、削除だけはその場で保存され、1つの画面に2つの保存の仕方が混ざる。保存済みの売り場は、品目が「その他」に移ることを確かめのシートで伝える。足したばかりの行は品目が無いので、シートを出さずにすぐ外す(screen-rules §10 の「取り消せる操作には出さない」)
- **消した初期の売り場を同じ名前で足し直すと、`kind` を戻す。** 名前が `STORE_KIND_NAMES` と完全に同じで、同じ `kind` の売り場がグループに残っていないときだけ戻す(insert の SQL の中で確かめる)。「スーパー」を「イオン」に名前を変えたまま「スーパー」を足すと、`kind` は「イオン」に残り、足した行は null になる。辞書の振り分け(設計 §6.3)は `kind` で売り場を選ぶため
- **消した売り場の品目は、P2-2 で「その他」へ移す。** `src/server/stores.ts` の `saveStores` に、batch の `deleted` の前に足す場所をコメントで残した。P2-2 は、そこに `item.store_id` と `item_memory.store_id` を null にする文を足す
- **`void/live` で知らせる処理(設計 §7 の `{ type: "stores" }`)は P3-3 で足す**
- **画面への入口は、PC のサイドバーの下端の「売り場の編集」だけ。** スマホの入口は、キャンバスどおりメンバー管理(C4)の中に置く。C4 は P1-4 で作るので、それまでスマホからはこの画面へのリンクが無い。戻るボタンは、C4 ができるまでリストへ戻す

キャンバスと違えたところ:

- 売り場の下の説明は「非表示にした売り場の品目は、先頭の売り場に移ります」ではなく「リストの『その他』に出ます」にした。設計 §6.1 で、非表示の売り場の品目は「その他」に出るため
- 「上へ」「下へ」のボタンは、キャンバスの 44×22px ではなく 44×44px にした(押せる場所は 44px 以上。screen-rules §3)。2つを縦に重ねるので、行の高さは 64px ではなく約 96px になる
- ドラッグのつまみ(6つの点)を行の左端に足した。キャンバスにはドラッグの手がかりが無い
- 表示の切り替え(スイッチ)はデザインシステムに無い。非表示のときは灰色の地ではなく `ink` の枠だけにし、つまみの位置でも状態が分かるようにした(色だけで伝えない。screen-rules §6)
- 最後の1つの表示を消そうとしたときの文言は、トーストではなく売り場の一覧の下に出す(フォームの失敗はフォームの中に出す。screen-rules §4)
- 「追加」は次点のボタン(枠線)にした。主のボタンは1画面に1つで、「保存する」に使う
- 「保存する」は画面の下に貼り付けず、追加の欄の下に置いた。スマホでは下のタブと重なるため
- 名前の欄に、直せることの印を足した(2026-12-03、ユーザーの依頼)。押すまで直せると分からなかったため。文字の下に点線を引き、文字のすぐ後ろに鉛筆のボタン(44px)を置く。欄の幅は名前に合わせる。360px で最も長い初期の名前(「ドラッグストア」)は、鉛筆まで1行に収まる。長い名前は欄の中で横に流れる。決まりは screen-rules §5 に書いた
- 行の右端に削除のボタン(ごみ箱)を足した。キャンバスには削除が無い。スマホでは表示のスイッチの下に重ね、名前の欄の幅を減らさない(行の高さは上へ・下へで決まっていて、変わらない)。PC ではスイッチの右に並べる。ごみ箱のアイコンもキャンバスに無いので、`icons.ts` に描き足した
- 2026-12-04 に、種類と削除を行の「…」のシートに移した(ユーザーと3案を比べて決めた)。行は「つまみ・名前(点線と鉛筆)と種類(小さな文字)・表示のスイッチ・「…」」。上へ/下へのボタンは、並べ替えることが少ないので外した(コードはコメントにして残した。キーボードだけでは並べ替えられなくなる)。シートは種類のチップと「削除する」。名前の欄は行に残した(一度シートへ移したが、前の形のほうがよいとユーザーが決めた)。お店を足すと、その行のシートが開き、種類を選べる。上の行の削除のボタン(ごみ箱)は、この「…」に置き換わった


---

## P2 買い物リスト

### P2-1 純関数と辞書

**Files:** `src/shared/normalize.ts`、`src/shared/units.ts`、`src/shared/parseItemInput.ts`、`src/shared/time.ts`、`src/shared/schemas.ts`、`src/dictionary/data.ts`

- [x] `nameKey`(設計 §6.2)。テストは [testing-strategy](../guidelines/testing-strategy.md#必ず書くテスト) の表
- [x] 単位の一覧と増減量(設計 §6.4)
- [x] `parseItemInput`(設計 §6.4 の表をそのままテストにする)
- [x] `jstDayStart` / `jstMonth`(P0-1b に移した)
- [x] 品目・売り場・グループの入力の Zod スキーマ(売り場とグループは P1-2・P1-5 で入れた。P2-1 では品目の追加と変更を足した)
- [ ] 辞書を150品ほど作る(設計 §6.3)。作ったら一覧をユーザーに見せて直してもらう(153品を作った。ユーザーの確認を待っている)

**確かめること:** `pnpm test` が通る。

決めたこと:

- **辞書の見出しと別の書き方は、ほかの品目と重ならない。** `nameKey` は、そろえた形が辞書のどれかに一致したら見出しのキーにする。2つの品目に同じ書き方があると、前の品目の書き方なのに後の品目のキーになるので、テスト(`src/dictionary/data.test.ts`)で止める
- **`parseItemInput` の名前は入力どおりの表記で返す。** 全角・半角をそろえるのは数と単位を読むときだけ。名前の表記は `nameKey` がそろえる
- **読み取った数は0.5刻みに丸める。** 「1.2kg」は 1kg になる。丸めて0になる数(「0.2kg」)と0は、数として読まずに名前の一部とみなす
- **英字に続く x は区切りにしない。** 「Box 3」の名前は「Box」で、数は3
- **＋−で0以下になるときは `stepQuantity` が null を返す。** 数を0にする操作は削除なので(設計 §6.4)、null のときに削除にするか「−」を押せなくするかは、P2-3 の画面で決める
- **数量の上限は9999。** 設計に無いので、家族の買い物で困らない大きさにした
- **追加の body に `multiplier`(「×N」、1〜99)を入れた。** 数が入力に無いときの既定の数は、AI が決めることもあり、画面では分からない。そのため「×N」の掛け算はサーバーが行う
- **変更(PATCH)の body は、設計 §6.6 の表の操作ごとに形を分けた。** 状態・売り場・数量(数と単位の組)のどれか1つだけを受け付け、2つの操作をまとめた body は断る

### P2-2 品目の API(F-3、F-4、F-5.3、F-5.5)

**Files:** `db/schema.ts`(`item`・`item_add`・`item_memory`)、`src/shared/items.ts`・`placement.ts`、`src/server/items.ts`・`addItem.ts`・`classify.ts`、`routes/api/g/[groupId]/items/`

- [x] 表・索引と migration
- [x] 覚えた品目と辞書の判定を `src/shared/placement.ts` に純関数で置く(画面とサーバーで共有。設計 §6.5)
- [x] `resolvePlacement`(覚えた品目 → 辞書 → 「その他」。AI は P3-1 で足す。差し込む場所だけ作る)
- [x] `POST items`(画面のつくった id で二重にしない・同じ品目はまとめる F-4.4)。既にあるかは `id` と `group_id` で引き、ほかのグループの id と衝突したら 409。`onConflictDoUpdate` を使わない(設計 §6.6)
- [x] `PATCH items/:id`(状態・売り場・数量)。売り場・数量を変えたら `item_memory` を `user` で上書き(F-5.5)
- [x] 入力の Zod は `.strict()`。作った人・買った人・時刻はサーバーが入れる。`storeId` は同じグループの売り場かを確かめる(設計 §6.6)
- [x] `DELETE items/:id` と `POST items/:id/restore`
- [x] 売り場の削除(P1-5)で、消す売り場を指す `item.store_id`(削除済み・購入済みの行も)と `item_memory.store_id` を null にする。`src/server/stores.ts` の `saveStores` の batch で、`deleted` の前に入れる(コメントの場所)。D1 は外部キーを効かせるので、`item` が残っていると売り場の delete が断られる。cascade(`set null`)には頼らない。テストは「品目のある売り場を消すと、品目の `store_id` が null になり、batch が通る」
- [x] `GET items`(買うもの全部と、今日の購入済み)と `item_memory`
- [x] どのクエリにも `group_id` の条件があることを、ほかのグループの id を使ったテストで確かめる

**確かめること:** 単体テストと、`curl` でほかのグループの品目を触れないこと。

決めたこと:

- **追加の id を `item_add` の表に残す。** まとめた追加(F-4.4)は品目の行に id が残らないので、品目の表だけでは送り直しを見分けられず、数を二重に足してしまう。新しい行をつくった追加も同じ表に入れ、既にあるかを確かめるのは、`item_add` を `id` と `group_id` で引く1か所だけにした。30日を過ぎた行の掃除は P4-3 の `crons/purge.ts` に足す
- **まとめ・新しい行・`item_add` を1つの `db.batch` で書く。** まとめる先があるかを insert の `not exists` で決めるので、同じ品目を2人が同時に追加しても行は1つになる(database-rules の「先に update、0行なら insert」を、1回の batch にした)
- **「×N」は、まとめるときにも掛けた数を足す。** 足した結果も上限の9999で止める
- **追加では `item_memory` の行をつくらない。** 行があるときだけ、回数・最後に使った時刻・表示名を更新する。行をつくるのは人が売り場か数量を変えたとき(`user`)と、P3-1 の AI(`ai`)。辞書や「その他」で決まった品目まで覚えると、「その他」に決まった品目は次から覚えた品目に当たり、P3-1 の AI が呼ばれなくなるため。そのため辞書の品目は、人が変えるまで「よく買うもの」(P2-4)に出ない。P2-4 で困るなら、そこで決め直す
- **覚えた品目の上書きは、変えた値だけ。** 売り場を移したら売り場だけ、数量を変えたら数と単位だけを書き、`source` を `user` にする。行が無ければ、品目の今の値で行をつくる。`item_memory` の主キーは `(group_id, name_key)` なので、ここでは `onConflictDoUpdate` を使っても、ほかのグループの行には当たらない
- **`storeId` は、先に引いて無ければ 404 にし、更新の SQL にも `exists` を入れる。** 引いた後に売り場が消されても、消えた売り場を指さない
- **非表示の売り場の品目は、読むときに「その他」に出す。** `item.store_id` は書き換えず、`src/shared/placement.ts` の `shownStoreId` で決める(P2-3 の画面で使う)。売り場を表示に戻せば、品目も戻る
- **売り場の削除は、`detachStores(groupId, storeIds, now)` が返す2つの文を、売り場を消す batch の先頭に入れる。** その売り場の品目と覚えた品目の `store_id` を null(「その他」)にする。覚えた品目は消さずに残し、数・単位・回数を使い続ける。外部キーにも `on delete set null` を付けたが、アプリはそれに頼らない
- **消した品目の変更は断る(404)。** 2回目の削除は、最初の削除の時刻のまま同じ行を返す
- **書き込みを `src/server/items.ts` と `addItem.ts` に分けた。** 1ファイルの行数の上限(oxlint の `max-lines`、300行)を超えたため。P3-3 の publish はこの2つの書き込み関数の中で呼ぶ

### P2-3 リストの画面(F-3.1、F-3.4〜F-3.9、F-4)

**Files:** `pages/g/[groupId]/index.vue`、`index.server.ts`、`src/client/list/`(状態・楽観的更新・取り消し)

- [x] 入力欄と「×N」(F-4.2)。`parseItemInput` で読み取る(F-4.3)
- [x] 売り場ごとのまとまり(F-3.4)と「その他」
- [x] 行全体を押して購入済み。取り消し線とチェック → 畳む(F-3.5)。reduced motion では即時
- [x] 「買うもの」「購入済み(今日の分)」のタブ。購入済みを押すと戻す(F-3.6)
- [x] 取り消すトースト(F-3.7)
- [x] 「…」: スマホはシート、PC はメニューと行の −/＋(F-4.5)。売り場の移動(F-3.8)・削除(F-3.9)
- [x] 楽観的更新と、失敗したときに戻す処理(設計 §6.6)
- [x] 確かめたこと(`pnpm dev` と Playwright の Chromium、2026-12-03):
  - Slow 4G 相当(遅延 562.5ms)で、購入済みのチェックは押してから 19ms、追加の行は 6ms で出た。返事が届いたのは約 585ms 後
  - 通信を切って購入済みにすると、行が買うものに戻り、「保存できませんでした」のトーストが出た
  - 「牛乳」を足した後に「牛乳」を ×3 で足すと、1行のまま4本になり、読み直しても4本のまま
  - 購入済み → 取り消す、購入済みのタブから戻す、売り場の移動、削除 → 取り消す。どれも読み直した後も画面のとおりに残る
  - reduced motion では、購入済みにした行が 11ms で消えた
  - P1-5 の確かめること: スーパーを非表示にして保存すると、スーパーの品目が「その他」に出て、表示に戻すとスーパーに戻る。まとめ方は `src/client/list/model.test.ts` で単体テストにした

**確かめること:** 通信を遅くした状態(DevTools の Slow 4G)でも、押した瞬間に画面が変わる。通信を切ると元に戻ってトーストが出る。

決めたこと:

- **画面の状態は、品目の行の配列1つ(`src/client/list/state.ts`)。** 買うもの・購入済み・売り場ごとのまとまりは、この配列から `model.ts` の純関数で出す。行は押した瞬間に書き換え、返事が来たらサーバーの行で上書きし、失敗したら操作の前の行に戻す
- **返事で書き換えるのは、その行に後から操作していないときだけ。** 行ごとに最後の操作の番号を持ち、前の操作の返事や失敗で、後の操作の結果を巻き戻さない。同じ行の要求は押した順に1つずつ送る。購入済みと取り消しが逆の順にサーバーへ届かないようにするため
- **追加してすぐに出す行の売り場・数・単位は、覚えた品目と辞書で決める。** どちらにも無ければ「その他」に出し、返事で置き換える。同じ品目・同じ単位の買うものがあれば、その行に足す(F-4.4)。足す数と単位の式は `addedAmount`(`src/shared/placement.ts`)にまとめ、サーバーの `addItem` と同じ式を使う
- **まとめた追加の取り消しは、画面が足した数を引く。** 引いて0以下になるなら消す。返事にはサーバーが足した数が入っていないので、画面が予想した数を使う。AI が数を決める P3-1 では、予想とずれることがある
- **数量の −/＋ と単位の変更には、取り消すトーストを出さない。** 反対のボタンで戻せるため。1回分より少なくなるときは「−」を押せなくした(消すときは「…」から)
- **単位を替えると、増減の幅が同じ単位どうし(個→本、kg→L)は数を残す。** 幅が変わるとき(個→g)は、その単位の1回分(100g・1kg・1個)にする。「3個」を g に替えて「3g」にしないため
- **「×N」は 1〜99。** 入力の数(「卵2パック」)にも掛ける(設計 §6.4)。キャンバスは入力に数があると「×N」の所にその数を出すが、掛け算が見えなくなるので、いつも「×N」を出す
- **失敗のトーストは `reportGroupError` に任せる。** 断られた理由の文言があればそれを出して画面を読み直し、通信が切れたときは「保存できませんでした」を出す。読み直したら、画面の品目をサーバーの品目に入れ替える
- **品目の API が通ったときは、`c.json` ではなく値で返す。** `c.json` で返すと Void が出す応答の型が never になり、画面の `fetch` で `item` を読めなかったため
- **売り場の英字の見出しは、売り場の種類で決める。** 名前を変えても種類は残るので、「イオン」に変えたスーパーは SUPERMARKET のまま。種類なしの売り場は英字を出さない。自分で足した売り場も、売り場の編集で種類を選べば英字が出る(2026-12-04 に変えた)。「その他」は OTHERS
- **PC の「…」は、ページに1つのメニュー(`popover="auto"`)。** Esc と外側のクリックで閉じ、閉じたら「…」のボタンへフォーカスを戻す。最上位の層に出るので、開いたボタンの位置から置き場所を決め、スクロールしたら閉じる

キャンバスと違えたところ:

- 帯の下の余白は、キャンバスの 8px ではなく `space-8`(32px)にした(screen-rules §1)
- 「×N」が1より大きいときの塗りは、キャンバスの `orange` ではなく `ink` にした。1画面に強い色は帯の1色だけ(screen-rules §0.4)
- 「×N」の小窓と PC のメニューに影を付けない(screen-rules §0.6)。メニューは `ink` の枠で背面と分けた
- 行の −/＋、「×N」の小窓のボタン、単位のチップは、押せる場所を 44px にした(キャンバスは 36〜40px)
- 単位のチップは、キャンバスの13個ではなく、単位の一覧(`UNITS`)の全部と「なし」を出す
- 送るボタンは、スマホは丸い「＋」、PC は「＋ 追加する」のピル(92de39d で替えた)。Enter で送れることは変わらない
- 買うものが無いときは、文言に「品目を入力する」のボタンを添えた(screen-rules §2)。押すと入力欄にフォーカスが移る
- PC の入力欄の行(タブと入力欄)は、上に貼り付けない。帯が上に貼り付いて縮むので、重なりを避けた
- 帯のスターバースト(件数)と、購入済みのタブの「すべて消去」は作っていない。計画の P2-3 に無く、「すべて消去」は消す API も無い
- PC の売り場は2列に並べた。右の列の「最近買ったもの」(F-8.2)は P4-2 で足す

### P2-4 候補(F-3.2、F-3.3、F-8.3)

**Files:** `src/client/list/suggest.ts`(絞り込みと並び)、`src/client/list/ItemSuggestions.vue`(候補の欄)、`src/client/list/ItemComposer.vue`(combobox)、`src/server/items.ts`(`purchaseCounts`)

- [x] 300ms 待ち・変換中は絞り込まない・前方一致 → 部分一致・最大8件(設計 §6.7)
- [x] 何も打っていないときは「よく買うもの」
- [x] 高さを固定した候補の欄(F-3.3)
- [x] combobox の ARIA と ↑↓・Enter(F-8.3)
- [x] 確かめたこと(`pnpm dev` と Playwright の Chromium、360px と 1280px、2026-12-03):
  - 打ってから 120ms では絞り込まず、470ms では「『ぎゅう』の候補」に替わり、先頭が牛乳になった
  - `compositionstart` の後に「とう」を入れて 500ms 待っても絞り込まず、`compositionend` の 450ms 後に豆腐・豆乳などが出た
  - ↓↓↑ で `aria-activedescendant` が 0 → 1 → 0 と動き、Enter でその品目を足した。Esc で `aria-expanded` が false になり、打つと開き直した
  - 候補を押すと、いつもの追加のトーストが出て、その品目は「よく買うもの」から外れた。買うものにある品目は「リストにあり」と出る
  - 空の入力では、牛乳(3回)・豆腐(2回)・卵(2回)・食パン・バナナの順に出た。買うものにあるトイレットペーパーは出ない
  - 開く・閉じる・絞り込む・↑↓・フォーカスを外す・戻す、の間で入力欄の位置は変わらず、`layout-shift` は1件も記録されなかった(`hadRecentInput` の分も数えた)
  - `purchaseCounts` のクエリは `item_group_id_purchased_at_idx` の範囲で引く(`explain query plan` が `SEARCH`)

**確かめること:** 候補の出し入れで入力欄が動かない(DevTools の Layout Shift を見る)。

決めたこと:

- **「よく買うもの」は、覚えた品目と直近60日に買った品目を合わせて並べる。** 追加では `item_memory` の行をつくらない(P2-2)ので、覚えた品目だけでは、人が売り場か数量を直した品目と AI が振り分けた品目しか並ばない。辞書の品目(牛乳・卵など)は、いちばんよく買うのに出てこない。そこで、リストの loader が購入済みの `item` を nameKey ごとに数えて返す(`purchaseCounts`、上位100件)。覚えた品目の書き方は変えない。変えると、「その他」に決まった品目まで覚えて、P3-1 の AI が呼ばれなくなるため(P2-2 の決めたこと)
  - 回数は、覚えた品目の `use_count` と買った回数のうち多いほう。同じなら、最近使った・買ったほうを先にする
  - 60日に区切るのは、読む行の数を抑えるため。家族が週に数十品を買うなら、1回の表示で数百行を読む(見積もり。測っていない)。D1 の無料枠は1日500万行
  - 候補の元は画面に全部あるので、打つたびには通信しない(database-rules の「読み取りの量」)
- **打っているときも、直近に買った品目を候補に入れる。** 並びは前方一致 → 部分一致、その中は回数の多い順で、辞書だけの品目を後ろに置く。辞書の品目は読み(「ぎゅうにゅう」)でも当てる
- **候補を押すと、名前だけを渡して、いつもの追加の処理を通す。** 売り場・数・単位は、追加の処理が覚えた品目と辞書で決める(設計 §6.5)。そのため、追加した瞬間の行も、トーストも、取り消しも、手で打ったときと同じになる。「×N」は候補にも掛け、候補に出す数も掛けた後の値にする
- **候補の数と売り場は、追加したときに入る値を出す。** 覚えた品目にも辞書にも無い品目(AI が決める)は出さない
- **スマホは入力バーの後ろから候補の欄を上へ出し、PC は入力欄の下に重ねる。** どちらも `position: absolute` にして、入力欄も下の内容も動かさない。スマホの欄は高さを固定し(見出し 32px + チップの行 60px)、0件でも同じ高さにする。PC は6行分の高さを下限にし、8件までは伸ばす。置き方はキャンバス(B1・D1)に合わせた。PC の影は使わず、screen-rules §0.7 に従って枠線にした。開くのは入力欄にフォーカスがあるときで、Esc で閉じ、打つかフォーカスし直すと開き直す
- **候補の中身が替わったら、見出しと候補の要素を作り直す。** 同じ要素の中身だけを替えると、幅の変わったチップの後ろが横にずれ、Chrome はそれを `layout-shift` に数えた(1回あたり 0.004)。新しく入れた要素はずれに数えない
- **候補は1つの listbox で、スマホはチップ、PC は行に見せる。** フォーカスは入力欄に残し、選んでいる候補を `aria-activedescendant` で伝える(WAI-ARIA の combobox)。候補は `<li role="option">` で、押したときに入力欄からフォーカスが外れないよう `mousedown` を止める。↑↓ はすべての候補の間を回る。候補を選んで足すと、候補を閉じる。打つか ↓ を押すと、また開く
- **変換中に絞り込まないのは、v-model に任せた。** Vue の v-model は `compositionstart`〜`compositionend` の間 `text` を変えないので、300ms の待ちも始まらない。Enter は `isComposing` のときに何もしない
- **「リストにあり」は、いま買うものに同じ nameKey の品目があるとき。** 押すと、名前を打って送ったときと同じく、その行に数を足す(F-4.4)。はじめは押せなくしていたが、リストにある品目しか候補に無いと ↑↓ で何も選べず、キーボードで操作できないように見えた(2026-12-03)
- **デザインシステムの Chip は高さ 36px だが、44px にした。** 押せる場所は 44px 以上(screen-rules §3)
- 計画にあった `src/client/components/ItemCombobox.vue` はつくらず、`src/client/list/` に置いた。入力欄と「×N」と同じ部品の中で、リストの画面でしか使わないため

## P3 AI とリアルタイム

### P3-1 振り分けの AI と上限(F-5.3、F-5.4)

**Files:** `db/schema.ts`(`ai_usage`)、`src/server/ai/client.ts`、`src/server/ai/classify.ts`、`src/server/ai/usage.ts`

- [x] `ai`・`@ai-sdk/anthropic` を入れ、版を固定する。`generateText` + `Output.object` の書き方を公式で確かめる。`@ai-sdk/vue` は P3-2 で入れる
- [x] 振り分け(設計 §8.1)。売り場はグループの名前の enum。8秒で打ち切る
- [x] `resolvePlacement` の3番目に差し込み、結果を `item_memory`(`ai`)に保存
- [x] 回数の数え方(設計 §8.4)。1つの `update ... where count < limit returning` で増やす。振り分けはグループの日次(50回)とアプリ全体の2行。どちらかで止まったら先に増やした行を戻す。戻すのは Anthropic の API のエラーのときだけ
- [x] 追加した本人にだけ「AIが判定」のトースト(F-5.4)。`model.ts` の `aiPlacementMessage` で出すかを決め、追加のトーストを置き換える(取り消しはそのまま使える)
- [x] Anthropic の料金表で1回の料金を見積もり、`AI_APP_MONTHLY_LIMIT_DISH`・`AI_APP_MONTHLY_LIMIT_CLASSIFY` の値と式を [environments](../guidelines/environments.md#ai-の上限の値) に書く

**確かめること:** 辞書に入れていない品目で AI が呼ばれ、2回目は呼ばれない。キーを外すと「その他」に入り、追加は止まらない。

- [x] 確かめたこと(単体テスト、2026-12-03): AI は、モデルを `MockLanguageModelV4` に替えて試した(`src/server/classify.test.ts`)。
  - 辞書にも覚えた品目にも無い品目では1回呼ばれ、`item_memory` に `source = ai`・`use_count = 1` で入る。同じ品目の2回目は呼ばれない。辞書の品目では呼ばれない。
  - 送る中身には品目名と表示中の売り場名が入り、非表示の売り場とユーザー id は入らない。
  - キーが無い・上限・API のエラー・時間切れ・一覧に無い売り場の返事のどれでも「その他」(`fallback`)になり、追加は通る。
  - 回数が戻るのは API のエラーのときだけ。時間切れ(エラーが API のものでも)と検証の失敗では戻らない。時間切れの条件をコードから外すと、テストが落ちることも確かめた。
  - AI を待つ間に人が `item_memory` を `user` で書いた行は、上書きしない。
  - 回数(`src/server/ai/usage.test.ts`): 同じグループで60回を同時に呼ぶと、50回だけ通る。3グループで60回を同時に呼ぶと、アプリ全体の上限30で止まり、グループの日次の合計も30になる(断られた分が残らない)。JST の日が替わると、同じ月の行のまま1から数える。月が替わると、アプリ全体も新しい行で数える。
- [x] 確かめたこと(`pnpm dev`、`ANTHROPIC_API_KEY` なし、2026-12-03): ログインしてグループをつくり、`POST /api/g/:groupId/items` で「ハンドソープ詰め替え」を足すと 200 で、`storeId: null`・`assignedBy: "fallback"` になる。「牛乳」は辞書どおりスーパーに入る。`ai_usage` は0行のまま(キーが無ければ数えない)。本物の Claude API はまだ呼んでいない。

決めたこと:

- **版:** `ai@7.0.187` と `@ai-sdk/anthropic@4.0.113`。最新の `ai@7.0.188` は公開から1日たっておらず、pnpm の `minimumReleaseAge` に掛かる。除外を足して入れるより、1つ前の版を選んだ。
- **呼び方:** `generateText` + `Output.object`(`node_modules/ai/docs` の 7.0 の docs で確かめた)。`@ai-sdk/anthropic` は、Haiku 5.5 では `output_config.format` の構造化出力を使う。返事の形は `{ store: enum(["その他", ...表示中の売り場名]), quantity: 正の数(9999まで), unit: enum(UNITS) }`。`store` は売り場の id に戻し、「その他」は `storeId: null` にする。
- **考えさせない:** Haiku 5.5 は既定で考え(adaptive)、effort の既定は high。振り分けは一覧から1つ選ぶだけなので、`thinking: { type: "disabled" }`、`effort: "low"` にした。出力のトークンと待ち時間を減らすため。
- **送り直さない(`maxRetries: 0`):** 送り直すと料金は掛かるが、回数は1つのまま。8秒にも収まらない。
- **打ち切り:** `AbortSignal.timeout(8000)` を自分で持ち、エラーが起きたときに打ち切ったかどうかを見る。AI SDK は、打ち切った後のエラーを API のエラーに包んで返すことがある。そのため、回数を戻すのは「API のエラーで、打ち切っていない」ときだけにした。
- **キーが無いとき:** 回数を数えずに「その他」にする。数えると、キーの無い環境で回数だけが減るため。
- **環境変数:** `ANTHROPIC_API_KEY` は任意。`AI_APP_MONTHLY_LIMIT_CLASSIFY`・`AI_APP_MONTHLY_LIMIT_DISH` は既定を0(呼ばない)にした。必須にすると、値を入れる前の push で `void deploy` が止まる。既定を計算した値にすると、キーだけを入れたとき、上限を確かめないまま AI が動く。0 なら、キーと上限の両方を入れたときだけ動く。DISH を使うのは P3-2 だが、`void secret put` は `env.ts` に無い名前を断るので、先に宣言した。
- **数える文:** その月の行がまだ無いことがあるので、`update` ではなく `insert ... on conflict do update ... where 上限の条件 returning` の1文にした(`email_quota` と同じ形)。主キーが `(group_id, month)` なので、ほかのグループの行は書き換えない。グループの行では、日が替わったときの数え直しも同じ文に入れた。料理からで先に行ができると `classify_day` が null になるので、条件は `is not` で書いた。
- **`item_memory` への保存:** `onConflictDoNothing` で入れる。AI を待つ間に同じ品目の行ができていたら(人が直した `user` の行を含む)、そのままにする。`use_count` は0で入れ、続く追加の batch が1にする。AI が「その他」を選んだときも覚える。もう一度呼んでも同じ答えになり、回数だけが減るため。
- **テストから本物の API を呼ばない:** `vite.config.ts` の `test.setupFiles`(`src/server/testing/setup.ts`)が、全テストで `src/server/ai/client.ts` を差し替える。`.env` に本物のキーがあっても、`addItem` を通るテストは API を呼ばない。
- **`ai_usage` と `deleteGroup`:** 外部キーが無いので、`deleteGroup` がそのグループの行も消す。`__app__` の行は残す。

残したこと:

- **「AIが判定」のトースト(F-5.4):** サーバーの側はできた。画面では、P2-3 の `src/client/list/state.ts` の `add()` が返す `done`(保存された品目)を見る。`saved.id === request.id` で `saved.assignedBy === "ai"` なら、「AIが判定:〈売り場名〉」を出す(`storeId` が null なら「その他」)。まとめた行(`saved.id !== request.id`)には前の追加の `assignedBy` が残っているので、出さない。出すのは追加した本人の画面だけで、live で届いたほかの人の追加では出さない(設計 §6.5)。
- **まとめた行の売り場:** 前の追加が「その他」(`fallback`)のまま残っていて、2回目に AI が動いて同じ単位の行にまとまると、その行は「その他」に残る。`item_memory` には AI の売り場が入るので、次の追加からは正しい売り場に入る。残った行の売り場まで直すかは決めていない。
- **料金の実測:** 本物の API はまだ呼んでいない。キーを入れて呼び始めたら、Claude Console の Cost の画面で1回あたりのトークン数を測り、[environments](../guidelines/environments.md#ai-の上限の値) の推測を置き換える。

### P3-2 料理から(F-6.1〜F-6.8)

**Files:** `db/schema.ts`(`dish_log`・`dish_cache`・`ai_user_usage`)、`src/server/ai/dish.ts`、`routes/api/g/[groupId]/dish.ts`、`routes/api/g/[groupId]/items/bulk.ts`、`pages/g/[groupId]/dish/`

- [x] B2: 料理名・人数(1〜8)・最近つくった料理(F-6.7)・今月の残り回数(F-6.8)
- [x] `POST dish`: キャッシュ → 上限(グループ・1人・アプリ全体の3つ) → `streamText` + `Output.object`(設計 §8.2・§8.4)。キャッシュに当たれば一度に返す。キャッシュのキーは `JSON.stringify` した配列の sha256(設計 §5.1)
- [x] 回数を戻すのは Anthropic の API のエラーのときだけ。返事の途中で接続を切っても戻らないことを確かめる
- [x] B3: `useObject` で届いた順に出す。材料と調味料に分ける(F-6.2)。調味料ははじめ外す。最近買ったものは外して日付を添える(F-6.3)。「なくても作れます」(F-6.4)。買う数・単位を出す(F-6.5)
- [x] `POST items/bulk`: `dish_name` 付きで追加(F-6.6)・`dish_log` に1行。件数・各行・売り場・料理名をサーバーで確かめ直す(設計 §8.2)
- [x] リストの行に「肉じゃが用」を出す(F-6.6)
- [x] 失敗したときの文言と再試行(設計 §8.5)

**確かめること:** 同じ料理・人数の2回目は AI を呼ばず、回数も減らない。31回目で止まる(上限を一時的に2にして確かめる)。Workers の CPU 時間を `void` のログか Cloudflare のダッシュボードで見て、10ms を超えていないか。

- [x] 確かめたこと(単体テスト、2026-12-03): AI は `MockLanguageModelV4` の `doStream` で流して試した(`src/server/ai/dish.test.ts`)。
  - 同じ料理・人数の2回目はキャッシュから返し、AI を呼ばず、回数も増えない。「肉 じゃが」のような書き方の違いも同じキーになる。人数・売り場の並びが違うときと、30日を過ぎた行では当たらない。
  - 送る中身には料理名・人数・表示中の売り場名が入る。`thinking: disabled` と `effort: "medium"` を付ける。
  - キーが無いときは数えずに断る。上限なら断る。
  - 回数が戻るのは、最初の文字が届く前の API のエラーのときだけ。流れている途中のエラー、時間切れ、検証の失敗では戻らない。途中で読むのをやめても(接続を切ったときと同じ)、最後まで流してキャッシュに入れ、回数は戻さない。`!started` の条件をコードから外すと、テストが落ちることも確かめた。
  - 回数(`src/server/ai/usage.test.ts`): 同じグループで40回を同時に呼ぶと30回だけ通る。1人は、グループをまたいでも30回で止まる。アプリ全体で止まったら、先に増やしたグループと本人の行を戻す。上限0なら呼ばない。振り分けの回数とは別に数える。
  - まとめて追加(`src/server/dish.test.ts`): 料理名付きで入り、`dish_log` に1行。買うものの同じ品目には数を足し、料理名の無い行には料理名を付ける。同じ品目が2行あれば1行にまとめる。人が直した売り場があればそちらに入れ、`item_memory` を上書きしない。ほかのグループの売り場は断り、何も入れない。同じ id の送り直しと同時の送信は1回だけ入れる。25品を入れられる。グループを消すと `dish_log` も消える。
- [x] 確かめたこと(`pnpm dev`、`ANTHROPIC_API_KEY` なし、Playwright で 390px と 1280px、2026-12-03):
  - キーが無いと、「材料を調べる」で 503 になり、B3 に「材料を出せませんでした。もう一度お試しください」と「もう一度調べる」が出る。
  - `dish_cache` に肉じゃがの行を手で入れて調べると、一度に出る。玉ねぎ・しょうゆ(先に購入済みにした)は外れ、「12月3日 購入・残ってるかも」「12月3日 購入・家にあるかも」が付く。さやいんげんに「なくても作れます」が付く。調味料ははじめ外れる。
  - 「N品をリストに追加」でリストに移り、トーストが出て、行に「肉じゃが用」が出る。B2 に戻ると、最近つくった料理に出て、押すと料理名と人数が入る。
  - スマホで B3 から端末の戻るを押すと、読み直さずに B2 に戻り、入れた料理名が残る。
  - 流れてくる途中の表示は、キーが無いので画面では見ていない(単体テストだけ)。

決めたこと:

- **B3 は別の URL にせず、`/dish` の中で `#pick` を履歴に積む。** 別のページにすると、移るときに流れている返事を捨てるか、結果をどこかに置いて渡す必要がある。同じページなら `useObject` をそのまま使え、端末の戻るでも B2 に戻れる。Void は、ハッシュだけが変わる戻るでは loader を呼ばないことを確かめた。読み直したときに `#pick` が残っていたら外す(結果は残っていないため)。PC(`lg` 以上)は左に B2、右に B3 を並べる。帯は1つにして、スマホで材料を選ぶ間だけ橙の PICK UP に替える。帯を2つ置くと、端末の上の端の色(AppHeader が帯の色にそろえる)が、隠れたほうの帯の色になるため。
- **サーバーは流れてくる途中の形を読まない。** `Output.object` は既定で、文字が届くたびに途中までの JSON を読み直す。手元の Node で測ると、25品(約3,100文字)を4文字ずつ流したとき約12.5ms で、Workers Free の CPU 10ms を超える。そのため `parsePartialOutput` を何もしない関数に替え、最後に1回だけ検証する。途中の形は画面の `useObject` が読む。
- **流し終えるまで続ける。** `streamText` の `consumeStream()` を `waitUntil` に渡す。利用者がページを閉じても最後まで受け取り、キャッシュに入れる。回数はもう使っているので、結果を捨てない。
- **考えさせない。effort は medium。** 一覧から選ぶ振り分けより考えることが多いので low にはしない。thinking は待ち時間が長くなるので切った。
- **打ち切りは45秒、出力は3,000トークンまで。** 25品で約1,500トークンなので倍の余裕を持たせた。送り直さない(`maxRetries: 0`)のは P3-1 と同じ。
- **数の細かい条件は返事の形で縛らない。** `@ai-sdk/anthropic` は構造化出力で使えない条件(最大・最小など)を外して送り、検証は手元で行う。1品の数が外れるだけで全部が落ちないよう、買う数は `buyAmount` で0.5刻みに切り上げ、0以下は1にする。
- **まとめて追加は、`json_each` を使った文でまとめて書く。** D1 Free は1回の呼び出しで50文までなので、1品ずつ文を書くと25品で超える。`dish_log` の1文と、更新・追加・`item_add`・`item_memory` の更新と追加の5文で、品目の数によらず6文の `db.batch` にした。drizzle の `db.run(sql)` は D1 の batch に入れられないので、`update`・`insert ... select` の書き方を使った。
- **売り場は、覚えた品目があればそちらを使う。** AI の売り場より、人が直した売り場や前に決まった売り場を優先する(F-5 の順と同じ)。覚えていない品目は、AI の売り場で `item_memory` に `source = ai` で入れる。
- **まとめた行の料理名は、無いときだけ付ける。** 前の料理から入った行には、前の料理名を残す。
- **送り直しは同じ結果を返す。** 画面が返事ごとに `dish_log` の id と品目の id をつくり、同じ id が来たら入れ直さずに前の品目を返す。
- **添える文言は「M月D日 購入・残ってるかも」。調味料は「家にあるかも」にする。** 調味料は14日では使い切らないことが多いため。
- **残りの回数は、グループと本人の少ないほうを出す。** アプリ全体の残りは出さない(利用者が知っても変えられないため)。上限に当たったら、キャッシュに当たる料理でもボタンを押せなくする。押せるかどうかを料理名ごとに変えると、分かりにくいため。
- **AI を呼んだ後は、残りの回数を読み直す(`router.refresh()`)。** キャッシュに当たったときは読み直さない。
- **キャッシュの時刻はサーバーが渡す `now` を使う。** テストで期限を確かめるため。30日を過ぎた行は、次に同じキーで呼んだときに置き換える。
- **行は、名前と種類が届いてから出す。** 種類が無いと、材料と調味料のどちらに置くか決まらず、行が飛ぶため。
- **選ぶ画面のチェックは橙にした。** 帯の色(`orange`)に合わせた。
- **B2 では、ボタンを最近つくった料理より上に置く。** スマホで、料理名を入れてすぐ押せるようにするため。
- **`@ai-sdk/vue@4.0.187`** を入れた。`ai@7.0.187` と同じ版の組で、`minimumReleaseAge` にも掛からない。

残したこと:

- **本物の API での確かめ:** キーを入れて、流れてくる途中の表示、返事の中身(材料の数・売り場・買う数)、Workers の CPU 時間(ダッシュボード)を見る。31回目で止まることは、`AI_APP_MONTHLY_LIMIT_DISH` を一時的に2にして確かめる。プロンプトの良し悪しはまだ見ていない。
- **`dish_cache` の古い行を消す定期処理:** 30日を過ぎた行は使わないが、消してはいない。P4-3 の掃除で足す。
- **まとめて追加した品目の live の知らせ:** P3-3 で、`addDishItems` の後に publish するようにした。

### P3-3 リアルタイム(F-3.10)

**Files:** `src/server/live.ts`、`routes/live.ts`、`src/client/list/live.ts`、`src/shared/live.ts`

- [x] `defineLiveStream` と `onSubscribe`。トピックは `group:<groupId>:<liveEpoch>` で、メンバーかと `liveEpoch` が今の値かを確かめる(設計 §7.1)
- [x] メンバーを外したら、`liveEpoch` を上げて `member` を消した後に、古いトピックに最後の通知(新しい `liveEpoch`)を流す(設計 §7.2)。残るメンバーの画面は購読し直す
- [x] 品目の API が保存の後に publish する。publish は `src/server/items.ts`・`addItem.ts`(と料理からの `dish.ts`)の書き込み関数の中で呼ぶ(ハンドラから `item` 表を直接書かない)。画面ごとの `clientId` で自分の操作を無視する(下の「決めたこと」)
- [x] 売り場・メンバーの変更の通知
- [x] 画面が前面にある間だけつなぐ。`hidden` で SSE を閉じ、`visible` でつなぎ直して読み直す(設計 §7.1)。`updated_at` の新しいほうを残す
- [ ] 本番で、2人が1日使ったときのリクエスト数と Durable Objects の起きている時間(GB 秒)を見て、[environments](../guidelines/environments.md#無料枠) と ADR 0003 に書く
- [x] 確かめたこと(単体テスト、2026-12-03): `src/server/live.test.ts` で、メンバーは今の `liveEpoch` のトピックだけを購読でき、メンバーでない人・外された人・形の違うトピックは断られる。追加・変更・削除・戻す・料理からのまとめた追加が、保存した行と `clientId` を今のトピックに流す。送り直しと断られた操作は流さない。外した後の変更は新しいトピックにだけ流れ、外す・抜けるは古いトピックに新しい `liveEpoch` を流す。売り場の保存は `stores` を流す。`src/client/list/state.test.ts` で、届いた行の差し替え・消した行を外す・古い行を捨てる・自分の返事がほかの人の変更より古ければ当てない・失敗してもその間の変更を巻き戻さない・読み直した後の古い返事を当てない、を確かめた。`live.test.ts` で、自分の画面の通知だけを無視する
- [x] 確かめたこと(`pnpm dev`、2026-12-03。Playwright で3人を別々のブラウザのコンテキストで動かした): A の追加が B の画面に29ms、B の購入済みが A の画面に28msで出た。A の画面には自分の追加の行が1つだけ出る。メンバーでない C が `group:<id>:0` を購読すると `FORBIDDEN`(onSubscribe の 403。Void は購読ごとの結果で返し、HTTP は 200)、ログインしていない接続は 403。B の画面を `hidden` にすると EventSource が閉じ(開いている数 0)、その間の A の追加は届かない。`visible` に戻すと、`GET /live` → `POST /live`(購読)→ `GET /g/<id>`(読み直し)の順に送り、63ms で A の追加が出た。つなぎ直した後の追加も23msで届く。C を入れてから A が B を外すと、B の画面は `/groups/new` へ移り、B が `group:<id>:1` を購読すると `FORBIDDEN`。残った C には、外した後の A の追加が29msで届いた

決めたこと:

- **自分の操作の見分けは、操作ごとの `mutationId` でなく、画面ごとの `clientId` にした。** ある画面の操作の通知は、その画面の通知とちょうど同じなので、画面ごとの値で足り、送った値を覚えておく必要もない。同じ人のほかのタブには届く。誰が操作したか(`actorId`)は、使う画面がまだ無いので流さない。設計 §7.2 を直した。
- **購読してから読み直す。** 設計は「読み直してからつなぎ直す」だったが、その順ではその間の変更を取りこぼす。購読を先にし、読み直す間に届いた通知は、読み直した後に当てる。設計 §7.1 を直した。
- **切れたら、void/live のつなぎ直しを使わずに閉じて、つなぎ直しと読み直しを自分で行う。** void/live の再接続は購読を戻すが、画面には知らせないので、切れていた間の変更を読み直せないため。待ちは2秒から倍にし、60秒で止める(live の枠を使い切った日に、読み直しを繰り返さないため)。
- **購読が断られたら読み直す。** 外されていれば loader が `/` へ送り、`liveEpoch` が上がっていれば新しい値で購読し直す。断られた理由の文言は見ない。
- **流すトピックの `liveEpoch` は、品目を書いた文の `returning` の副問い合わせで読む。** D1 への往復は増えない。書いた文で読むので、外した後の変更が古いトピックに流れることはない。追加は書いた後に引く文、売り場の保存は保存の後の読み直しと並べて読む。
- **publish は待ってから応答する。** 書き込み関数は `c.executionCtx` を持たず、Void に `waitUntil` を呼ぶ別の口も無いため。publish が失敗しても保存は失敗にしない(ログに書く)。画面は楽観的更新なので、待ちは見えない。
- **購読するのはリストの画面だけ。** 履歴・料理から・メンバー・売り場の画面は、開いたときの loader で足りる。
- **流すのは、品目・売り場の保存・外す・抜けるだけ。** 参加・表示名・引き継ぎ・グループの削除は、リストの画面に出るものが変わらないので流さない。消されたグループの画面は、次の操作の 404 で `/` に戻る。
- **ほかの人の購入済みは、チェックを見せる450msを置かずに畳む。** チェックの見せ方は、押した本人の確かめのためなので。

残したこと:

- **本番の使用量:** 上の最後の項目。デプロイして2人で1日使ってから、ダッシュボードで見る。
- **keep-alive で片付く秒数:** `hidden` が届かずに止まった画面の接続が、何秒で閉じるか(設計 §7.1)は見ていない。本番で確かめる。
- **PWA で別のアプリに切り替えたとき:** ホーム画面から開いた PWA は P4-3 で入るので、そのときに確かめる。デスクトップの Chrome では `visibilitychange` を起こして確かめた。
- **売り場の通知の手での確かめ:** 単体テストだけ。受けた画面は読み直すだけなので、手では見ていない。

**確かめること:** 2つのブラウザで、片方の追加・購入済みがもう片方に1秒以内に出る。メンバーでない人が `group:<id>` を購読すると 403。別のタブに切り替えると SSE が切れ、戻ると読み直してつながる(DevTools の Network で見る)。ホーム画面から開いた PWA で、ほかのアプリに切り替えたときも同じ。

---

## P4 履歴と仕上げ

### P4-1 履歴(F-7)

**Files:** `routes/api/g/[groupId]/log.ts`、`pages/g/[groupId]/log.vue`、`src/server/log.ts`、`src/shared/log.ts`

- [x] 買ったものを JST の日付ごとに、誰が・いつ買ったかと一緒に。14日ずつ「もっと見る」(設計 §5.2)
- [x] 履歴の＋で、もう一度リストへ。＋がチェックに変わり2秒で戻る(F-7.2)
- [x] 作った料理の一覧と「また作る」(F-7.3)
- [x] 抜けたメンバーは「抜けたメンバー」と出す

**確かめること:** 日付の境目(JST 0:00)の前後に買ったものが別の日に出る。

- [x] 確かめたこと(単体テスト、2026-12-03): `src/server/log.test.ts` で、D1 の代わりの SQLite に行を入れて試した。
  - JST の 23:59:59.999 と翌日の 0:00 に買ったものは、別の日に出る。1日の中は新しく買った順。
  - 買ったものがある日で14日ずつ返し、15日目は次の回に回す。次の日の境目(JST の 0:00)ちょうどに買ったものは前の回にだけ出て、1ミリ秒前のものは次の回に出る。14日以内なら次は無い。
  - JST の朝(UTC では前の日)に買ったものも、同じ日に出る。SQL の日の計算から JST のずれを外すと、このテストが落ちることも確かめた。
  - 買うもの・消したもの・ほかのグループの品目は出ない。買った人の表示名を出し、そのグループから抜けた人(ほかのグループには残っている)は null になる。
- [x] 確かめたこと(`pnpm dev`、2026-12-03): ログインしてグループをつくり、API で30品を足して購入済みにした。`void db execute` で買った時刻を20日に散らし、2品の買った人を null にした。
  - 390px で、日付・曜日の見出しの下に「たつ・18:49・1本」と出る。買った人が null の行は「抜けたメンバー」と出る。
  - ＋を押すとすぐチェックになり、トースト「「絹ごし豆腐」をリストに追加しました」と「取り消す」が出る。2秒後に＋に戻り、リストに入っている。別の品目で「取り消す」を押すと、リストに残らない。
  - はじめは14日分で、「もっと見る」で20日分になり、ボタンが消える。
  - 1280px で、品目名・数量・買った人・時刻を列に並べ、日付の横に「2 ITEMS」を出す(キャンバス D3)。
  - 買ったものが無いグループでは「まだ買ったものはありません。」と「リストを開く」を出す。
  - コンソールのエラーは0件。
- [x] 確かめたこと(作った料理 F-7.3、単体テスト、2026-12-03): `src/server/dish.test.ts` の `cookedDishes` で試した。
  - 同じ料理名もまとめず、新しい順に20件まで返す。21件目からは出ない。入れた品目の数と人数を返す。
  - ほかのグループの料理は出ない。
- [x] 確かめたこと(作った料理 F-7.3、`pnpm dev`、2026-12-03): グループをつくり、`void db execute` で手元の `dish_log` に6件(同じ「カレー」を2回、長い料理名を1件)を入れた。
  - 390px で、タブ「買ったもの 0 / 作った料理 6」が出る。作った料理のタブで、料理名の下に「2026.12.2・4人分・6品を追加」と「また作る」が並ぶ。長い料理名は折り返す。
  - 「また作る」を押すと `/dish?dish=カレー&servings=4` が開き、料理名に「カレー」、人数に4人分が入っている。AI は呼ばず、残りの回数は30回のまま。読み直しても同じ値が入る。`?dish=%20&servings=99` では何も入らず、2人分のまま。
  - 1280px で、タブを出さず、左に「BOUGHT 買ったもの」、右の列に「COOKED 作った料理」をカードで並べる(キャンバス D3)。
  - 作った料理が無いときは「まだ作った料理はありません。」と「料理からを開く」を出す。
  - コンソールのエラーは0件。

決めたこと:

- **14日の数え方:** 暦の14日ではなく、買ったものがある日で14日にした。しばらく買い物をしないと、暦の14日では1回目が空になり、「もっと見る」を押しても何も増えないことがあるため。
- **クエリは1つ:** D1 は遠いので、買ったものがある日を `select distinct` で15日分選ぶ文を `in` の中に入れ、1つの文で読む。15日目の行は読んでから捨て、前があるかを知る。日の計算は `cast((purchased_at + 9時間) / 1日 as integer)` で、定数は文に書き込む。D1 が値を実数で渡したときに割り算が切り捨てにならないため。
- **次の回の境目:** `before` は最後の日の JST の 0:00。日を途中で切らないので、画面は前の日の並びにそのまま足せる。
- **買った人:** `item.purchased_by` を、そのグループの今の `member` に left join して表示名を引く。行が無ければ(抜けた・アカウントが消えた)「抜けたメンバー」。
- **もう一度リストへ:** リストの画面と同じ `createListState` の `add` を通す(品目と覚えた品目は空で持つ)。数と単位は買ったときのものを送る。同じ品目が買うものにあれば、サーバーがその行に数を足す(F-4.4)。トーストに「取り消す」を付けた。キャンバスには無いが、リストの追加と同じく取り消せる操作なので(screen-rules §4)。
- **チェックの間:** 2秒の間にもう一度押しても足さない(`aria-disabled`)。追加が失敗したら、すぐ＋に戻す。
- **アバターを出さない:** キャンバスは買った人の頭文字を色の丸で出すが、人ごとに色を分けると「色で分類しない」(screen-rules §0.6)に当たる。名前を同じ行に出すので省いた。
- **タブ(F-7.3 で足した):** スマホは「買ったもの / 作った料理」のタブ(`AppPillTabs`)、PC はタブを出さず左右に並べる(キャンバス B4・D3)。スマホの見出し「BOUGHT」「COOKED」はタブと重なるので、読み上げにだけ残した。
- **タブの数:** 買ったものの数は、いま読んである日の品目の数。「もっと見る」で増える。全部の数を数えるにはクエリが1つ増え、遠い D1 を待つ時間が延びるため。
- **作った料理はまとめない:** 料理からの「最近つくった料理」(F-6.7)は同じ料理名を1つにまとめるが、履歴は記録なので1回ずつ出す(設計 §5.2 の「新しい順に20件」)。`dish_log_group_id_created_at_idx` の範囲で引き、`logPageLoader` の `Promise.all` に並べて読む。待つ回数は増えない。
- **また作る:** 料理からの画面を `?dish=料理名&servings=人数` で開き、料理名と人数を入れた状態にする。最近つくった料理を押したときと同じで、AI は人が「材料を調べる」を押すまで呼ばない。回数(F-6.8)を使う操作なので、押す前に確かめられるようにした。値は `dishPageLoader` が `dishRequestSchema` で確かめ、合わなければ何も入れない。
- **また作るのボタン:** キャンバスの40px のピルではなく `AppButton` の次点(`min-h-input`)を使う。押せる大きさ(screen-rules §3)と、ほかの次点のボタンにそろえるため。読み上げの名前は「カレー・4人分をまた作る」にした。

残したこと:

- **作った料理の「もっと見る」:** 20件より前は出さない(設計 §5.2)。要るようになったら、買ったものと同じく `before` で足す。
- **「もっと見る」の失敗:** 画面の文言とボタンの切り替えは作ったが、通信を切って試してはいない。

### P4-2 PC の仕上げ(F-8)

- [x] D1: 売り場のカードを横に並べ、右の列に最近買ったもの(F-8.2)
  - 確かめたこと(`pnpm dev` と Playwright の Chromium、2026-12-03): 1280px は売り場1列(648px)と右の列、1440px は2列、1920px は3列(413px)。390px は右の列を出さず、組み方は前と同じ。12品を買った後、右の列は新しい10件を日付と買った人つきで出した。買うものの行を押すとすぐ右の列の先頭に出て、取り消すと消えた。右の列の＋で「納豆」がスーパーに入り、＋は2秒チェックになって戻った。履歴の＋も同じ部品にして、同じ動きを確かめた
  - 決めたこと: 右の列は loader の1つのクエリ(`recentlyBought`。新しい10件)に、画面の品目(今日の分)を重ねて出す(`recentlyBought` in `model.ts`)。読み直さなくても、いま買ったもの・戻したものが映る。画面を開いた後にほかのメンバーが買ったものは、買った人の名前を持たないので日付だけ出す
  - キャンバスと違えたところ: 売り場のカードの列の数は、右の列を除いた幅で決め、1列 370px ほどを下回らせない(1280px では1列)。キャンバスの 300px の列は、44px の −/＋ を置くと品目名が4文字ほどで折り返すため。右の列の幅は `w-72`(288px)、＋は 44px(キャンバスは 36px)。日付は screen-rules §6 の `2026.12.2` の形
  - 2026-12-04 に右の列を外した。入力欄の候補「よく買うもの」と履歴の＋で同じことができ、リストの画面に同じ働きの欄が2つ並んでいたため。売り場のカードの列の数は、リストの幅いっぱいで決める
- [x] D2: 料理からの入力と材料の選択を左右に並べる(F-8.4)
  - 左右に並べる組み方は P3-2 で作ってあった。D2 ではキャンバスとの違いを2つ直した。調べる前の「PICK UP」の枠を、右の列の高さいっぱいに広げる。右の列が広いとき(32rem 以上)は、材料と調味料を左右に並べる。画面の幅ではなく右の列の幅で決めるので、`DishPicker` に `@container` を付けた
  - 確かめたこと(`pnpm dev`、Playwright の Chromium、AI の返事は `page.route` で肉じゃが9品を返した、2026-12-03): 1280px と 1920px では材料と調味料が左右に並び(列の幅 264px・584px)、1024px とスマホの 390px では縦に1列のまま。どの幅でも横にはみ出さない
  - キャンバスに合わせなかったもの: 「FOUND!」の帯の Starburst(件数)と、調べている間の点線の枠は、スマホ(B3)と同じく置かない。届いた順に材料を出すほうを残した。下の「リストに追加」も、デザインシステムの主ボタン(黒)のままにした。キャンバスの黒い帯と橙のボタンは、デザインシステムの Button にない形のため
- [x] E1〜E5: ログイン・グループ・設定の PC の組み方(F-8.5)
  - E1・E2(ログイン・メールでログイン・グループをつくる): 左に帯の色の面、右に中身を置く組み方は `BandFrame` で作ってあった。キャンバスと違っていたのは、左の面の説明の幅だけ。キャンバスは 480px で折り返すが、こちらは面の幅いっぱいに伸び、1920px の E2 では 880px の2行になっていた。`max-w-md`(448px)で折り返すようにした
  - 確かめたこと(`pnpm dev` と Playwright の Chromium、2026-12-03): 1280px と 1920px で、E1・E1-2(アドレスとコード)・E2(グループが0のときと1のとき)の説明が 448px で折り返す。前後のスクショを画素で比べると、変わったのは左の面の説明のまわりだけ。390px は前と同じ画素(コードの画面は、送り先のアドレスの文字だけが違う)。どの幅でも横にはみ出さない
  - 決めたこと: 説明の幅は、キャンバスの1行の字数に合わせた。キャンバスは 15px の文字を 480px で折り返すので1行32字。`body` は 14px なので、同じ32字になる 448px にした
  - キャンバスと違えたところ: 戻るボタンは、キャンバスの文字つきのピル(「← ログイン方法の選択」など)ではなく、デザインシステムの Button の丸い戻るのまま。文字つきの戻るはデザインシステムに無い。左の面の余白は、キャンバスの 56px・64px ではなくトークンで最大の `p-8`(32px)。右の列のロゴとだんごの絵、ログインの補足の文(「パスワードは使いません…」)はキャンバスに無いが、#66・#69 で決めたとおり残した。キャンバスの「利用規約とプライバシーポリシーに同意」の文は、規約がまだ無いので置かない(P4-3 で確かめる)。「Googleで続ける」は P1-1b で足す
  - E3〜E5(招待・メンバー・お店の編集): サイドバーの右に帯と1列の中身を置く組み方は、P1-3〜P1-5 で作ってあった。キャンバスと違っていたのは3つ。招待とメンバーの中身の余白が `lg:px-12`・`lg:pt-12`(48px)で、トークンに無い値だった。中身の幅が、招待とメンバーは 576px、お店の編集は 704px で、画面ごとに違っていた(キャンバスは3画面とも 720px)。お店の編集の「保存する」が、キャンバスと違って画面の下に貼り付かなかった
  - 決めたこと: 3画面とも、中身を `lg:max-w-3xl`・`lg:px-8` にそろえた。幅は 704px で、D1〜D3 と同じくサイドバーから 32px の所から始まる。お店の編集の「保存する」は、PC だけ画面の下に貼り付ける(`lg:sticky`、地は `cream`、上 16px・下 24px)。P1-5 で貼り付けなかった理由はスマホで下のタブと重なることで、タブの無い PC には当たらない。Tab で移った欄やボタンが貼り付けた帯の後ろに隠れないよう、中身の要素に帯の高さ(`size-button` と 40px で 100px)の `scroll-margin-bottom` を付けた
  - 確かめたこと(`pnpm dev` と Playwright の Chromium、2026-12-03): 1280px と 1920px で、3画面とも中身が同じ位置から 704px の幅で並ぶ。お店を8つにしたお店の編集では、1280×800 で「保存する」が画面の下に出て、いちばん下までスクロールすると追加の欄の下に戻る。上から Tab で61か所を移り、帯の後ろに隠れたものは無かった(`scroll-margin-bottom` を付ける前は、1280px で5か所が帯の後ろに全部隠れた)。390px は、3画面とも前と同じ画素(お店が3つのときと8つのとき)。1024・1280・1920px で横にはみ出さない
  - キャンバスと違えたところ: 中身の幅は、キャンバスの 720px ではなく 704px(`max-w-3xl` から左右の 32px を引いた幅)。余白はキャンバスの 48px・64px ではなく 32px(`px-8`・`py-8`)。帯の中の文字は `AppHeader` のとおり左から 16px で、下の中身の 32px とはそろっていない(D1〜D3 と同じ。キャンバスはどちらも 48px)。戻るボタンは E1・E2 と同じく丸い戻るのまま。E3 の「7 DAYS」と「招待を待っています」の行、E4 のアバター・ログアウトの置き場所・「YOUR NAME」の欄、E5 のつまみと削除は、P1-1a・P1-3〜P1-5 で決めたとおり
- [x] [screen-rules](../guidelines/screen-rules.md) を全画面でチェックリストとして見直す
  - 見直し方(2026-12-03〜04): コードを読む担当3つ(リスト / 料理・履歴・枠 / ログイン・グループ・設定)と、Playwright の Chromium で全画面を 390px・1280px で測る担当1つに分けた。測ったのは押せる大きさ、axe、横のはみ出し(360〜1920px)、reduced motion、レイアウトシフト、シートのフォーカス
  - 直したもの: #91(入力欄の例文の対比 3.6:1 → 5.33:1、オーナーの引き継ぎを `error` のボタンに、料理の材料の行の読み上げ、PC の候補の欄の枠 2.77:1 → `ink`、シートを開いたときの横ずれを `scrollbar-gutter: stable` で止めた)、#92(PC の料理で主ボタンを1つに)、#99(シート・メニュー・トーストのあとのフォーカス、トーストの「取り消す」、確認のシートは「キャンセル」から)、#110(PC のリストの読み込み中の跳ね。1280px の CLS 0.128 → 0.002)
  - 測って問題が無かったもの: 押せる場所はすべて 44px 以上(リストの行は 64px 以上)、横のはみ出しなし、axe の対比の違反なし、reduced motion で 1ms を超える動きなし、操作の間のレイアウトシフトなし
  - 残したもの(次に回す): 画面の切り替えの View Transitions(§7。`voidVue()` に `viewTransitions` が付いていない)、料理の画面の読み上げ(件数を材料が届くたびに読む、「FOUND!」を英字のまま読む)、トークンに無い余白(`gap-1.5`・`px-5`・`py-0.5`)とだんごの緑の hex(`#8fbe5c` と `#8fbf5a` の2つ)、購入済みにした直後にフォーカスが body に落ちる件、PC の帯の中の文字(16px)と中身(32px)の左端のずれ

**確かめること:** 1280px と 1920px で、デザインキャンバスの D・E の画面と並べて見比べる。組み方はキャンバス、値はデザインシステムに合っているか。

### P4-3 PWA・掃除・リリース

**Files:** `public/manifest.webmanifest`、`public/sw.js`、`public/icons/`、`crons/purge.ts`

- [x] manifest とアイコン(`public/manifest.webmanifest`・`public/icons/`)。head に manifest・favicon・apple-touch-icon を足した
- [x] Service Worker は置かないことにした(下の「決めたこと」)
- [x] `crons/purge.ts`: 30日を過ぎた削除済みの品目(先にその品目を指す `item_add` の行)・30日を過ぎた `item_add`・使わなくなった `dish_cache`、1日を過ぎた `join_attempt`・`login_code_send`、前日以前の `email_quota` を消す。毎日 JST 4:00(UTC 19:00)。中身は `src/server/purge.ts`
- [ ] 本番の環境変数とシークレットを入れる(ユーザーと一緒に)
- [ ] iOS Safari・Android Chrome でホーム画面に追加して、ログイン → グループ → 追加 → 購入済み → 料理から → 履歴、を通す
- [ ] 要件の未決事項のうち、商標・ロゴ・規約が決まっているかをユーザーに確かめる

**確かめること:** 本番で、家族2人が1つのグループを使えること。

決めたこと(2026-12-03):

- **Service Worker を置かない:** 設計 §10 の Service Worker は、ハッシュ付きの JS・CSS だけをキャッシュする予定だった。ところが Void は、ビルドした `dist/client/_headers` で、それらのファイルに `Cache-Control: public, max-age=31536000, immutable` をもう付けている。ブラウザのキャッシュで同じことができるので、Service Worker を足しても速くならない。古い Service Worker が残って新しい版を読まない、という障害の種も増える。ホーム画面への追加にも、いまの Chrome と iOS は Service Worker を求めない。オフラインでリストを見る機能(次に回すもの)を作るときに置く。
- **アイコン:** だんごのマークを、地の色(cream)の上の中央 6 割に置いた。Android が丸や角丸に切っても欠けないよう、同じ 512px の画像を `maskable` にも使う。iOS 用は 180px の `apple-touch-icon`。画像は `BrandLogo.vue` と同じ SVG を、ブラウザで描いて PNG にした。
- **theme_color:** manifest と `theme-color` の meta は、下のタブと同じ黒(#101010)。ホーム画面から開いた iOS は開いたときの HTML の theme-color しか読まず、画面を移っても色が変わらないため、帯の色には合わせない(2026-12-03 に変更)。iOS 26 は theme-color も読まず、画面の上の端の fixed の要素の色を読み込んだときだけ拾うので、AppHeader の上の端に黒い帯(12px)を置いて黒に決める(2026-12-04)。
