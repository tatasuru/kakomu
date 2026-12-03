import type { InferProps } from "void";
import { membersPageLoader } from "../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = membersPageLoader;
