import { userTable } from "@auth-schema";
import { integer, primaryKey, sqliteTable, text } from "void/schema-d1";
import { groupIdColumn } from "./columns";

/**
 * 今日の夕飯(docs/specs/dinner.md)。グループと JST の日で1行。行があれば決まっていて、無ければ決まっていない。
 */
export const dinnerTable = sqliteTable(
  "dinner",
  {
    groupId: groupIdColumn(),
    day: text("day").notNull(),
    dishName: text("dish_name").notNull(),
    dishKey: text("dish_key").notNull(),
    servings: integer("servings").notNull(),
    // 材料をリストに入れた追加(dish_log の id)。まだ入れていなければ null。
    dishLogId: text("dish_log_id"),
    decidedBy: text("decided_by").references(() => userTable.id, { onDelete: "set null" }),
    decidedAt: integer("decided_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.day] })],
);

/**
 * 「家族に聞く」(docs/specs/dinner.md)。グループと JST の日で1行。聞けるのは1日1回で、同時に聞いたら先の1つになる。
 * 30日を過ぎた行は purgeOld が消す。
 */
export const dinnerAskTable = sqliteTable(
  "dinner_ask",
  {
    groupId: groupIdColumn(),
    day: text("day").notNull(),
    // 聞いた料理。src/shared/dinner.ts の AskedDish の配列の JSON。
    dishes: text("dishes").notNull(),
    askedBy: text("asked_by").references(() => userTable.id, { onDelete: "set null" }),
    askedAt: integer("asked_at").notNull(),
    // 使わない。知らせた料理は dinner_notice に移した。
    announcedKey: text("announced_key"),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.day] })],
);

/** 「食べたい」の返事。1人1日1つで、選び直すと上書きする。30日を過ぎた行は purgeOld が消す。 */
export const dinnerVoteTable = sqliteTable(
  "dinner_vote",
  {
    groupId: groupIdColumn(),
    day: text("day").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    dishKey: text("dish_key").notNull(),
    votedAt: integer("voted_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.day, table.userId] })],
);

/**
 * 決まったと最後に通知した料理。グループと JST の日で1行。dinner の行はやめると消えるので、分けて持つ。
 * 30日を過ぎた行は purgeOld が消す。
 */
export const dinnerNoticeTable = sqliteTable(
  "dinner_notice",
  {
    groupId: groupIdColumn(),
    day: text("day").notNull(),
    dishKey: text("dish_key").notNull(),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.day] })],
);
