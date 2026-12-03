import { APICallError } from "ai";

/** AI の呼び出しが失敗したときにログへ書く項目。理由を追えるよう、エラーの種類と API の返事だけを書く。 */
export function aiErrorFields(error: unknown) {
  return {
    error: error instanceof Error ? error.name : typeof error,
    message: error instanceof Error ? error.message.slice(0, 500) : undefined,
    statusCode: APICallError.isInstance(error) ? error.statusCode : undefined,
    responseBody: APICallError.isInstance(error) ? error.responseBody?.slice(0, 1000) : undefined,
  };
}
