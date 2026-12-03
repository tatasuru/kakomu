# KAKOMU MVP 実装計画

作成日: 2026-12-03 / 更新日: 2026-12-03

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
6. **秘密値の漏れ**: `dist/client` に API キーの名前とサーバー専用のコードが無い(P0-1 で CI に入れる)。
7. **ログイン後の戻り先**: `/login?redirect=//evil.example`・`/\evil.example`・`/\t/evil.example` で外に飛ばない(P1-1)。
8. **Better Auth のエンドポイントの直叩き**: 許可リストにないパス(`/api/auth/organization/create`・`get-full-organization`・`/api/auth/forget-password/email-otp` など)をブラウザから呼ぶと 404 になる(P0-2・P1-2)。
9. **外したメンバーの再参加**: 外された人が、手元に残った招待リンクで戻れない(P1-4)。
10. **メールの送りすぎ**: 同じアドレスへの60秒以内の再送と、1日81通目が送られない。パスワード再設定の経路からも送れない(P0-2・P1-1)。
11. **AI の枠の使い切り**: 振り分けの日次の上限で止まる。「料理から」の途中で接続を切っても回数が戻らない(P3-1・P3-2)。
12. **画面から渡す id**: ほかのグループの品目と同じ id での追加、ほかのグループの `storeId` での移動が断られる(P2-2)。

## 全体の順序

```mermaid
flowchart TB
  P01[P0-1 道具とテスト] --> P02[P0-2 認証の検証]
  P01 --> P03[P0-3 画面の枠とテーマ]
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

### P0-1 道具とテスト

**Goal:** テスト・CI・環境変数の型・Tailwind を入れ、Void のスターターの中身を消す。

**Files:** `package.json`、`vite.config.ts`、`env.ts`、`pages/index.vue`・`pages/index.server.ts`・`pages/style.css`・`routes/api/hello.ts`(消す)、`db/schema.ts`・`db/seed.ts`(`messages` を消す)、`.github/workflows/ci.yml`、`src/shared/`

- [ ] `package.json` に `"test": "vp test"` を足す。`src/shared/example.test.ts` で1本動くことを確かめてから消す
- [ ] Tailwind CSS v4 を入れる(`@tailwindcss/vite`。公式の Vite の手順)。`src/client/styles/app.css` に `@import "tailwindcss"` と `@theme` を置く
- [ ] `env.ts` に [environments](../guidelines/environments.md#環境変数) の変数を書く
- [ ] スターターのページ・API・`messages` の表を消し、`pnpm void db generate` で消す migration を作る(`20261203022742_fluffy_mole_man.sql` は本番に流れている前提で、書き換えずに足す)
- [ ] `.github/workflows/ci.yml` を足す。PR で `pnpm check`・`pnpm typecheck`・`pnpm test`・`pnpm build`・`dist/client` の grep([testing-strategy](../guidelines/testing-strategy.md#バンドルの確認))
- [ ] `vue-tsc` を入れて `typecheck` を `vue-tsc --noEmit` にする(`.vue` のテンプレートを型検査するため。CLAUDE.md に未導入とある)

**確かめること:** `pnpm dev` が空のページで起動する。CI が PR で緑になる。

### P0-2 認証の検証

**Goal:** [ADR 0001](../adr/0001-use-void-auth.md) の「確かめていないこと」を全部確かめ、ADR を Accepted にするか、自前に切り替える。

**Files:** `auth.ts`、`void.config.ts`、`src/client/auth.ts`、`src/server/email.ts`、`db/migrations/`

- [ ] `auth.ts` に `defineAuth` で `emailOTP`(設計 §4.1 の設定)と `organization`(`creatorRole: "owner"`、`member.displayName`、`organization.liveEpoch`)を足す。`void.config.ts` の `auth.providers` を `["google"]` にして、メールとパスワードのログインを入れない
- [ ] `better-auth` を直接の依存に足す必要があるかを確かめる。足すなら `1.7.29` に固定する
- [ ] `/api/auth/*` を許可リストで開ける(設計 §4.2)。画面の `authClient` が呼ぶパスを見てリストを決め、ほかは 404 にする。organization の書き込み系・`get-full-organization`・`list-members`、パスワード再設定の3つ(`/email-otp/request-password-reset`・`/forget-password/email-otp`・`/email-otp/reset-password`)がブラウザから 404 になり、サーバーの `getAuth(c).api` からは呼べることを確かめる。開けたパスの一覧を ADR 0001 に書く
- [ ] `additionalFields`(`liveEpoch`・`displayName`)に `input: false` を付け、サーバーから値を入れられることを確かめる
- [ ] `sendVerificationOTP` の中で、同じアドレスへの60秒以内の再送と、1日80通を超える送信を断る(設計 §4.1。`email_quota` の表と migration)
- [ ] `rateLimit.storage` を `"database"` にし、`customRules` で `/email-otp/send-verification-otp` を IP ごとに60秒1回にする。migration を作り、D1 の書き込みの増え方を見る
- [ ] `env.ts` で、本番では `EMAIL_MODE` に `resend` 以外を受け付けないようにする
- [ ] `src/client/auth.ts` で `createAuthClient` に `emailOTPClient()`・`organizationClient()` を渡し、型が付くかを確かめる
- [ ] `src/server/email.ts`: `EMAIL_MODE=log` ならログに出し、`resend` なら Resend の API を呼ぶ
- [ ] `pnpm void db generate` で Better Auth の表の migration を作り、`member` に `display_name` があるかを見る
- [ ] D1 の外部キーが効くか(`organization` を消したとき `store` が消えるか)をローカルで確かめ、[database-rules](../guidelines/database-rules.md#外部キー) に結果を書く
- [ ] 一時的なページで、コードでログイン → グループをつくる → 2人目が `addMember` で入る、まで通す。通ったら一時的なページを消す
- [ ] ADR 0001 のステータスと「確かめていないこと」を書き直す

**確かめること:** ログのコードでログインできる。2人目が同じグループのメンバーになる。動かないものがあれば、ここで止めてユーザーに相談する。

### P0-3 画面の枠とテーマ

**Goal:** デザインシステムのトークンを Tailwind のテーマにし、デザインシステムの部品と画面の枠を作る([screen-rules §0](../guidelines/screen-rules.md#0-見た目の元))。

**Files:** `src/client/styles/app.css`、`src/client/components/`(`AppHeader`・`AppButton`・`AppListRow`・`AppPillTabs`・`AppTextField`・`AppChip`・`AppStarburst`・`AppToast`・`AppBottomSheet`・`AppTabBar`・`AppSidebar`)、`pages/g/[groupId]/_layout.vue`

- [ ] デザインシステムの `project/tokens.json`・`project/README.md`・`project/components/*/README.md` を claude-artifacts の MCP で読む(値はキャンバスから写さない)
- [ ] `tokens.json` の値を、screen-rules §0.2 の表どおりに `@theme` に置く。`--color-*: initial;` と `--radius-*: initial;` で既定を消す。書き方は Tailwind v4 の公式ドキュメント(Theme variables)で確かめる
- [ ] 書体: `@fontsource` で Jost(600・800)と Noto Sans JP(400・500・700・900)を入れる(screen-rules §0.3)
- [ ] 色の組み合わせのコントラストを測って screen-rules §6 に表で残す(文字 4.5:1、大きな文字と部品の形 3:1)
- [ ] ユーザーに確かめる: PC のサイドバーの選択中の地(`#262626`)をデザインシステムに足すか、アイコンを自作するかアイコンセットにするか(screen-rules §0.7)
- [ ] `AppButton`(主・次点・戻る・戻せない操作。処理中は「〜しています…」に替わり、幅が変わらない。`aria-busy`)
- [ ] `AppHeader`(帯の色を props で受け取る。120px のスクロールで縮み、8px 未満で戻る。V 字の切り欠き)
- [ ] `AppToast`(1つだけ・取り消すボタン・4秒/3秒・`role="status"`)
- [ ] `AppBottomSheet`(`<dialog>` の `showModal()`・フォーカスの移動と戻し・Esc・背面のタップ)
- [ ] `AppListRow`・`AppPillTabs`・`AppTextField`・`AppChip`・`AppStarburst` は、使う画面のタスクで作ってよい。作るときは部品の README を読み直す
- [ ] グループの中の枠: スマホは下のタブ、`lg` 以上は左のサイドバー(F-8.1)。中身は仮でよい
- [ ] `prefers-reduced-motion` のときに動きを止める共通の CSS

**確かめること:** 360px と 1280px で枠が崩れない。VoiceOver でボタンとトーストが読まれる。`app.css` とコンポーネントに `[#`・`[` + 数字 + `px]` の任意値のクラスがない(`grep`)。キャンバスの B1・D1 と並べて、帯・タブ・サイドバーの組み方が合っている。

---

## P1 認証とグループ

### P1-1 ログイン(F-1)

**Files:** `pages/login/index.vue`、`pages/login/email.vue`、`middleware/`、`src/shared/redirect.ts`

- [ ] C1/E1: Google のボタンと「メールでログイン」
- [ ] C1-2/E1-2: メールアドレス → コードの入力(`inputmode="numeric"`・`autocomplete="one-time-code"`)。再送は60秒止める(F-1.3)。期限切れ・打ち間違いの上限の文言
- [ ] `void.config.ts` の `auth.providers` に `google`。ローカルのリダイレクト URI で通す
- [ ] 要ログインのページは `requireAuth(c, { throwRedirect })`。戻り先は `safeRedirect(path)` で、`new URL` で解釈してオリジンが同じものだけ([architecture](../guidelines/architecture.md#認証と権限)。単体テストは [testing-strategy](../guidelines/testing-strategy.md#必ず書くテスト) の表)
- [ ] ログアウト(F-1.5)
- [ ] 送信の上限(アドレスごと・1日・IP ごと。P0-2 で入れたもの)に当たったときの文言を画面に出す
- [ ] `middleware/` で全ページの応答に `Content-Security-Policy: frame-ancestors 'none'` を付ける(設計 §10.1)

**確かめること:** 新しいアドレスでログインすると登録される(F-1.4)。10分を過ぎたコードが通らない。Google で入れる。

### P1-2 グループをつくる・権限(F-2.1〜F-2.3、F-2.9)

**Files:** `db/schema.ts`(`store`)、`src/server/access.ts`、`src/server/groups.ts`、`routes/api/groups.ts`、`pages/groups/new.vue`、`pages/index.server.ts`、`pages/g/[groupId]/_layout.server.ts`

- [ ] `store` の表と migration
- [ ] `requireMember` / `requireOwner`(ほかのグループで 404・オーナーでなければ 403。単体テスト)
- [ ] `countMyGroups` と `organizationLimit`(3つまで)
- [ ] `POST /api/groups`: 名前・表示名・使う売り場 → グループ・メンバーの表示名・`store` の行。途中で失敗したらグループを消す
- [ ] C2/E2 の「つくる」: ボタンは一度押したら止め、結果のカードまでスクロールする(F-2.9)
- [ ] `/`: 最後に開いたグループへ。グループが0なら `/groups/new`
- [ ] `/g/:groupId` のレイアウトの loader で `requireMember`

**確かめること:** 4つ目のグループをつくれない。ほかの人のグループの URL を開くと 404。

### P1-3 招待と参加(F-2.4〜F-2.6)

**Files:** `db/schema.ts`(`group_invite`・`join_attempt`)、`src/shared/inviteCode.ts`、`routes/api/join.ts`、`routes/api/g/[groupId]/invite.ts`、`pages/join/[code].vue`、`pages/g/[groupId]/invite.vue`

- [ ] 表と migration
- [ ] コードの生成(32文字から8文字。偏りのない作り方。入力のハイフン・空白・小文字をそろえる。単体テスト)
- [ ] C3/E3: コードとリンクを出す(`ABCD-EFGH` の形)。Web Share API(無ければコピー)。オーナーは再発行できる(F-2.6)
- [ ] `POST /api/join`(コードと表示名): 期限・取り消し・3つの上限・すでにメンバー・試行の上限(人ごと10分に10回、アプリ全体で1時間に300回)、をそれぞれの文言で返す。試行はコードを引く前に `join_attempt` に入れる
- [ ] `/join/:code`: 未ログインならログインしてから戻る。コードを入れた状態で C2 の参加を出す(F-2.5)

**確かめること:** 2つのブラウザで、リンクから参加できる。再発行した後、古いコードで入れない。

### P1-4 メンバー・切り替え(F-2.7、F-2.8)

**Files:** `routes/api/g/[groupId]/members.ts`、`pages/g/[groupId]/members.vue`、サイドバー・ヘッダーのグループの切り替え

- [ ] C4/E4: メンバーの一覧(表示名・役割)。オーナーは外す・引き継ぐ・グループの削除(確認のボトムシート)
- [ ] メンバーは自分で抜けられる。最後のオーナーは抜けられない
- [ ] 引き継ぎは「相手を owner」→「自分を member」の順(設計 §4.2)。2回目を失敗させてもオーナーが0人にならないことを確かめる
- [ ] 外す・抜けるときに `liveEpoch` を上げる。順番は「`liveEpoch` を上げる → `member` を消す」(設計 §4.2。live は P3-3。ここでは値を上げるところまで)
- [ ] 外すときに、そのグループの有効な招待コードを取り消す(設計 §4.2)。外された人が古いリンクで入れないことを確かめる
- [ ] グループの削除で、アプリの表の行も消す(設計 §5.4)
- [ ] グループの切り替え(F-2.7)。`setActiveOrganization` で `/` の行き先を覚える
- [ ] 自分の表示名を変えられる

**確かめること:** 外された人の画面は、次の操作で `/` に戻る。消したグループの品目が D1 に残っていない。

### P1-5 売り場の編集(F-5.1、F-5.2)

**Files:** `routes/api/g/[groupId]/stores.ts`、`pages/g/[groupId]/stores.vue`

- [ ] C5/E5: 名前の変更・並べ替え・表示の切り替え・追加。最大8つ・表示は1つ以上(サーバーでも確かめる)。名前に「その他」は使えない
- [ ] 並べ替えはドラッグと「上へ」「下へ」のボタンの両方(キーボードで操作できるように)

**確かめること:** 非表示にした売り場の品目が「その他」に出る。

---

## P2 買い物リスト

### P2-1 純関数と辞書

**Files:** `src/shared/normalize.ts`、`src/shared/units.ts`、`src/shared/parseItemInput.ts`、`src/shared/time.ts`、`src/shared/schemas.ts`、`src/dictionary/data.ts`

- [ ] `nameKey`(設計 §6.2)。テストは [testing-strategy](../guidelines/testing-strategy.md#必ず書くテスト) の表
- [ ] 単位の一覧と増減量(設計 §6.4)
- [ ] `parseItemInput`(設計 §6.4 の表をそのままテストにする)
- [ ] `jstDayStart` / `jstMonth`
- [ ] 品目・売り場・グループの入力の Zod スキーマ
- [ ] 辞書を150品ほど作る(設計 §6.3)。作ったら一覧をユーザーに見せて直してもらう

**確かめること:** `pnpm test` が通る。

### P2-2 品目の API(F-3、F-4、F-5.3、F-5.5)

**Files:** `db/schema.ts`(`item`・`item_memory`)、`src/server/items.ts`、`src/server/classify.ts`、`routes/api/g/[groupId]/items/`

- [ ] 表・索引と migration
- [ ] 覚えた品目と辞書の判定を `src/shared/placement.ts` に純関数で置く(画面とサーバーで共有。設計 §6.5)
- [ ] `resolvePlacement`(覚えた品目 → 辞書 → 「その他」。AI は P3-1 で足す。差し込む場所だけ作る)
- [ ] `POST items`(画面のつくった id で二重にしない・同じ品目はまとめる F-4.4)。既にあるかは `id` と `group_id` で引き、ほかのグループの id と衝突したら 409。`onConflictDoUpdate` を使わない(設計 §6.6)
- [ ] `PATCH items/:id`(状態・売り場・数量)。売り場・数量を変えたら `item_memory` を `user` で上書き(F-5.5)
- [ ] 入力の Zod は `.strict()`。作った人・買った人・時刻はサーバーが入れる。`storeId` は同じグループの売り場かを確かめる(設計 §6.6)
- [ ] `DELETE items/:id` と `POST items/:id/restore`
- [ ] `GET items`(買うもの全部と、今日の購入済み)と `item_memory`
- [ ] どのクエリにも `group_id` の条件があることを、ほかのグループの id を使ったテストで確かめる

**確かめること:** 単体テストと、`curl` でほかのグループの品目を触れないこと。

### P2-3 リストの画面(F-3.1、F-3.4〜F-3.9、F-4)

**Files:** `pages/g/[groupId]/index.vue`、`index.server.ts`、`src/client/list/`(状態・楽観的更新・取り消し)

- [ ] 入力欄と「×N」(F-4.2)。`parseItemInput` で読み取る(F-4.3)
- [ ] 売り場ごとのまとまり(F-3.4)と「その他」
- [ ] 行全体を押して購入済み。取り消し線とチェック → 畳む(F-3.5)。reduced motion では即時
- [ ] 「買うもの」「購入済み(今日の分)」のタブ。購入済みを押すと戻す(F-3.6)
- [ ] 取り消すトースト(F-3.7)
- [ ] 「…」: スマホはシート、PC はメニューと行の −/＋(F-4.5)。売り場の移動(F-3.8)・削除(F-3.9)
- [ ] 楽観的更新と、失敗したときに戻す処理(設計 §6.6)

**確かめること:** 通信を遅くした状態(DevTools の Slow 4G)でも、押した瞬間に画面が変わる。通信を切ると元に戻ってトーストが出る。

### P2-4 候補(F-3.2、F-3.3、F-8.3)

**Files:** `src/client/list/suggest.ts`、`src/client/components/ItemCombobox.vue`

- [ ] 300ms 待ち・変換中は絞り込まない・前方一致 → 部分一致・最大8件(設計 §6.7)
- [ ] 何も打っていないときは「よく買うもの」
- [ ] 高さを固定した候補の欄(F-3.3)
- [ ] combobox の ARIA と ↑↓・Enter(F-8.3)

**確かめること:** 候補の出し入れで入力欄が動かない(DevTools の Layout Shift を見る)。

---

## P3 AI とリアルタイム

### P3-1 振り分けの AI と上限(F-5.3、F-5.4)

**Files:** `db/schema.ts`(`ai_usage`)、`src/server/ai/client.ts`、`src/server/ai/classify.ts`、`src/server/ai/usage.ts`

- [ ] `ai`・`@ai-sdk/anthropic`・`@ai-sdk/vue` を入れ、版を固定する。`generateText` + `Output.object` の書き方を公式で確かめる
- [ ] 振り分け(設計 §8.1)。売り場はグループの名前の enum。8秒で打ち切る
- [ ] `resolvePlacement` の3番目に差し込み、結果を `item_memory`(`ai`)に保存
- [ ] 回数の数え方(設計 §8.4)。1つの `update ... where count < limit returning` で増やす。振り分けはグループの日次(50回)とアプリ全体の2行。どちらかで止まったら先に増やした行を戻す。戻すのは Anthropic の API のエラーのときだけ
- [ ] 追加した本人にだけ「AIが判定」のトースト(F-5.4)
- [ ] Anthropic の料金表で1回の料金を見積もり、`AI_APP_MONTHLY_LIMIT_DISH`・`AI_APP_MONTHLY_LIMIT_CLASSIFY` の値と式を [environments](../guidelines/environments.md) に書く

**確かめること:** 辞書に入れていない品目で AI が呼ばれ、2回目は呼ばれない。キーを外すと「その他」に入り、追加は止まらない。

### P3-2 料理から(F-6.1〜F-6.8)

**Files:** `db/schema.ts`(`dish_log`・`dish_cache`・`ai_user_usage`)、`src/server/ai/dish.ts`、`routes/api/g/[groupId]/dish.ts`、`routes/api/g/[groupId]/items/bulk.ts`、`pages/g/[groupId]/dish/`

- [ ] B2: 料理名・人数(1〜8)・最近つくった料理(F-6.7)・今月の残り回数(F-6.8)
- [ ] `POST dish`: キャッシュ → 上限(グループ・1人・アプリ全体の3つ) → `streamText` + `Output.object`(設計 §8.2・§8.4)。キャッシュに当たれば一度に返す。キャッシュのキーは `JSON.stringify` した配列の sha256(設計 §5.1)
- [ ] 回数を戻すのは Anthropic の API のエラーのときだけ。返事の途中で接続を切っても戻らないことを確かめる
- [ ] B3: `useObject` で届いた順に出す。材料と調味料に分ける(F-6.2)。調味料ははじめ外す。最近買ったものは外して日付を添える(F-6.3)。「なくても作れます」(F-6.4)。買う数・単位を出す(F-6.5)
- [ ] `POST items/bulk`: `dish_name` 付きで追加(F-6.6)・`dish_log` に1行。件数・各行・売り場・料理名をサーバーで確かめ直す(設計 §8.2)
- [ ] リストの行に「肉じゃが用」を出す(F-6.6)
- [ ] 失敗したときの文言と再試行(設計 §8.5)

**確かめること:** 同じ料理・人数の2回目は AI を呼ばず、回数も減らない。31回目で止まる(上限を一時的に2にして確かめる)。Workers の CPU 時間を `void` のログか Cloudflare のダッシュボードで見て、10ms を超えていないか。

### P3-3 リアルタイム(F-3.10)

**Files:** `src/server/live.ts`、`routes/live.ts`、`src/client/list/live.ts`

- [ ] `defineLiveStream` と `onSubscribe`。トピックは `group:<groupId>:<liveEpoch>` で、メンバーかと `liveEpoch` が今の値かを確かめる(設計 §7.1)
- [ ] メンバーを外したら、`liveEpoch` を上げて `member` を消した後に、古いトピックに最後の通知(新しい `liveEpoch`)を流す(設計 §7.2)。残るメンバーの画面は購読し直す
- [ ] 品目の API が保存の後に publish する。publish は `src/server/items.ts` の書き込み関数の中で呼ぶ(ハンドラから `item` 表を直接書かない)。`mutationId` で自分の操作を無視する
- [ ] 売り場・メンバーの変更の通知
- [ ] 画面が前面にある間だけつなぐ。`hidden` で SSE を閉じ、`visible` で読み直してからつなぎ直す(設計 §7.1)。`updated_at` の新しいほうを残す
- [ ] 本番で、2人が1日使ったときのリクエスト数と Durable Objects の起きている時間(GB 秒)を見て、[environments](../guidelines/environments.md#無料枠) と ADR 0003 に書く

**確かめること:** 2つのブラウザで、片方の追加・購入済みがもう片方に1秒以内に出る。メンバーでない人が `group:<id>` を購読すると 403。別のタブに切り替えると SSE が切れ、戻ると読み直してつながる(DevTools の Network で見る)。ホーム画面から開いた PWA で、ほかのアプリに切り替えたときも同じ。

---

## P4 履歴と仕上げ

### P4-1 履歴(F-7)

**Files:** `routes/api/g/[groupId]/log.ts`、`pages/g/[groupId]/log.vue`

- [ ] 買ったものを JST の日付ごとに、誰が・いつ買ったかと一緒に。14日ずつ「もっと見る」(設計 §5.2)
- [ ] 履歴の＋で、もう一度リストへ。＋がチェックに変わり2秒で戻る(F-7.2)
- [ ] 作った料理の一覧と「また作る」(F-7.3)
- [ ] 抜けたメンバーは「抜けたメンバー」と出す

**確かめること:** 日付の境目(JST 0:00)の前後に買ったものが別の日に出る。

### P4-2 PC の仕上げ(F-8)

- [ ] D1: 売り場のカードを横に並べ、右の列に最近買ったもの(F-8.2)
- [ ] D2: 料理からの入力と材料の選択を左右に並べる(F-8.4)
- [ ] E1〜E5: ログイン・グループ・設定の PC の組み方(F-8.5)
- [ ] [screen-rules](../guidelines/screen-rules.md) を全画面でチェックリストとして見直す

**確かめること:** 1280px と 1920px で、デザインキャンバスの D・E の画面と並べて見比べる。組み方はキャンバス、値はデザインシステムに合っているか。

### P4-3 PWA・掃除・リリース

**Files:** `public/manifest.webmanifest`、`public/sw.js`、`public/icons/`、`crons/purge.ts`

- [ ] manifest と Service Worker(ビルドしたファイルだけをキャッシュ。設計 §10)
- [ ] `crons/purge.ts`: 30日を過ぎた削除済みの品目・`dish_cache`、1日を過ぎた `join_attempt`、前日以前の `email_quota` を消す
- [ ] 本番の環境変数とシークレットを入れる(ユーザーと一緒に)
- [ ] iOS Safari・Android Chrome でホーム画面に追加して、ログイン → グループ → 追加 → 購入済み → 料理から → 履歴、を通す
- [ ] 要件の未決事項のうち、商標・ロゴ・規約が決まっているかをユーザーに確かめる

**確かめること:** 本番で、家族2人が1つのグループを使えること。
