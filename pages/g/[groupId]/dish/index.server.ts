import type { InferProps } from "void";
import { dishPageLoader } from "../../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = dishPageLoader;
