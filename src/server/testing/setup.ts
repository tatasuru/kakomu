import { afterEach, vi } from "vite-plus/test";
import { useAiModel } from "./aiModel";
import { published } from "./live";

// テストから Claude API を呼ばない。.env に本物のキーがあっても、モデルは aiModel.ts の差し替えだけになる。
vi.mock("../ai/client", () => import("./aiModel"));

// void/live は Durable Objects を使うので、テストでは流した通知を残すだけにする。
vi.mock("void/live", () => import("./live"));

afterEach(() => {
  useAiModel(null);
  published.length = 0;
});
