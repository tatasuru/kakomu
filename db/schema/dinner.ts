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
