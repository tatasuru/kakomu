import { index, integer, sqliteTable, text } from "void/schema-d1";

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
