import { afterEach, vi } from "vite-plus/test";
import { useAiModel } from "./aiModel";

// テストから Claude API を呼ばない。.env に本物のキーがあっても、モデルは aiModel.ts の差し替えだけになる。
vi.mock("../ai/client", () => import("./aiModel"));

afterEach(() => {
  useAiModel(null);
});
