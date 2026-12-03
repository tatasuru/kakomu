import type { InferProps } from "void";
import { logPageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = logPageLoader;
