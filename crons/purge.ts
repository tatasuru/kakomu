import { defineScheduled } from "void";
import { purgeOld } from "../src/server/purge";

// 毎日 JST 4:00(UTC 19:00)。使う人が少ない時間に、古い行を消す。
export const cron = "0 19 * * *";

export default defineScheduled(async (controller) => {
  await purgeOld(controller.scheduledTime);
});
