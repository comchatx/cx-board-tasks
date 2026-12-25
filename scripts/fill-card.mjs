// Takes `page/card.js` and `page/card.css` in whole into the Inbox's page and into the part other plugins' pages place
// (`page/inbox-card.js`), each at the region marked with its name: each is one file, so the card's one copy is written into both. `node scripts/fill-card.mjs`.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PAGE = join(dirname(fileURLToPath(import.meta.url)), "..", "page");

/** The page with the region named after `file` holding `text`; it throws where the page has no such region. */
export function filled(page, file, text) {
  const start = `/* ${file}: from here to its end mark, written by scripts/fill-card.mjs */\n`, end = `/* ${file}: end */`;
  const from = page.indexOf(start), to = page.indexOf(end);
  if (from < 0 || to < from) throw new Error(`no region ${file}`);
  return page.slice(0, from + start.length) + text + page.slice(to);
}

/** The two pages the card is written into, and how each holds a file: the part is a script, so the styles stand in it as a string. */
export const PAGES = { "inbox.html": (_file, text) => text, "inbox-card.js": (file, text) => (file === "card.css" ? `${JSON.stringify(text)}\n` : text) };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (name) => readFileSync(join(PAGE, name), "utf8");
  for (const [page, held] of Object.entries(PAGES)) writeFileSync(join(PAGE, page), ["card.css", "card.js"].reduce((text, file) => filled(text, file, held(file, read(file))), read(page)));
}
