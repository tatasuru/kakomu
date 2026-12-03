import type { InferProps } from "void";
import { invitePageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = invitePageLoader;
