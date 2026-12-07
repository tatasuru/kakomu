# KAKOMU MVP 設計

作成日: 2026-12-03 / 更新日: 2026-12-04 / 状態: レビュー待ち

[KAKOMU 要件定義書](https://claude.ai/artifact/1xzqDdackmMo8YRcQxGi7a)(以下「要件」)の MVP を、実装できる粒度まで決める。機能 ID(F-3.5 など)は要件のものを使う。要件と違う決め方をした所は「要件との差」に理由を書く。

## 1. 決めたこと

### 1.1 要件の未決事項

| 未決事項 | 決めたこと | 状態 |
|---|---|---|
| ほかのメンバーの変更を反映する速さ(F-3.10) | すぐ反映する。`void/live` でグループごとのトピックに変更を流す(§7) | 確定(2026-12-03 ユーザー) |
| AI の利用上限の数え方と回数 | グループごとに数え、「料理から」を月60回まで。品目の振り分けはグループの上限に数えず、アプリ全体の月の上限だけで止める(§8.4) | 確定(2026-12-03 ユーザー。2026-12-07 に30回から60回へ) |
| 購入済みタブに残す期間 | その日(JST)に買ったものだけ。前日以前は履歴で見る | 確定(2026-12-03 ユーザー) |
| 料理の分量を買う単位に置き換える方法(F-6.5) | AI に「料理の分量」と「買う数・単位」を両方返させる。サーバーで計算はしない(§8.2) | 仮決め |
| 家にありそうな調味料の扱い | 調味料は、はじめからチェックを外して出す。材料は付けたまま出す | 仮決め |
| 料理からの結果を使い回す期間 | 30日。キーは「正規化した料理名・人数・グループの売り場の並び」(§8.3) | 仮決め |
| オフライン対応 | MVP ではしない。PWA のシェル(HTML・JS・CSS)だけをキャッシュする(§10) | 仮決め |
| グループから抜けた人・消したグループのデータ | 抜けた人の追加・購入の記録は残し、表示名を「抜けたメンバー」にする。消したグループのデータはすべて物理削除する(§5.4) | 仮決め |
| 辞書に入れる品目の数 | 150品を目安に、売り場の種類ごとに用意する(§6.3) | 仮決め |
| 濫用を止める回数の上限(ログインのコードの送信、招待コードの試行、AI の振り分け、1人あたりの料理から) | §4.1・§4.4・§8.4 の値。どれも出典のある数値ではない。リリース後に利用状況を見て調整する | 仮決め(2026-12-03 ユーザー) |
| 商標・ロゴ・規約 | 実装には影響しない。リリース前に決める | 対象外 |

「仮決め」は、実装を止めないために置いた値。変えるときはこの表と該当する節を直す。

### 1.2 要件との差

| 要件 | この設計 | 理由 |
|---|---|---|
| 共有の単位を「箱」と呼ぶ | 「グループ」と呼ぶ。コードでは `group`(`groupId`・`group_id`)、URL は `/g/:groupId` | 初めての人に伝わりやすくするため(2026-12-03 ユーザーが決めた)。要件定義書の「箱」は「グループ」と読み替える |
| 技術スタックのドキュメントは「Better Auth を自前で組み込む」 | Void の組み込み認証(`void/auth`)に、`emailOTP` と `organization` のプラグインを足す | `void/auth` は Better Auth そのもので、ルートの `auth.ts` の `defineAuth` でプラグインを足せる(`node_modules/void/docs/reference/config.md` の auth の項)。DB の接続・`/api/auth` のルート・`requireAuth` を書かずに済む。動くかは計画の最初のタスクで確かめる。詳しくは [ADR 0001](../adr/0001-use-void-auth.md) |
| データの表 `invitation` | `group_invite` という名前で自前の表にする | Better Auth の organization プラグインが `invitation` 表(メール宛ての招待)を持っていて、名前がぶつかる |
| データの表 `dictionary` | 表にせず、コードの中の定数(`src/dictionary/`)にする | 全員共通で、書き換えるのはリリースのときだけ。D1 の読み取りを使わずに済み、本番への投入も migration ではなくデプロイで済む |
| データの表 `ai_usage`(user・月・回数) | グループ・月ごとの表にする | 上限をグループごとに数えると決めたため(§1.1) |
| 表にない | `dish_cache` を足す | 料理からの結果を30日使い回すため |
| メール送信は Resend | 同じ(Resend の HTTP API を直接呼ぶ) | Void の `sendEmail` は、Cloudflare に直接デプロイする場合、任意の宛先に送るのに Workers Paid が要る(`node_modules/void/docs/guide/email/sending.md`)。[ADR 0002](../adr/0002-resend-for-email.md) |

## 2. 全体の流れ

```mermaid
flowchart LR
  B[ブラウザ<br/>Vue ページ] -- loader / action --> P[pages/*.server.ts]
  B -- fetch --> R[routes/api/*]
  B -- SSE --> L[routes/live.ts<br/>void/live]
  P & R --> A[void/auth<br/>Better Auth]
  P & R --> D[(D1)]
  R -- 変更を publish --> L
  R -- 料理から・振り分け --> C[Claude API<br/>AI SDK]
  A -- OTP の送信 --> M[Resend]
```

- 画面は `pages/` の Vue。初回の表示は loader が返すデータでサーバー描画する。
- リストの操作(追加・購入済み・移動・削除・数量)は、画面がすぐ反映してから `routes/api/` を `fetch` で呼ぶ(楽観的更新。§6.6)。
- 変更を受けたサーバーは、同じグループのトピックに `void/live` で知らせる(§7)。
- D1・Resend・Claude API にはサーバーからしか届かない。秘密値は Workers のシークレットに置く([environments](../guidelines/environments.md))。

## 3. URL と画面

画面の ID(B1・D1 など)は要件の「画面一覧」と[デザインキャンバス「買い物×献立アプリ」](https://claude.ai/artifact/RmV3NkESey9FE6Qj4FMs9i)のもの。帯は Header の色で、デザインシステムの README の表とキャンバスで確かめた([screen-rules §0.4](../guidelines/screen-rules.md#04-画面ごとの帯の色))。

| URL | 画面(スマホ / PC) | 帯 | 機能 | ログイン |
|---|---|---|---|---|
| `/login` | C1 / E1 | `pink` | F-1.1 | 不要 |
| `/login/email` | C1-2 / E1-2 | `pink` | F-1.2〜F-1.4 | 不要 |
| `/` | — | — | 最後に開いたグループの `/g/:groupId/dish` へ送る。グループが0なら `/groups/new` | 要 |
| `/groups/new` | C2 / E2 | `turquoise` | F-2.1〜F-2.4、F-2.9 | 要 |
| `/join/:code` | C2(参加のタブ) | `turquoise` | F-2.5。`/groups/new?code=` へ送り、コードを入れた状態で参加のタブを開く(§4.4) | 不要(未ログインならログイン後に戻す) |
| `/g/:groupId` | B1 / D1 | `pink` | F-3、F-4、F-5 | 要・メンバー |
| `/g/:groupId/news`・`/g/:groupId/news/:requestId` | —([news](news.md)) | `orange` | 依頼のおしらせと履歴 | 要・メンバー |
| `/g/:groupId/dish` | B2 / D2 | `turquoise` | 今日の夕飯([dinner](dinner.md))、F-6.1、F-6.7、F-6.8 | 要・メンバー |
| `/g/:groupId/dish#pick` | B3 / D2 | `orange` | F-6.2〜F-6.6。`/dish` と同じページで、材料を選ぶ段だけを履歴に積む。PC は D2 の右側に並べる(P3-2) | 要・メンバー |
| `/g/:groupId/dish/:dishId` | —([dish-recipe](dish-recipe.md)) | `orange` | つくった料理のレシピ | 要・メンバー |
| `/g/:groupId/log` | B4 / D3 | `sky` | F-7 | 要・メンバー |
| `/g/:groupId/invite` | C3 / E3 | `orange` | F-2.5、F-2.6 | 要・オーナー |
| `/g/:groupId/members` | C4 / E4 | `navy` | F-2.8 | 要・メンバー(操作はオーナーだけ) |
| `/g/:groupId/me` | — | `navy` | 自分の情報(表示名・アバターの色・この端末の通知)、F-1.5 | 要・メンバー |
| `/g/:groupId/stores` | C5 / E5 | `navy` | F-5.2 | 要・メンバー |

- グループは URL に持つ。セッションの「アクティブなグループ」(`activeOrganizationId`)は `/` の行き先を決めるためだけに使い、権限の判定には使わない。タブごとに別のグループを開けるようにするため。
- `/g/:groupId` 以下は、各ページの loader でメンバーかを確かめる(§4.3)。メンバーでなければ `/` へ送る。外された人や、グループを消された人の画面を、次の操作で `/` に戻すため(P1-4)。グループが無いときも同じく `/` へ送るので、グループがあることはメンバーでない人に知られない。API(`routes/api/g/[groupId]/`)は 404 を返し、画面がそれを受けて `/` へ移る(`src/client/groupErrors.ts`)。
- PC かスマホかは画面の幅で切り替える(CSS)。URL は分けない。境目は Tailwind の `lg`(1024px)。

## 4. 認証とグループ

### 4.1 ログイン(F-1)

`auth.ts`(ルート)で `defineAuth` を使い、Void の既定値に次を足す。

| 項目 | 設定 | 要件 |
|---|---|---|
| メールのパスワード | 使わない。`void.config.ts` の `auth.providers` を `["google"]` にして `email` を入れない(Void は `email` を入れたときだけメールとパスワードのログインを有効にする。`node_modules/void/docs/reference/config.md` の auth) | F-1.2 |
| Google | `auth.providers` の `google`。`AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET` | F-1.1 |
| メールのコード | `emailOTP({ otpLength: 6, expiresIn: 600, allowedAttempts: 5, storeOTP: "hashed" })`。コードは自前の `POST /api/login/code` が `createVerificationOTP` で受け取って送る(下) | F-1.2〜F-1.4 |
| はじめてのメールアドレス | `disableSignUp: false`(既定)。コードでログインすると登録される | F-1.4 |
| 再送の間隔 | 画面でボタンを60秒止める。サーバーでは3つで絞る(下の「メールの送りすぎを防ぐ」) | F-1.3 |
| パスワードの再設定 | 使わない。emailOTP のパスワード再設定の3つのパスを閉じる(§4.2 の許可リストに入れない) | — |
| グループ | `organization({ creatorRole: "owner", organizationLimit, schema })`(§4.2) | F-2 |

- **コードは自前の `POST /api/login/code` で送る。** 下の上限を確かめてから `getAuth(c).api.createVerificationOTP({ body: { email, type: "sign-in" } })` でコードを受け取り、`src/server/email.ts` で Resend に件名「KAKOMU のログインコード」と6桁のコードを送る。送れなければ 502 を返し、画面に「送れませんでした。時間をおいてもう一度」と出す。ログインは Better Auth の `/sign-in/email-otp` を使う。
  - `sendVerificationOTP` の中では確かめない。中で投げた例外は Better Auth がバックグラウンドの処理として握りつぶし、HTTP は `200 {"success":true}` になる。また、呼ばれた時点で新しいコードの行がもう `verification` 表に入っている(2026-12-03 の P0 の試作で確かめた)。
- **メールの送りすぎを防ぐ。** Resend の無料枠は1日100通で、使い切るとメールでのログインが全員止まる。また、知らない人のアドレスにコードを送りつける道具にされないようにする。
  - コードのメールを送る経路は `/api/login/code` 1つにする。emailOTP が持つ送信の経路(`/email-otp/send-verification-otp`、パスワード再設定の `/email-otp/request-password-reset` と `/forget-password/email-otp`)は、どれも許可リストに入れない(§4.2)。
  - アドレスごと: 同じアドレスに60秒以内に送らない。`login_code_send`(§5.1)でそのアドレスの最後の送信時刻を見る。
  - アプリ全体: 1日(JST)に80通まで(仮決め。Resend の100通に余裕を残す)。D1 の `email_quota`(§5.1)で、`insert ... on conflict(day) do update set sent_count = sent_count + 1 where sent_count < 80 returning` の1文で数え、増やせたときだけ送る。超えたら「いまはコードを送れません。時間をおいてもう一度」と出す。
  - IP ごと: 同じ IP(`cf-connecting-ip`)から60秒に1回まで。`login_code_send` で数える。Better Auth の `rateLimit` は自前の API に効かない。`rateLimit.storage: "database"` にもしない。ブラウザから届くすべての `/api/auth/*` に D1 の読み1・書き1が足されるため(P0 の試作で確かめた)。家族が同じ Wi-Fi から続けてログインすると2人目が60秒待つので、P1-1 で文言を見て回数を決め直す。
  - 確かめる順は IP → アドレス → 1日。IP とアドレスは、確かめと `login_code_send` への記録を1つの `insert ... select ... where` にする。読んでから入れると、同時に届いた要求がどちらも通るため。断ったときだけ記録を読んで、理由ごとの文言を選ぶ。通ったら1日の数を増やし、`createVerificationOTP` でコードを作って送る(`src/server/loginCode.ts`)。
  - Resend が失敗したら、1日の数を1つ戻して 502 を返す。`login_code_send` の行は戻さないので、同じアドレスと同じ IP からは、1分たつまで送り直せない。1日の上限で断ったときも、`login_code_send` の行は残る。
  - 送信のボタンの前に Cloudflare Turnstile を置くかは、リリース前に上の上限で足りるかを見て決める。
- `EMAIL_MODE=log` はローカル専用。本番で `log` になっていると、コードが Workers のログに出る。`env.ts` で `import.meta.env?.PROD === true ? oneOf(["resend"]) : oneOf(["log", "resend"])` とし、本番のビルドでは Worker の起動時に `log` を断る(P0 の試作で、`log` なら 500、`resend` なら 200 を確かめた)。`resend` のときは、コードをログに出さない。
- `allowedAttempts` は Better Auth の既定が3。家族が打ち間違えることを考えて5にする(出典のある数値ではない)。
- 表示名: `user.name` は Google の名前、またはメールアドレスの @ より前。グループの中での名前は `member.displayName`(§4.2)を使う。
- ログアウト(F-1.5)は `auth.signOut()` の後に `/login` へ送る。

認証の値の保存のしかたは次のとおり(Better Auth 1.7.29 のコードで確かめた。2026-12-03)。

| 値 | 保存のしかた | 理由 |
|---|---|---|
| セッションのトークン(`session.token`) | 平文のまま受け入れる | Better Auth に平文以外で保存する設定がない(`generateId(32)` をそのまま入れる)。自前でハッシュにするには Better Auth の中身を書き換えることになる。ハッシュにして守れるのは「D1 の中身だけが漏れた」場合に限られ、Cloudflare のアカウントを取られた場合はコードも書き換えられるので守れない |
| メールのコード | ハッシュ(`storeOTP: "hashed"`) | 設定1つでできる |
| 招待コード(`group_invite.code`) | 平文 | オーナーの画面(C3)にコードを出し直すので、元の値が要る。7日で切れ、参加の試行は人ごととアプリ全体で絞る(§4.4) |

暗号化はしない。どれも元に戻して使う場面がなく、鍵も同じ Worker の環境に置くことになるため。D1 から書き出したデータの扱い([database-rules](../guidelines/database-rules.md#書き出したデータ))のほうを守る。

### 4.2 グループ(organization)

Better Auth の organization の表を使う。グループに足す列は `schema.organization.additionalFields`、メンバーに足す列は `schema.member.additionalFields` で定義する。

| 表(Better Auth) | 使い方 | 足す列 |
|---|---|---|
| `organization` | グループ。`name` がグループの名前。`slug` は必須だが使わないので、`crypto.randomUUID()` を入れる(`createOrganization` の時点では id が決まっていないため) | `liveEpoch`(integer、既定0、`input: false`。§7.1) |
| `member` | 誰がどのグループにいるか。`role` は `owner` か `member` だけ。`admin` は使わない | `displayName`(text、1〜12文字、`input: false`) |

`input: false` の列は、`createOrganization`・`addMember` の body に入れても捨てられる。値は作った直後に drizzle で入れる(2段になる)。`liveEpoch` は最初の migration から `required: true`・`defaultValue: 0` にし、あとで変えない。`organization` の列を変えると表を作り直す migration が出て、D1 では外部キーを切れないため、子の `member`・`store` の行が cascade で全部消える(P0 の試作で確かめた)。`defaultValue` は SQL の DEFAULT にならない。

足す列には `input: false` を付け、Better Auth のエンドポイントの入力からは書けないようにする。値は自前の API がサーバーで入れる。万一 Better Auth のエンドポイントが開いていても、`liveEpoch` を書き換えられないようにするため。
| `invitation` | 使わない(メール宛ての招待) | — |

- **グループの操作は、すべて自前の API を通す。** organization プラグインを入れると、`/api/auth/organization/create`・`add-member`・`update-member-role`・`remove-member`・`invite-member`・`accept-invitation`・`leave`・`update`・`delete` などがブラウザから呼べる。直接呼ばれると、売り場も表示名もないグループができたり、招待コードと3つまでの上限を通らずにメンバーが増えたりする。また `get-full-organization`・`list-members` は、メンバー全員のメールアドレスを返す(この設計は、グループの中では表示名だけを見せる)。
- **Better Auth のパスは許可リストで開ける。** 1.7.29 の organization プラグインは HTTP の `/organization/*` を21持つ(全体で65。P0 の試作で数えた。2026-12-03)。`disabledPaths` は完全一致の禁止リストなので(`better-auth/dist/api/index.mjs` の `disabledPaths.includes(normalizedPath)`)、閉じ忘れや、版を上げて増えたパスがそのまま開く。そこで、`/api/auth/` の下は次だけを通し、ほかはすべて 404 にする。
  - `/sign-in/email-otp`・`/get-session`・`/sign-out`・`/organization/set-active`・`/organization/list`。Google を入れたら `/sign-in/social` と `/callback/google`
  - `useActiveOrganization` は `get-full-organization` を呼ぶので使わない
  - 断る場所は `auth.ts` の `hooks.before`。HTTP で届いた呼び出し(`ctx.request` がある)のうち、エンドポイントのパス(`ctx.path`)が許可リスト(`src/server/authAllowlist.ts`)にないものを 404 にする。サーバーの `getAuth(c).api` からの呼び出しは `ctx.request` を持たないので断られない。`middleware/` でも断れて D1 の文の数も同じだが、`middleware/` にファイルを置くと Void が静的ファイルも Worker に通すので使わない(P0-2a で確かめた。[ADR 0001](../adr/0001-use-void-auth.md))。`routes/api/auth/...` にファイルを置いて上書きする方法は効かない(P0 の試作で確かめた)。
- 1人3つまで(F-2.3): つくる・参加するを合わせた `member` の行数で数える。`organizationLimit` に関数を渡して、つくるときに数える。`organizationLimit` は数えてから作るので、同時に送られると4つ目ができる。作った後に、そのグループがその人の何番目か(`member.createdAt`、同じなら `id` の順)を数え、4番目以降なら消す。参加は自前の処理(§4.4)で、数えることと入れることを1つの文にし、入れた後にも同じ順番で数える。関数は `src/server/groups.ts` の `countMyGroups(userId)` と `membershipRank(userId, groupId)` にまとめる。
- グループをつくる(F-2.1・F-2.2): `routes/api/groups.ts` の POST が、名前・自分の表示名・使う売り場(初期の5つから1つ以上)を受け取り、`getAuth(c).api.createOrganization` の後に `member.displayName` と `store` の行を入れる。D1 はトランザクションを使えないので、`db.batch` で表示名と `store` をまとめて入れ、失敗したらグループを消す。売り場の行は選んだものだけを入れる。
- オーナーの操作(F-2.8): 外す・引き継ぐ・グループの削除。最後のオーナーは外せず、抜けられない(引き継いでから抜ける)。どれも Better Auth の `removeMember`・`updateMemberRole`・`leaveOrganization`・`deleteOrganization` を使わず、`src/server/members.ts` と `groups.ts` の `deleteGroup` が drizzle で行う(P1-4)。`liveEpoch` を上げることと `member` を消すことを、1つの `db.batch` にまとめるため。D1 の `batch` は全部が通るか何も残らないかなので、途中で止まった状態が残らない。
- 引き継ぎ(F-2.8): 「相手を `owner` にする」→「自分を `member` にする」の順で、1つの `db.batch` で2回更新する。2回目は、相手が `owner` になっているときだけ行う(相手が先に抜けていたら、自分は `owner` のまま)。2回目が失敗すると1回目も戻り、オーナーは元の1人のまま。batch でなかったとしても、この順ならオーナーが2人になるだけで0人にはならない。
- メンバーを外す・抜けるときは、`liveEpoch` を1つ上げる(§7.1)。順番は「`liveEpoch` を上げる → `member` の行を消す」。逆にすると、その間に流れた通知が外された人に届く。
- メンバーを外すときは、そのグループの有効な招待コードに `revoked_at` を入れる(§4.4)。コードは7日有効で何人でも使えるので、そのままだと外された人が手元のリンクからすぐ戻れる。オーナーは C3 で新しいコードを出して、残るメンバーに送り直す。自分から抜けたときはコードを取り消さない(戻るのを止める理由がないため)。
- メンバーは自分から抜けられる(自前の API。`liveEpoch` を上げる)。要件の F-2.8 にないが、1人3つの上限があるので抜け道として要る。「最後のオーナーでないか」の確かめは、消す文の条件に入れる。オーナー2人が同時に抜けても、1人は残る。
- 切り替え(F-2.7): PC はサイドバーのチップ、スマホはリストの帯のチップから、自分のグループの一覧を開く。選んだら `/organization/set-active` を呼び、`/` の行き先にする。一覧(名前・役割・人数)は、`/g/:groupId` の下のページの loader が Void の shared に入れる(`src/server/page.ts` の `loadGroupPage`)。Void のレイアウトは loader を持てないため。

### 4.3 グループの中の権限の確かめ方

すべての読み書きで、その人がそのグループのメンバーかを確かめる(要件の非機能要件「セキュリティ」)。

- 判定は `src/server/access.ts` の `requireMember(c, groupId)` 1つにまとめる。`requireAuth(c)` で人を取り、`member` 表を `groupId` と `userId` で引く。無ければ 404。戻り値は `{ user, member }`。
- オーナーだけの操作は `requireOwner(c, groupId)`。`member.role !== "owner"` なら 403。
- グループにぶら下がる表を読み書きするクエリには、必ず `where group_id = ?` を付ける。品目の id だけで引かない(ほかのグループの id を渡されても触れないように)。
- `/g/:groupId` の下の各ページの loader と、`routes/api/g/[groupId]/` 以下の各ハンドラの最初で `requireMember` を呼ぶ。Void のレイアウトは loader を持てないので、ページの loader は `src/server/page.ts` の `loadGroupPage` を通す(P1-1a で確かめた)。ページは 404 にせず `/` へ送るので(§3)、`requireMember` ではなく同じ引き方の `findMember` を使う。Void にディレクトリ単位でミドルウェアを掛ける仕組みは無い(`node_modules/void/docs/guide/server-routing.md` の Middleware は、全体とハンドラごとの2つだけ。P1-2 で読んだ)。置き忘れは `src/server/page.test.ts` で捕まえる。どちらの場合も、クエリには `group_id` の条件を付ける(二重にする)。

### 4.4 招待コード(F-2.4〜F-2.6)

| 項目 | 決めたこと |
|---|---|
| 形 | 8文字。使う文字は `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`(0/O・1/I を除いた32文字)。`crypto.getRandomValues` で作り、32で割り切れる範囲の値だけを使う(偏らせないため)。画面では `ABCD-EFGH` と4文字ずつに分けて出し、入力ではハイフン・空白・小文字を許す |
| 数 | グループごとに有効なコードは1つ。再発行(F-2.6)とメンバーを外したとき(§4.2)に、古い行に `revoked_at` を入れて新しい行をつくる |
| 有効期限 | 7日。期限切れ・取り消し済み・グループが3つの人・すでにメンバーの人には、それぞれ別の文言を返す |
| 使い回し | 1つのコードを何人でも使える(家族全員に同じリンクを送るため)。`used_count` を数える |
| 総当たり対策 | 参加の API はログイン済みの人だけ。同じ人から10分に10回まで、アプリ全体で1時間に300回まで(仮決め)。参加の API は Better Auth の外にあり `rateLimit` が効かないので、D1 の `join_attempt` で数える。試行は、成功・失敗を問わずコードを引く前に1行入れる。人ごとの上限だけだと、アカウントを増やせば試せる回数も増えるため、アプリ全体でも数える。32^8 は約1.1兆通りで、有効なコードが1万個あっても1回で当たる確率は約1億分の1 |
| リンク | `https://<ドメイン>/join/<コード>`。共有は Web Share API(使えないときはコピー) |

参加は `routes/api/join.ts` の POST。コードと自分の表示名(1〜12文字)を受け取る(`src/server/invites.ts` の `joinGroup`)。

1. 試行の上限を確かめ、通れば `join_attempt` に1行入れる(1つの `insert ... select ... where`)。断った試行は入れない。
2. `member` の行を、自前の1つの `insert ... select` で入れる。条件は「コードが取り消されておらず期限内」「まだそのグループのメンバーでない」「入っているグループが3つ未満」。表示名も同じ文で入れる。Better Auth の `addMember` は使わない。表示名(`input: false`)を入れられず、同じ人が同時に送ると2行入りうるため(P1-3)。
3. 入れたら、つくる側と同じく、そのグループがその人の何番目かを数え、4番目以降なら自分の行を消す(§4.2。つくる側と同時に送られたとき)。
4. `used_count` を1つ増やし、アクティブなグループをそのグループにする。
5. 入れなかったときは、コードが無い → すでにメンバー → 期限切れ → 取り消し済み → 3つの上限、の順に理由を選ぶ。すでにメンバーなら、そのグループの id も返す。

招待のコードは、オーナーが C3 を開いたときに出す(取り消していないコードが無いか、期限が切れていれば新しく出す)。取り消していないコードがグループごとに1つであることは、`group_invite` の部分一意索引(`group_id`、`revoked_at is null`)で守る。

`/join/<コード>` は `routes/join/[code].ts` が受け、未ログインならログインしてから戻し、`/groups/new?code=<コード>` へ送る。C2 の参加のタブには、コードと表示名の2つの入力欄を置く。表示名の初期値は `user.name`。

## 5. データ

D1(SQLite)と Drizzle。表の定義は `db/schema.ts`、Better Auth の表は Void が `@auth-schema` に生成する([database-rules](../guidelines/database-rules.md))。

### 5.1 表

ID はすべて `text`(`crypto.randomUUID()`)。時刻は UTC の Unix ミリ秒(`integer`)。

**store**(グループごとの売り場。F-5.1・F-5.2)

| 列 | 型 | 内容 |
|---|---|---|
| id | text PK | |
| group_id | text FK → organization.id(cascade) | |
| name | text | 1〜12文字。グループの中で重複不可。「その他」は使えない(§8.1) |
| kind | text null | 売り場の種類(`supermarket` / `drugstore` / `hundred_yen` / `home_center` / `online`)。null は種類なし。初期の売り場は作るときに入り、売り場の編集(C5)でどの売り場にも選べる。同じ種類の売り場がいくつあってもよい。名前を変えても kind は残る |
| position | integer | 並び順。0 から |
| visible | integer(bool) | 表示するか。グループの中で1つ以上は true |
| created_at | integer | |

- 1つのグループに8つまで(F-5.2)。上限と「表示は1つ以上」はサーバーで確かめる。
- 売り場は消せる(2026-12-03 に足した。初期の5つを使うと、自分で足せる売り場が3つまでになるため)。消すのは保存の body の `deletedIds` に書かれた行だけで、消した売り場の品目は `item.store_id`・`item_memory.store_id` を null にして「その他」に移す(cascade に頼らず、同じ `db.batch` の中で行う)。
- 保存の body の行に kind があれば、その種類にする(2026-12-04 に足した。自分で足したコストコに SUPERMARKET の見出しを出すため)。kind を送らない古い画面の保存では、保存済みの行の kind を変えず、消した初期の売り場を同じ名前で足し直したときだけ、同じ kind の売り場がほかに無ければ kind を戻す。

**item**(リストの品目。F-3・F-4)

| 列 | 型 | 内容 |
|---|---|---|
| id | text PK | 画面が楽観的更新のために作って送る(§6.6) |
| group_id | text FK(cascade) | |
| name | text | 入力どおりの表示名。1〜40文字 |
| name_key | text | 正規化した名前(§6.2)。同じ品目の判定に使う |
| quantity | real | 0 より大きい。小数は0.5刻みまで(kg・L のため) |
| unit | text | 単位(§6.4)。空文字は「なし」 |
| store_id | text null FK → store.id(set null) | null は「その他」 |
| status | text | `to_buy` / `purchased` |
| dish_name | text null | 「肉じゃが用」の料理名(F-6.6) |
| assigned_by | text | 売り場を決めたもの。`memory` / `dictionary` / `ai` / `user` / `fallback` |
| added_by | text FK → user.id(set null) | |
| added_at | integer | |
| purchased_by | text null FK → user.id(set null) | |
| purchased_at | integer null | |
| deleted_at | integer null | 削除(F-3.9)。取り消し(F-3.7)で戻すため、すぐには消さない |
| updated_at | integer | 同時に変えたときの順番に使う(§7.3) |

索引: `(group_id, status, deleted_at)`、`(group_id, purchased_at)`、`(group_id, name_key, unit, status)`。

- 削除した行は、30日後に定期処理(`crons/purge.ts`、1日1回)で物理削除する。
- 購入済みの行は消さない。履歴(F-7.1)はこの行から出す。
- 売り場を消すときは、その売り場の品目の `store_id` を、売り場を消すのと同じ `db.batch` で null(「その他」)にする。文は `src/server/items.ts` の `detachStores` が返す。外部キーの set null には頼らない。

**item_add**(追加の要求。§6.6)

| 列 | 型 | 内容 |
|---|---|---|
| id | text PK | 画面がつくった追加の id |
| group_id | text FK(cascade) | |
| item_id | text FK → item.id(cascade) | その追加が入った品目。新しい行をつくった追加は `id` と同じ、まとめた追加(F-4.4)はまとめた先の行 |
| created_at | integer | |
| dish_log_id | text null | 料理からの追加なら、その `dish_log` の id([dinner](dinner.md)) |

- 送り直された追加を見分けるために持つ。まとめた追加は品目の行に id が残らないため、この表が無いと、送り直しで数を二重に足してしまう。

**item_memory**(覚えた品目。F-5.3・F-5.5)

| 列 | 型 | 内容 |
|---|---|---|
| group_id | text FK(cascade) | 主キーの1つ目 |
| name_key | text | 主キーの2つ目 |
| display_name | text | 候補に出す名前(最後に使った入力どおりの名前) |
| store_id | text null FK(set null) | 売り場を消すと、品目と同じ batch で null(「その他」)にする(`detachStores`)。行は消さず、数・単位・回数を残す |
| quantity | real | 既定の数 |
| unit | text | 既定の単位 |
| source | text | `ai` / `user`。`user` の行は AI の結果で上書きしない(F-5.5) |
| use_count | integer | 追加した回数。「よく買うもの」の並びに使う。行があるときだけ、追加のたびに足す |
| last_used_at | integer | |

**dish_log**(つくった料理。F-6.7・F-7.3)

| 列 | 型 | 内容 |
|---|---|---|
| id | text PK | |
| group_id | text FK(cascade) | |
| dish_name | text | 入力どおり |
| dish_key | text | 正規化した料理名 |
| servings | integer | 1〜8 |
| item_count | integer | リストに入れた品目の数 |
| created_by | text FK → user.id(set null) | |
| created_at | integer | |
| canceled_at | integer null | 夕飯をやめた時刻([dinner](dinner.md)) |

**dinner**(今日の夕飯): [dinner](dinner.md) を見る。

**dish_recipe**(つくった料理のレシピ): [dish-recipe](dish-recipe.md) を見る。

**dish_cache**(料理からの結果。§8.3)

| 列 | 型 | 内容 |
|---|---|---|
| cache_key | text PK | `sha256(JSON.stringify([dish_key, servings, 売り場の名前の配列]))`。文字列をそのまま連結すると、料理名の末尾の数字と人数、売り場の名前の先頭の数字などで別の組み合わせが同じキーになるため、区切りの入る形にする |
| result | text | AI の返事(JSON、検証済み) |
| created_at | integer | 30日を過ぎた行は使わず、定期処理で消す |

グループをまたいで使い回す。売り場の並びがキーに入っているので、売り場が同じグループどうしでだけ当たる。結果に個人の情報は入らない。

**ai_usage**(AI の利用回数。§8.4)

| 列 | 型 | 内容 |
|---|---|---|
| group_id | text | 主キーの1つ目。アプリ全体の行は `__app__` |
| month | text | 主キーの2つ目。JST の `YYYY-MM` |
| dish_count | integer | 料理からの回数(キャッシュに当たった分は数えない) |
| classify_count | integer | 振り分けの回数 |
| classify_day | text null | 振り分けの日次の上限(§8.4)を数えている日。JST の `YYYY-MM-DD`。料理からで先に行ができたときは null |
| classify_day_count | integer | `classify_day` の日の振り分けの回数 |

外部キーを付けない(`__app__` の行があるため)。グループを消すときに、そのグループの行もアプリが消す。

**ai_user_usage**(1人あたりの料理からの回数。§8.4)

| 列 | 型 | 内容 |
|---|---|---|
| user_id | text FK → user.id(cascade) | 主キーの1つ目 |
| month | text | 主キーの2つ目。JST の `YYYY-MM` |
| dish_count | integer | その人が、どのグループかを問わず料理からを使った回数 |

**email_quota**(ログインのコードの送信数。§4.1)

| 列 | 型 | 内容 |
|---|---|---|
| day | text PK | JST の `YYYY-MM-DD` |
| sent_count | integer | その日に送った数 |

**login_code_send**(ログインのコードを送った記録。§4.1。1日で消す)

| 列 | 型 | 内容 |
|---|---|---|
| id | text PK | |
| email_hash | text | 正規化したメールアドレスの sha256。アドレスそのものは持たない |
| ip | text | `cf-connecting-ip` |
| created_at | integer | 索引(`email_hash, created_at`)・(`ip, created_at`) |

**group_invite**(招待コード。§4.4)

| 列 | 型 | 内容 |
|---|---|---|
| code | text PK | |
| group_id | text FK(cascade) | |
| created_by | text FK → user.id | |
| expires_at | integer | |
| revoked_at | integer null | |
| used_count | integer | |

**join_attempt**(参加の試行。§4.4)

| 列 | 型 | 内容 |
|---|---|---|
| user_id | text | |
| at | integer | 1日より古い行は定期処理で消す |

索引: `(user_id, at)`(人ごとの上限)、`(at)`(アプリ全体の上限)。

### 5.2 履歴

専用の表は作らない(要件どおり)。

- 買ったもの(F-7.1): `item` の `status = 'purchased'` を `purchased_at` の新しい順に、JST の日付でまとめる。1回に14日分を読み、それより前は「もっと見る」で14日ずつ足す。14日は、買ったものがある日で数える(暦の14日にすると、買い物をしない日が続いたときに1回分が空になるため)。
- 作った料理(F-7.3): `dish_log` を新しい順に20件。それより前は「もっと見る」で20件ずつ足す。

### 5.3 購入済みタブ

`status = 'purchased'` かつ `purchased_at` が今日(JST の 0:00 以降)の行。日付の境目は `src/shared/time.ts` の `jstDayStart(now)` で求める。

### 5.4 抜けた人・消したグループ

- メンバーを外す・抜けるとき: `member` の行だけを消す。`item.added_by` などの記録は残す。画面は、`added_by` の人がもう `member` にいなければ「抜けたメンバー」と出す。
- グループを消すとき: `src/server/groups.ts` の `deleteGroup` が、アプリの表(`dinner_vote`・`dinner_notice`・`dinner_ask`・`dinner`・`dish_log`・`dish_recipe`・`item_add`・`item_memory`・`item`・`store`・`group_invite`・`ai_usage`)→ `member` → `organization` の順に、1つの `db.batch` で消す。外部キーの cascade だけに頼らない。グループにぶら下がる表を足したら、`deleteGroup` にも足す。`join_attempt` はグループを持たないので残す。
- アカウントの削除は MVP で作らない(要件にない)。

## 6. 買い物リスト

### 6.1 画面の構成(B1 / D1)

- 上に入力欄と「×N」(F-4.2)。下に「買うもの」「購入済み」のタブ(F-3.6)。
- 買うものは売り場ごとにまとめ(F-3.4)、売り場の `position` 順に並べる。「その他」(`store_id` が null、または非表示の売り場)は最後。売り場の中は追加した順。
- PC(D1)は売り場のカードを横に並べる。右の列の「最近買ったもの」(F-8.2)は置かない(2026-12-04 に外した)。もう一度買うものは、入力欄の候補「よく買うもの」と履歴の＋から足せるため。

### 6.2 名前の正規化

`src/shared/normalize.ts` の `nameKey(name)`。単体テストで固める。

1. NFKC で全角・半角をそろえる(「ｷﾞｭｳﾆｭｳ」→「ギュウニュウ」、「２」→「2」)。
2. カタカナをひらがなにする。
3. 空白(全角を含む)を取り除く。英字は小文字にする。
4. 辞書(§6.3)の名前か読みに一致したら、辞書の見出しの `nameKey` に置き換える。「ぎゅうにゅう」→ 辞書の「牛乳」→「牛乳」。

これで「牛乳」と「ぎゅうにゅう」は同じ、「牛乳」と「低脂肪乳」は別になる(要件のデータの節)。漢字の読みは辞書にある品目だけそろう。辞書にない漢字の品目は、ひらがなで打つと別の品目になる。これは MVP では受け入れる。

### 6.3 辞書

`src/dictionary/data.ts` に定数で持つ。1行は `{ name, readings: string[], kind, quantity, unit }`。

- `kind` は売り場の種類(§5.1 の store.kind)。グループの売り場のうち、同じ kind で表示中のものに入れる。無ければ「その他」。
- 品目は150品を目安に、スーパー(野菜・肉・魚・乳製品・調味料など)100品、ドラッグストア25品、100円ショップ・ホームセンター・ネット通販で25品。中身は実装のタスクで作り、ユーザーが見て直す。

### 6.4 数量

- 単位の一覧は `src/shared/units.ts` に置く。数える単位(個・本・袋・パック・枚・束・玉・缶・箱・丁・切れ・尾・株・房・ロール・セット)と、量る単位(g・ml・kg・L)。
- ＋−の増減量(F-4.6): 数える単位と「なし」は1、g・ml は100、kg・L は0.5。数は0にならない(0 にする操作は削除)。
- 入力の読み取り(F-4.3): `parseItemInput(text)` が `{ name, quantity?, unit? }` を返す。読み取る形は次のとおり。

| 入力 | 結果 |
|---|---|
| `卵2パック` | 卵・2・パック |
| `牛乳 2` | 牛乳・2・(単位は覚えた品目か辞書の既定) |
| `豚こま300g` / `豚こま 300ｇ` | 豚こま・300・g |
| `トマト×3` / `トマトx3` | トマト・3・(既定) |
| `7up` | 7up(先頭の数字は名前の一部とみなす) |
| `ティッシュ5箱` | ティッシュ・5・箱 |

末尾の「数字+単位」か「空白/×/x の後の数字」だけを読む。単位が一覧に無い語なら、名前の一部とみなす。

- 「×N」(F-4.2)は、読み取った数(無ければ既定の数)に掛ける。
- まとめ(F-4.4): 同じグループで `name_key` と `unit` が同じ、`status = 'to_buy'` かつ `deleted_at is null` の行があれば、行を増やさずに `quantity` を足す。単位が違えば別の行にする。

### 6.5 売り場の決め方(F-5.3〜F-5.5)

`src/server/classify.ts` の `resolvePlacement(group, nameKey)`。

1. `item_memory`(group_id, name_key)があれば、その売り場・数・単位(`assigned_by = memory`)。
2. 辞書にあれば、kind に合う売り場と辞書の数・単位(`dictionary`)。
3. どちらも無ければ AI(§8.1)。成功したら `ai`、`item_memory` に `source = ai` で保存する。
4. AI が失敗・時間切れ(8秒)・上限超えなら、売り場は「その他」、数1・単位なし(`fallback`)。

```mermaid
flowchart TD
  IN["品目名"] --> K["nameKey でそろえる(§6.2)"]
  K --> M{"item_memory に<br/>このグループの行がある?"}
  M -->|"ある"| RM["覚えた売り場・数・単位<br/>memory"]
  M -->|"無い"| D{"辞書にある?(§6.3)"}
  D -->|"ある"| RD["kind に合う表示中の売り場<br/>と辞書の数・単位<br/>dictionary"]
  D -->|"無い"| Q{"API キーがあり<br/>回数の枠を取れた?(§8.4)"}
  Q -->|"取れない"| RF["その他・数1・単位なし<br/>fallback(覚えない)"]
  Q -->|"取れた"| AI["Claude Haiku 5.5 に<br/>売り場を1つ選ばせる(§8.1)"]
  AI -->|"失敗・8秒で時間切れ・検証で落ちた"| RF
  AI -->|"成功"| RA["AI の売り場・数・単位<br/>ai"]
  RA --> S["item_memory に source = ai で保存<br/>(行が先にあれば上書きしない)"]
  S -.->|"次から"| M
  U["人が売り場・数・単位を直す"] --> SU["item_memory を source = user で上書き"]
  SU -.->|"次から"| M
```

- 1・2 の判定は `src/shared/placement.ts` に純関数で置き、画面とサーバーの両方で使う。画面はリストの loader で受け取った `item_memory` と辞書を持っているので、1・2 に当たれば最初から正しい売り場に行を出す。
- 3 はサーバーの追加の API の中で待つ。1・2 に当たらなかった行だけ、画面は「その他」の下に仮に出しておき、返事が来たら正しい売り場へ動かす。
- 人が売り場を移したとき(F-3.8)、または数・単位を変えたとき(F-4.5)は、`item_memory` を `source = user` で上書きする(F-5.5)。
- AI が決めたとき、追加した本人にだけトースト「AIが判定:〇〇」を出す(F-5.4)。ほかのメンバーには出さない。

### 6.6 操作と楽観的更新

| 操作 | API | 取り消し(F-3.7) |
|---|---|---|
| 追加(F-3.1) | `POST /api/g/:groupId/items` | `DELETE`(まとめた場合は足した分を引く `PATCH`) |
| 購入済み(F-3.5) | `PATCH /api/g/:groupId/items/:id` `{ status: "purchased" }` | `{ status: "to_buy" }` |
| 買うものに戻す(F-3.6) | 同上 `{ status: "to_buy" }`。`purchased_by` と `purchased_at` を null に戻す | `{ status: "purchased" }`(買った人と時刻は、取り消しの時点のものを入れ直す) |
| 売り場の移動(F-3.8) | 同上 `{ storeId }` | 前の `storeId`。`item_memory` は戻さない |
| 数量の変更(F-4.5) | 同上 `{ quantity, unit }` | 前の値 |
| 削除(F-3.9) | `DELETE /api/g/:groupId/items/:id`(`deleted_at` を入れる) | `POST .../items/:id/restore` |

- 追加の id は画面がつくる(`crypto.randomUUID()`)。通信が切れて送り直しても、同じ id なら2つにならず、数も二重に足さない(サーバーは id が既にあれば、その品目を返す)。
  - 追加の id は `item_add` に残す(§5.1)。既にあるかは `item_add` を `id` と `group_id` で引き、見つかればその品目を返す。
  - 見つからなければ、まとめ(F-4.4)・新しい行・`item_add` の行を1つの `db.batch` で書く。まとめる先があるかは SQL の条件で決めるので、同じ品目が同時に追加されても行は1つになる。
  - batch が `item_add` か `item` の主キーで衝突したら、もう一度 `item_add` を引く。同じ要求が同時に入っていればその品目を返し、無ければほかのグループに同じ id がある。行を返さずに 409 にする。
  - `onConflictDoUpdate({ target: item.id })` や `INSERT OR REPLACE` は使わない。ほかのグループの行を上書きしてしまうため。
- **画面から受け取る値を絞る。** 品目の API の入力は Zod の `.strict()` で、上の表の値だけを受け取る。`groupId` は URL の値(`requireMember` を通したもの)、`addedBy`・`purchasedBy`・`purchasedAt`・`updatedAt`・`assignedBy` はサーバーが入れる。買うものに戻した操作の取り消し(上の表)で「買った人と時刻を入れ直す」ときも、サーバーが操作した人と今の時刻を入れる。
- **`storeId` は同じグループの売り場か確かめる。** 外部キーは売り場があるかしか見ないので、ほかのグループの売り場の id でも通ってしまう。更新の SQL に `exists (select 1 from store where id = ? and group_id = ?)` を入れるか、先に引いて無ければ 404 にする。`item_memory.store_id` を書くときも同じ。
- 画面は押した瞬間に状態を変え、API の結果で上書きする。失敗したら元に戻して「保存できませんでした」とトーストを出す。
- 取り消しのトーストは4秒(デザインシステムの Toast)。新しい操作をしたら前のトーストは消え、取り消せるのは最後の1つだけ。
- 購入済みの動き(F-3.5): 押した瞬間にチェックを `turquoise`、品目名を `ink-muted` の取り消し線にし、450ms 後に 250ms で行を畳んで購入済みへ移す(デザインシステムの ListRow)。`prefers-reduced-motion` のときは動かさずに消す。
- 入力値の条件は Zod のスキーマを `src/shared/schemas.ts` に1つ置き、画面とサーバーで同じものを使う。

### 6.7 候補(F-3.2・F-3.3)

- 候補の元は、グループの `item_memory`(全件。家族の規模なら数百件)、直近60日に買った品目(購入済みの `item` を nameKey ごとに数えた上位100件)、辞書。リストの画面の loader で `item_memory` と買った回数を一緒に返し、絞り込みは画面の中で行う。通信しないため。買った回数を足すのは、追加では `item_memory` の行をつくらず(実装計画の P2-2)、覚えた品目だけでは人が直した品目しか並ばないため(P2-4)。
- 入力が止まって300ms後に絞り込む。かな漢字変換の途中(`compositionstart`〜`compositionend`)は絞り込まない。
- 並び: 前方一致 → 部分一致。同じなら、覚えた品目と買った品目を回数(`use_count` と買った回数の多いほう)の多い順、その後に辞書。最大8件。
- 何も打っていないときは「よく買うもの」= 覚えた品目と買った品目を、回数の多い順に8件。いま買うものに入っている品目は除く。
- 打っているときの候補に、いま買うものに入っている品目が出たら、チップに「リストにあり」と出す(デザインシステムの Chip)。押すと、同じ名前を打って送ったときと同じく、その行に数を足す(F-4.4)。
- 候補はチップ(`AppChip`)で、名前(700)と補足(数量・日付、`ink-muted`)を並べる。見出しは英字ラベル(打っていないとき `OFTEN`、打っているとき `SEARCH`)と和文(「よく買うもの」、または「『◯◯』の候補」)。0件なら「候補はありません。送ると売り場をAIが判定します。」と出す。
- スマホ(B1): 入力欄は、タブのすぐ上に固定した入力バーに置く。候補の欄は入力バーの中、入力欄の上に高さを固定して置き、チップは横にスクロールする。0件でも場所を空けておく(F-3.3)。
- PC(D1): 候補は入力欄の下に、内容の上に重ねて出す(`position: absolute`)。重ねるので、下の内容も入力欄も動かない(F-3.3)。
- PC は ↑↓ で選び Enter で追加(F-8.3)。WAI-ARIA の combobox(`aria-activedescendant`)で作る。

## 7. ほかのメンバーへの反映(F-3.10)

### 7.1 つなぎ方

- `src/server/live.ts` に `defineLiveStream({ id: "group", onSubscribe })` を置き、`routes/live.ts` で `GET`(接続)と `POST`(購読の変更)を出す。
- トピックは `group:<groupId>:<liveEpoch>`。`onSubscribe` で、接続した人がそのグループのメンバーかと、`liveEpoch` が今の値かを確かめ、違えば 403(Void の既定では、どのトピックでも購読できてしまう。`node_modules/void/docs/guide/live.md` の Authorization)。
- `onSubscribe` が確かめるのは購読を始めるときだけ。外されたメンバーがつないだままにすると、通知が届き続けてしまう。そこで、メンバーを外す・抜けるときに `liveEpoch` を1つ上げ(§4.2)、以後の通知は新しいトピックにだけ流す。古いトピックには何も届かなくなる。
- 画面は loader で受け取った `liveEpoch` のトピックを購読する。購読するのは、リスト(B1・D1)・おしらせ・料理・食材の画面。ほかの画面は、開いたときの loader で足りる。グループを切り替えると画面ごと替わり、購読も替わる(P3-3 で決めた)。
- **画面が前面にある間だけつなぐ。** `document.visibilityState` が `hidden` になったら(別のタブに切り替えた、最小化した、スマホで別のアプリに切り替えた・画面をロックした)、SSE を閉じる。`visible` に戻ったら、つなぎ直して購読してから、リストを読み直す。読み直す間に届いた通知は、読み直した後に当てる。読み直してから購読すると、その間の変更を取りこぼすため(P3-3 で順番を替えた)。ホーム画面から開いた PWA でも同じイベントが起きる。開きっぱなしのタブが Durable Objects の無料枠を使い続けないようにするため(§7.4)。
- `hidden` が届かずにページが止まった場合(OS がアプリを終わらせたときなど)も、void/live の接続用の DO が15秒ごとに keep-alive を送り、送れなければ接続を閉じて購読の名簿から外す(`node_modules/void/dist/runtime/live/server.mjs` の `keepAlive: { intervalMs: 15e3 }`)。実際に何秒で片付くかは P3-3 で確かめる。

### 7.2 流す内容

品目を変えた API が、保存の後に次を publish する。void/live は D1 を見張っていないので、publish を呼ばない書き換えは、ほかの人の画面に出ない。書き忘れを防ぐため、publish は各ハンドラではなく `src/server/items.ts`・`addItem.ts` の書き込み関数の中で呼び、ハンドラから `item` 表を直接書かない。

```ts
{ type: "items", items: ItemRow[], clientId: string | null }
```

- `items` は変わった行そのもの(削除なら `deleted_at` 入りの行)。画面は id で差し替える。
- `clientId` は画面(タブ)ごとの値。リストの画面が品目の API に `x-live-client` の見出しで付け、自分の画面の通知は無視する(楽観的更新と二重にしないため)。はじめは操作ごとの `mutationId` にしていたが、ある画面の操作の通知は、その画面の操作の通知とちょうど同じなので、画面ごとの値で足り、送った値を覚えておく必要もない。同じ人のほかのタブには届く。誰が操作したか(`actorId`)は、使う画面がまだ無いので流さない(P3-3 で決めた)。
- 流すトピックの `liveEpoch` は、品目を書いた文の `returning`(または書いた後に引く文)で一緒に読む。D1 への往復は増えない。
- 売り場の変更(F-5.2)は `{ type: "stores" }` を流し、受けた画面はリストを読み直す。
- メンバーを外すときは、`liveEpoch` を上げ、`member` の行を消してから(§4.2 の順)、古いトピックに最後の `{ type: "members", liveEpoch }`(新しい値)を流す。この通知は外された人にも届くが、新しいトピックの購読は `onSubscribe` で断られる。残るメンバーの画面は新しい `liveEpoch` で購読し直す。外された人の画面は、購読し直そうとして断られ、読み直すと loader が `/` へ送る。グループの削除・参加・表示名の変更・引き継ぎは流さない(リストの画面に出るものが変わらないため。削除されたグループの画面は、次の通信の 404 で `/` に戻る)。

### 7.3 取りこぼし

`void/live` は「最大1回の配送」で、デプロイや再接続で通知が落ちる(Void のドキュメントの Delivery Semantics)。

- 再接続したとき、タブが前面に戻ったとき(`visibilitychange`)、画面はリストを読み直す。
- 同じ行に通知と API の返事が前後して届いたら、`updated_at` の新しいほうを残す。

### 7.4 費用

`void/live` は Durable Objects(DO)を2種類使う。タブ1つにつき1つの接続用の DO と、トピック1つにつき1つのトピック用の DO。Workers Free でも SQLite の DO は使え、枠を超えても課金されず、その種類の操作がエラーになるだけ(UTC 0時に戻る)。枠の数字は [environments](../guidelines/environments.md#無料枠)。

- DO は「起きている時間 × 128MB」で数える。SSE は応答を流し続けるので、つないでいる間、接続用の DO は起きたまま(Cloudflare の DO limits:「response stream が流れている間は active」)。眠らせる仕組み(Hibernation)は WebSocket にしかない。
- トピック用の DO は publish と購読の変更のときだけ動くので、ほぼ数えない(推測)。
- タブ1つを1秒つなぐと 0.125 GB 秒。Free の1日13,000 GB 秒は、全員のタブを合わせて1日約29時間分になる。2人が1日1時間ずつ開くと900 GB 秒(枠の約7%)。
- 危ないのは PC でタブを開きっぱなしにする使い方(24時間で 10,800 GB 秒、枠の約83%)。前面の間だけつなぐ(§7.1)ことで防ぐ。
- 枠を超えても止まるのは live だけ。D1 と画面は動き続け、リストは前面に戻ったときの読み直しで追いつく。
- 実際の使用量は P3-3 で、2人が1日使ったあとに Cloudflare のダッシュボードで見る。

## 8. AI

### 8.1 品目の振り分け

- 呼ぶ場所: `resolvePlacement`(§6.5)の3番目だけ。
- 入力: 品目名と、グループの表示中の売り場名の一覧。メールアドレスや表示名は送らない。
- モデル: Claude Haiku 5.5(`claude-haiku-5-5`)。短い分類で、安いモデルで足りるため。
- 返事の形(Zod。AI SDK の `generateText` + `Output.object`):

```ts
z.object({
  store: z.enum([...storeNames, "その他"]), // グループの売り場の名前と「その他」からだけ選ばせる
  quantity: z.number().positive(),
  unit: z.enum(UNITS), // 単位の一覧から
});
```

- どの売り場にも合わない品目で、AI が無理にどれかを選ばないように「その他」を選択肢に入れる。
- 返事が検証で落ちたときも「その他」にする。
- グループの売り場に「その他」という名前を付けられないよう、売り場の名前の入力で断る(§5.1)。

### 8.2 料理から(F-6)

- 入力: 料理名(1〜30文字)、人数(1〜8)、グループの表示中の売り場名。
- モデル: Claude Haiku 5.5。結果が物足りなければ Sonnet 5.5 に替える(料金を見て決める)。
- 返事は `streamText` + `Output.object` で流し、画面は `@ai-sdk/vue` の `useObject` で、届いた順に行を出す。途中の形を読むのは画面だけで、サーバーは最後に1回だけ検証する(Workers の CPU 時間のため。P3-2)。

```ts
z.object({
  ingredients: z.array(z.object({
    name: z.string(),           // 「じゃがいも」
    amount: z.string(),         // 料理の分量「中3個」「大さじ2」
    buyQuantity: z.number(),    // 買う数「3」「1」
    buyUnit: z.enum(UNITS),     // 買う単位「個」「本」
    store: z.enum([...storeNames, "その他"]),
    kind: z.enum(["ingredient", "seasoning"]),
    optional: z.boolean(),      // なくても作れる(F-6.4)
  })).max(25),
});
```

- 画面の初期のチェック: 材料は付ける。調味料は外す(§1.1 の仮決め)。最近買った品目(同じ `name_key` を14日以内に購入)は外し、「〇月〇日 購入・残ってるかも」と添える(F-6.3)。14日は仮決め。
- 「リストに追加」で、チェックした行を `POST /api/g/:groupId/items/bulk` でまとめて入れる。中身は画面が送ってくるので、AI の返事と同じとは限らない。サーバーで、件数(25件まで)、各行の名前・数・単位(§6.6 と同じ Zod)、売り場がそのグループのものか(§6.6)、料理名(1〜30文字)を確かめ直す。`dish_name` に料理名を入れ(F-6.6)、`dish_log` に1行足す。まとめ(F-4.4)は1行ずつ同じ規則で行う。
- 料理から追加した品目は `item_memory` にも `source = ai` で入れる(すでに `user` の行があれば上書きしない)。
- 最近つくった料理(F-6.7): `dish_log` の直近10件(同じ料理名は1つにまとめる)を、B2 の入力欄にフォーカスがある間だけ出す。押すと料理名と人数が入る。

### 8.3 使い回し

- 料理から: `dish_cache` に当たれば AI を呼ばず、回数にも数えない。画面には流さず一度に出す。
- 振り分け: `item_memory` に入るので、同じグループで同じ品目を2回は呼ばない(要件どおり)。

### 8.4 上限

| 対象 | 上限 | 超えたら |
|---|---|---|
| 料理から | グループごとに月60回(JST の月) | ボタンを押せなくし、「今月の上限(60回)に達しました。来月1日に戻ります」と出す |
| 料理から(1人あたり) | 1人が月60回まで。どのグループで使ったかを問わず数える(仮決め) | 上と同じ文言 |
| 振り分け | グループごとに1日50回(JST の日。仮決め)。月の上限はなし | 「その他」にして、追加は止めない |
| アプリ全体 | 環境変数 `AI_APP_MONTHLY_LIMIT_DISH`(料理から)と `AI_APP_MONTHLY_LIMIT_CLASSIFY`(振り分け)。別々に数える | 料理からは上と同じ文言。振り分けは「その他」にして、追加は止めない |

- 上限を足した理由: 登録は誰でもできる。グループごとの上限しかないと、1人がグループを3つ作り、アカウントを増やせば、アプリ全体の枠を使い切れる。振り分けは、ランダムな品目名を足すだけで毎回 AI が呼ばれる。料理からと振り分けの枠を分けるのは、片方を使い切られても、もう片方が止まらないようにするため。
- 数えるのは AI を呼ぶ前。D1 で `update ... set dish_count = dish_count + 1 where ... and dish_count < 60 returning` を使い、増やせたときだけ呼ぶ(同時に押しても上限を超えないように)。料理からはグループ・人・アプリ全体の3行を、振り分けはグループの日次とアプリ全体の2行を、それぞれこの形で増やす。途中の行で増やせなかったら、先に増やした行を戻して呼ばない。
- 振り分けの日次は、日が替わったときの数え直しも同じ1文に入れる(`set classify_day_count = case when classify_day = :today then classify_day_count + 1 else 1 end, classify_day = :today where ... and (classify_day != :today or classify_day_count < 50)`)。
- **回数を戻すのは、Anthropic の API がエラーを返したとき(返事の最初の部分が届く前)だけ。** 利用者がページを閉じた・接続が切れたときは戻さない。接続を切るたびに戻すと、回数を使わずに AI を何度でも呼べてしまうため。返事が届いた後に検証で落ちたときも戻さない(AI の料金はもう掛かっているため)。
- 残りの回数は、B2 の入力欄にフォーカスがある間「今月あと12回」と出す(F-6.8)。残り5回以下で色を変える。出すのはグループと本人の残りの少ないほう。アプリ全体の残りは出さない。
- `AI_APP_MONTHLY_LIMIT_DISH` と `AI_APP_MONTHLY_LIMIT_CLASSIFY` の値は、月100クレジットと1回あたりの料金から決める。料金は導入時に Anthropic の料金表で確かめ、[environments](../guidelines/environments.md) に式と値を書く。

### 8.5 失敗したとき

- 料理から: 「材料を出せませんでした。もう一度お試しください」とボタンを出す。回数は §8.4 の条件に当たるときだけ戻す。
- 振り分け: 利用者には知らせず「その他」にする(要件どおり、追加は止めない)。

## 9. 画面の共通の振る舞い

アクセシビリティ・動き・読み込み・トーストは [screen-rules](../guidelines/screen-rules.md) に書く。この文書には、機能ごとの違いだけを書く。

## 10. PWA

- `public/manifest.webmanifest`(名前・アイコン・`display: standalone`・`theme_color`)と、`public/sw.js`(手書きの Service Worker)を置く。
- Service Worker は、ビルドしたファイル(ハッシュ付きの JS・CSS)だけをキャッシュする。HTML と API はキャッシュしない(ログイン中の人のデータを残さないため。Void はログイン中の応答に `no-store` を付ける)。
- オフラインでリストを見る機能は「次」に回す(§1.1)。

### 10.1 画面の安全のための決まり

- ほかのサイトの中に画面を埋め込ませない。全ページの応答に `Content-Security-Policy: frame-ancestors 'none'` を付ける。グループの削除やメンバーを外す操作を、ほかのページの中で押させる攻撃(クリックジャッキング)を防ぐため。
  - 付け方: 各ページの loader に `src/server/page.ts` の `pageHeaders` を掛ける。`middleware/` にファイルを置いても `routing.headers` を書いても、Void が静的ファイルも Worker に通すようになるため([ADR 0001](../adr/0001-use-void-auth.md) の「断る場所を `middleware/` から `hooks.before` に移した」、計画の P1-1a)。loader の付け忘れは `src/server/page.test.ts` が捕まえる。
- 利用者や AI が入れた文字(品目名・売り場名・表示名・グループ名・料理名・AI の返事)は、Vue のテンプレートの `{{ }}` で出す。`v-html` は使わない([screen-rules §10](../guidelines/screen-rules.md#10-文言))。
- ログイン後の戻り先(`redirect`)の確かめ方は [architecture](../guidelines/architecture.md#認証と権限)。

### 10.2 起動の画面

アイコンを押してから最初の描画までの間、何も出ていないと、起動したのか分からない(2026-12-04 ユーザー)。`/` はログインを確かめ、DB を読んでからグループへ転送するので、最初の描画まで 1〜2 秒かかる。この間に2段階で KAKOMU のアイコンを出す。

1. **iOS の起動画像**: iOS は manifest からスプラッシュ画面を作らない。端末の画面の大きさと完全に合う `apple-touch-startup-image` の画像だけを出す。画像を使うのは、古い `<meta name="apple-mobile-web-app-capable" content="yes">` があるときだけで、無いと manifest があっても黒い画面になるという報告がある(2026-12-04、このタグが無い本番の iPhone で黒い画面が出た。報告の例: [firt.dev](https://firt.dev/notes/pwa-ios/))。端末の一覧は `src/shared/startupImages.ts` にまとめ、`void.config.ts` の `<link>` と、`scripts/generate-launch-screen.ts` が作る画像(`public/splash/`)はどちらもこの一覧から作る。新しい端末が出たら一覧に足し、`mise exec -- node scripts/generate-launch-screen.ts` で画像を作り直す。Android は manifest の `background_color`・アイコン・名前から自分で作るので、何も足さない。
2. **起動用のページ**: manifest の `start_url` を、静的なファイルの `public/launch.html` にする。URL は `.html` を付けない `/launch` と書く。Cloudflare は静的な HTML を拡張子なしの URL で配り、`/launch.html` へのリクエストは `/launch` へ転送する(307)ので、付けると往復が1回増える。DB を読まないのですぐに届き、起動画像と同じ大きさ・同じ位置にアイコンを描いてから、`location.replace("/")` でいつもの画面へ移る。移る間もこのページが残るので、リストが描かれるまでアイコンが出たままになる。`start_url` を変えてもアプリとして別物にならないよう、manifest の `id` を元の `/` に固定する。
   - アイコンが描かれたのを確かめてから移る(画像の読み込みのあと 2 フレーム待つ。0.5 秒で必ず移る)。すぐに移ると、このページが一度も描かれないまま次のページの読み込みが始まり、起動画像のあとに白い画面が出た(2026-12-04、本番の iPhone)。Safari は画面に中身が出るまで描画を控えるため、と見ている
   - アイコンは HTML に埋め込み、画像を取りに行く待ちを無くす。このため `launch.html` も `scripts/generate-launch-screen.ts` が作る。直接書き換えない
   - 起動画像はステータスバーも含めた画面全体の真ん中にアイコンを置くが、ホーム画面から開いたページはステータスバーの下から始まる。そのままでは、ステータスバーの高さの半分だけアイコンが下にずれた(2026-12-04、本番の iPhone)。ホーム画面から開いたとき(`navigator.standalone` か `display-mode: standalone`)だけ、アイコンをページの下の端から「画面の高さの半分 − アイコンの半分」の位置に置く。ページの下の端は画面の下の端と同じ(`viewport-fit=cover`)という前提に立つ。最初は画面の高さとページの高さ(`innerHeight`)の差の半分だけ上へずらしたが、本番の iPhone でずれが残った(2026-12-04)。`innerHeight` が開いた直後に定まらないためと見ているが、確かめていない。このため `innerHeight` は使わない。iOS の `screen` は向きで入れ替わらないので、横向きのときは短い辺を高さとする

- 起動画像と `start_url` は、ホーム画面に置いたときに取り込まれる。今ホーム画面にある KAKOMU は、置き直すまでこれまでどおり開く。
- `launch.html` には §10.1 の `frame-ancestors` が付かない(静的なファイルは loader を通らない)。押せるものが無いので、埋め込まれても困らない。
- 起動画像から最初の描画までの間に、白い画面が一瞬出る iOS の不具合が報告されている([WebKit Bug 215479](https://bugs.webkit.org/show_bug.cgi?id=215479)、[WebKit Bug 311569](https://bugs.webkit.org/show_bug.cgi?id=311569))。2020 年から直っておらず、ページの背景色を先に指定しても消えなかったと報告されている。KAKOMU でも、地がクリーム色のときは画面全体が一瞬光って見えた(2026-12-04、本番の iPhone)。このため、起動の画面(起動画像と `launch.html`)だけ地を白にして目立たなくする。白い画面を消すのではない
  - アイコンの画像はクリーム色の地を含むので、`scripts/generate-launch-screen.ts` が地と同じ色の画素を白に塗り替えてから使う
  - 地の色は `src/shared/startupImages.ts` の `STARTUP_BACKGROUND`。manifest の `background_color` はクリーム色のまま。Android はそこから起動の画面を作り、この不具合も無いため
  - `launch.html` から料理・食材の画面に移るとき、地が白からクリーム色に変わる。中身も入れ替わるので目立たないと見ている
- 次の段階は、`launch.html` を Service Worker でキャッシュして、ネットワークを待たずに出すこと(§10 の Service Worker を入れるとき)。

## 11. 次に回すもの

要件の「対象外・将来の拡張」に加えて、この設計で次に回したもの。

- オフラインでリストを見る
- アカウントの削除
- 辞書にない漢字の品目の読みをそろえる(§6.2)
- 料理からの結果の使い回しを、売り場が違うグループどうしでも当てる
