import type { InferProps } from "void";
import { listPageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = listPageLoader;
