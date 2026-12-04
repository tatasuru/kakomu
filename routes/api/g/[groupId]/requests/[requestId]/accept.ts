import { acceptRequest, replyHandler } from "../../../../../../src/server/requestReplies";

/** 依頼を引き受ける。頼んだ人に通知を送る。 */
export const POST = replyHandler(acceptRequest);
