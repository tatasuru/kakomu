import { defineHandler } from "void";
import { z } from "zod";
import { requireMember } from "../../../../../src/server/access";
import { cookedDishes } from "../../../../../src/server/log";

/** 履歴の作った料理の「もっと見る」(F-7.3)。`before`(dish_log の id)より前の20件。 */
export const GET = defineHandler.withValidator({ query: z.object({ before: z.uuid() }).strict() })(
  async (c, { query }) => {
    const groupId = c.req.param("groupId") ?? "";
    await requireMember(c, groupId);
    return cookedDishes(groupId, query.before);
  },
);
