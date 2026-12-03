import type { InferProps } from "void";
import { loginPageLoader } from "../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = loginPageLoader;
