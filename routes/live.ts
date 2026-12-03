import { defineHandler } from "void";
import { live } from "../src/server/live";

/** SSE の接続(設計 §7.1)。ログインしていなければ 403。 */
export const GET = defineHandler((c) => live.connect(c));

/** 購読の変更。トピックを読めるかは live の onSubscribe が確かめる。 */
export const POST = defineHandler((c) => live.control(c));
