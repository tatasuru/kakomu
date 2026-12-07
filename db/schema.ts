import { userTable } from "@auth-schema";
import { sql } from "void/db";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "void/schema-d1";
import { ASSIGNED_BY, ITEM_STATUSES, MEMORY_SOURCES } from "../src/shared/items";
import { STORE_KINDS } from "../src/shared/stores";
import { UNITS } from "../src/shared/units";
import { groupIdColumn } from "./schema/columns";

export * from "./schema/dinner";

/**
 * ログインのコードを送った記録(設計 §5.1)。同じアドレス・同じ IP からの送りすぎを数える。
 * アドレスそのものは持たず、正規化したアドレスの sha256 を持つ。
 */
export const loginCodeSendTable = sqliteTable(
  "login_code_send",
  {
    id: text("id").primaryKey(),
    emailHash: text("email_hash").notNull(),
    ip: text("ip").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("login_code_send_email_hash_created_at_idx").on(table.emailHash, table.createdAt),
    index("login_code_send_ip_created_at_idx").on(table.ip, table.createdAt),
  ],
);

/** ログインのコードを1日(JST)に送った数(設計 §5.1)。アプリ全体で1行/日。 */
export const emailQuotaTable = sqliteTable("email_quota", {
  day: text("day").primaryKey(),
  sentCount: integer("sent_count").notNull(),
});

/**
 * グループごとの売り場(設計 §5.1)。名前はグループの中で重ならない。
 * 消さずに visible で隠す。グループを消すときは、cascade に頼らずアプリから消す(設計 §5.4)。
 */
export const storeTable = sqliteTable(
  "store",
  {
    id: text("id").primaryKey(),
    groupId: groupIdColumn(),
    name: text("name").notNull(),
    // 初期の売り場の種類。自分で足した売り場は null。名前を変えても残す。
    kind: text("kind", { enum: STORE_KINDS }),
    position: integer("position").notNull(),
    visible: integer("visible", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [uniqueIndex("store_group_id_name_idx").on(table.groupId, table.name)],
);

/**
 * 招待コード(設計 §4.4)。グループごとに、取り消していないコードは1つだけ(部分一意索引)。
 * 再発行のときは、古い行に revoked_at を入れてから新しい行を入れる。7日で切れ、何人でも使える。
 */
export const groupInviteTable = sqliteTable(
  "group_invite",
  {
    code: text("code").primaryKey(),
    groupId: groupIdColumn(),
    createdBy: text("created_by")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
    revokedAt: integer("revoked_at"),
    usedCount: integer("used_count").notNull(),
  },
  (table) => [
    uniqueIndex("group_invite_group_id_active_idx")
      .on(table.groupId)
      .where(sql`${table.revokedAt} is null`),
  ],
);

/**
 * 参加の試行(設計 §4.4)。成功・失敗を問わず、コードを引く前に1行入れ、人ごととアプリ全体の回数を数える。
 * グループのデータを持たないので、グループをまたぐ。
 */
export const joinAttemptTable = sqliteTable(
  "join_attempt",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    at: integer("at").notNull(),
  },
  (table) => [
    index("join_attempt_user_id_at_idx").on(table.userId, table.at),
    index("join_attempt_at_idx").on(table.at),
  ],
);

/**
 * リストの品目(設計 §5.1)。id は画面がつくる。消した行は deleted_at を入れて残し、取り消しで戻す。
 * 購入済みの行は消さない(履歴に使う)。store_id が null の行と、非表示の売り場の行は「その他」に出る。
 */
export const itemTable = sqliteTable(
  "item",
  {
    id: text("id").primaryKey(),
    groupId: groupIdColumn(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    quantity: real("quantity").notNull(),
    unit: text("unit", { enum: UNITS }).notNull(),
    // 売り場を消すときは、アプリが同じ batch で null にする(src/server/items.ts の detachStore)。
    storeId: text("store_id").references(() => storeTable.id, { onDelete: "set null" }),
    status: text("status", { enum: ITEM_STATUSES }).notNull(),
    dishName: text("dish_name"),
    assignedBy: text("assigned_by", { enum: ASSIGNED_BY }).notNull(),
    addedBy: text("added_by").references(() => userTable.id, { onDelete: "set null" }),
    addedAt: integer("added_at").notNull(),
    purchasedBy: text("purchased_by").references(() => userTable.id, { onDelete: "set null" }),
    purchasedAt: integer("purchased_at"),
    deletedAt: integer("deleted_at"),
    updatedAt: integer("updated_at").notNull(),
    // 最後に頼まれた依頼(docs/specs/web-push.md)。列を足す migration(ALTER TABLE ADD)には on delete set null が
    // 入らないので、依頼を消すときは必ず先に null にする(purgeOld・deleteGroup)。
    requestId: text("request_id").references(() => itemRequestTable.id, { onDelete: "set null" }),
  },
  (table) => [
    index("item_group_id_status_deleted_at_idx").on(table.groupId, table.status, table.deletedAt),
    index("item_group_id_purchased_at_idx").on(table.groupId, table.purchasedAt),
    index("item_request_id_idx").on(table.requestId),
    index("item_group_id_name_key_unit_status_idx").on(
      table.groupId,
      table.nameKey,
      table.unit,
      table.status,
    ),
  ],
);

/**
 * 追加の要求の id から、その要求が入った品目へ(設計 §6.6)。同じ品目にまとめた追加(F-4.4)も、
 * 送り直されたときに同じ行を返し、数を二重に足さないために持つ。新しい行をつくった追加は id = item_id。
 */
export const itemAddTable = sqliteTable(
  "item_add",
  {
    id: text("id").primaryKey(),
    groupId: groupIdColumn(),
    itemId: text("item_id")
      .notNull()
      .references(() => itemTable.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
    // この行を書いた料理からの追加(dish_log の id)。1品ずつの追加では null(docs/specs/dinner.md)。
    dishLogId: text("dish_log_id"),
  },
  (table) => [
    index("item_add_item_id_idx").on(table.itemId),
    index("item_add_dish_log_id_idx").on(table.dishLogId),
  ],
);

/** 覚えた品目(設計 §5.1)。グループと name_key で1行。人が変えた行(source = user)は AI で上書きしない。 */
export const itemMemoryTable = sqliteTable(
  "item_memory",
  {
    groupId: groupIdColumn(),
    nameKey: text("name_key").notNull(),
    displayName: text("display_name").notNull(),
    // 売り場を消すときは、アプリが同じ batch で null にする(src/server/items.ts の detachStore)。
    storeId: text("store_id").references(() => storeTable.id, { onDelete: "set null" }),
    quantity: real("quantity").notNull(),
    unit: text("unit", { enum: UNITS }).notNull(),
    source: text("source", { enum: MEMORY_SOURCES }).notNull(),
    useCount: integer("use_count").notNull(),
    lastUsedAt: integer("last_used_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.nameKey] })],
);

/**
 * AI の利用回数(設計 §8.4)。グループと JST の月で1行。アプリ全体の行は group_id = `__app__`。
 * `__app__` の行があるので外部キーを付けない。グループを消すときは deleteGroup がそのグループの行も消す。
 */
export const aiUsageTable = sqliteTable(
  "ai_usage",
  {
    groupId: text("group_id").notNull(),
    month: text("month").notNull(),
    dishCount: integer("dish_count").notNull(),
    classifyCount: integer("classify_count").notNull(),
    // 振り分けの日次の上限を数えている JST の日。料理からで先に行ができたときは null。
    classifyDay: text("classify_day"),
    classifyDayCount: integer("classify_day_count").notNull(),
    // レシピの回数(docs/specs/dish-recipe.md)。
    recipeCount: integer("recipe_count").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.month] })],
);

/** 料理からの1人あたりの回数(設計 §8.4)。人と JST の月で1行。どのグループで使ったかを問わず数える。 */
export const aiUserUsageTable = sqliteTable(
  "ai_user_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    dishCount: integer("dish_count").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.month] })],
);

/** つくった料理(設計 §5.1。F-6.7・F-7.3)。料理からでリストに入れたときに1行入れる。 */
export const dishLogTable = sqliteTable(
  "dish_log",
  {
    id: text("id").primaryKey(),
    groupId: groupIdColumn(),
    dishName: text("dish_name").notNull(),
    dishKey: text("dish_key").notNull(),
    servings: integer("servings").notNull(),
    itemCount: integer("item_count").notNull(),
    createdBy: text("created_by").references(() => userTable.id, { onDelete: "set null" }),
    createdAt: integer("created_at").notNull(),
    // 今日の夕飯にするのをやめた時刻。候補を選ぶとき、作ったと数えない。履歴には出す(docs/specs/dinner.md)。
    canceledAt: integer("canceled_at"),
  },
  (table) => [index("dish_log_group_id_created_at_idx").on(table.groupId, table.createdAt)],
);

/**
 * つくった料理のレシピ(docs/specs/dish-recipe.md)。グループ・料理名・人数で1行。作り直すと上書きする。
 * recipe は src/shared/recipe.ts の形の JSON。
 */
export const dishRecipeTable = sqliteTable(
  "dish_recipe",
  {
    groupId: groupIdColumn(),
    dishKey: text("dish_key").notNull(),
    servings: integer("servings").notNull(),
    recipe: text("recipe").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.dishKey, table.servings] })],
);

/**
 * 料理からの結果(設計 §5.1・§8.3)。キーは料理名・人数・売り場の名前の並び。グループをまたいで使い回す。
 * 結果に個人の情報は入らない。30日を過ぎた行は使わない。
 */
export const dishCacheTable = sqliteTable("dish_cache", {
  cacheKey: text("cache_key").primaryKey(),
  result: text("result").notNull(),
  createdAt: integer("created_at").notNull(),
});

/**
 * Web Push の宛先(試作。docs/specs/web-push.md)。端末(ブラウザ)ごとに1行。グループにはぶら下げない。
 * endpoint は配達サーバー(Google・Apple など)の URL で、端末ごとに一意。送って 404・410 が返ったら消す。
 */
export const pushSubscriptionTable = sqliteTable(
  "push_subscription",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("push_subscription_endpoint_idx").on(table.endpoint),
    index("push_subscription_user_id_idx").on(table.userId),
  ],
);

/**
 * 「これ買ってきて」の依頼(docs/specs/web-push.md)。依頼1回で1行。品目は item.request_id で指す。
 * 30日を過ぎた行は purgeOld が消す。グループを消すときは deleteGroup が消す。
 */
export const itemRequestTable = sqliteTable(
  "item_request",
  {
    id: text("id").primaryKey(),
    groupId: groupIdColumn(),
    fromUserId: text("from_user_id").references(() => userTable.id, { onDelete: "set null" }),
    // null は「みんな」。
    toUserId: text("to_user_id").references(() => userTable.id, { onDelete: "set null" }),
    message: text("message"),
    itemCount: integer("item_count").notNull(),
    acceptedBy: text("accepted_by").references(() => userTable.id, { onDelete: "set null" }),
    acceptedAt: integer("accepted_at"),
    // 全部買われた(または頼んだ品目が全部消された)時刻。「全部買いました」を送った印も兼ねる。
    doneAt: integer("done_at"),
    thankedAt: integer("thanked_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("item_request_group_id_created_at_idx").on(table.groupId, table.createdAt)],
);
