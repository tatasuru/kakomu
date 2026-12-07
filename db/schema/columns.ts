import { organizationTable } from "@auth-schema";
import { text } from "void/schema-d1";

/** グループにぶら下がる表の group_id。グループを消すときは、cascade に頼らずアプリから消す(設計 §5.4)。 */
export const groupIdColumn = () =>
  text("group_id")
    .notNull()
    .references(() => organizationTable.id, { onDelete: "cascade" });
