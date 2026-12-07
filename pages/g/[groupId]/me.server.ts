import type { InferProps } from "void";
import { mePageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = mePageLoader;
