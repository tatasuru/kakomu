import { replyHandler, thankRequest } from "../../../../../../src/server/requestReplies";

/** 全部買われた依頼に「ありがとう」を返す。買った人に通知を送る。 */
export const POST = replyHandler(thankRequest);
