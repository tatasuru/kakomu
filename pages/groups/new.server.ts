import type { InferProps } from "void";
import { newGroupPageLoader } from "../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = newGroupPageLoader;
