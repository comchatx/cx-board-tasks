import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (file: string): string => readFileSync(join(import.meta.dirname, "..", "page", file), "utf8");

export const PAGE = read("inbox.html");
/** The Inbox's card, the part the board hands this package's page and others'. */
export const CARD = read("inbox-card.js");
/** The page as the board hands it out: the part in its head, a script of its own, before the page's. */
export const pageWithParts = (): string => PAGE.replace("<head>", () => `<head><script>${CARD}</script>`);
/** Every script of that page, in order, as one. */
export const SCRIPT = `${CARD}\n;\n${/<script>([\s\S]*)<\/script>/.exec(PAGE)![1]!}`;
/** The styles that stand on it: the card's, then the page's own. */
export const STYLES = `${new Function("PART", `return \`${/const STYLE = `([\s\S]*?[^\\])`;\n/.exec(CARD)![1]!}\`;`)("cx-board-tasks-card") as string}\n${/<style>([\s\S]*?)<\/style>/.exec(PAGE)![1]!}`;
