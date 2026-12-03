import type { InferProps } from "void";
import { storesPageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = storesPageLoader;
