import type { InferProps } from "void";
import { newsPageLoader } from "../../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = newsPageLoader;
