import { organizationTable } from "@auth-schema";
import { index, integer, sqliteTable, text, uniqueIndex } from "void/schema-d1";
import { STORE_KINDS } from "../src/shared/stores";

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
    groupId: text("group_id")
      .notNull()
      .references(() => organizationTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // 初期の売り場の種類。自分で足した売り場は null。名前を変えても残す。
    kind: text("kind", { enum: STORE_KINDS }),
    position: integer("position").notNull(),
    visible: integer("visible", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [uniqueIndex("store_group_id_name_idx").on(table.groupId, table.name)],
);
