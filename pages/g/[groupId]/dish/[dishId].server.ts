import type { InferProps } from "void";
import { recipePageLoader } from "../../../../src/server/page";

export type Props = InferProps<typeof loader>;

export const loader = recipePageLoader;
