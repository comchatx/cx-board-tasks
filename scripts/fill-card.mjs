// Takes `page/card.js` and `page/card.css` in whole into the Inbox's page, each at the region marked with its name: a board page is one
// file, so the card's one copy is written into the page that draws it. `node scripts/fill-card.mjs`.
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (name) => readFileSync(join(PAGE, name), "utf8");
  writeFileSync(join(PAGE, "inbox.html"), ["card.css", "card.js"].reduce((page, file) => filled(page, file, read(file)), read("inbox.html")));
}
