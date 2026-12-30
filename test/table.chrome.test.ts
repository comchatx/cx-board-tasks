import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const THEME = JSON.parse(readFileSync(join(import.meta.dirname, "theme.json"), "utf8")) as { readonly light: Record<string, string> };

const TABLE = `<table><thead><tr><th>站点</th><th>商品</th><th>现价</th></tr></thead><tbody>${"<tr><td>美国</td><td>MUG</td><td>26</td></tr>".repeat(16)}</tbody></table>`;
const five = JSON.stringify({ form: "comchatx.options/1", ask: "a1", questions: [{ words: "按这张表改价吗？", options: ["全部", "只改美国站", "不改", "明天再问我", "只改两个"].map((name) => ({ name, line: "最低价见表" })) }] });
const confirm = JSON.stringify({ form: "comchatx.confirm/1", ask: "a2", title: "按这张表改价吗？" });
/** Each kind of card, its words ending in a table (`with`) or not (`plain`). */
const FILES = Object.fromEntries(["with", "plain"].flatMap((words) => [
  [`${words}-says.md`, `---\ntitle: 各站点有多少行？\n---\n${words}\n`],
  [`${words}-asks.md`, `---\ntitle: 改哪几个？\nasks: true\n---\n${words}\n`],
  [`${words}-five.md`, `---\ntitle: 改价吗？\nasks: true\nquestions: ${five}\n---\n${words}\n`],
  [`${words}-lent.md`, `---\ntitle: 装这个插件吗？\nasks: true\nquestions: ${JSON.stringify({ form: "comchatx.plugins/1", ask: "a3" })}\n---\n${words}\n`],
  [`${words}-yes.md`, `---\ntitle: 改价吗？\nasks: true\nquestions: ${confirm}\n---\n${words}\n`],
]));

const page = (): string => {
  const bridge = `<script>
(() => {
  const files = new Map(Object.entries(${JSON.stringify(FILES)}));
  window.cxBoard = {
    context: { theme: "light", locale: "zh", quote: false }, on: () => {},
    list: async () => [...files].map(([file, text], k) => ({ file, modified: 1000 + k, size: text.length })), read: async (file) => files.get(file), write: async () => ({ modified: 5000, size: 1 }),
    send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined,
    markdown: async (text) => "<p>表在这里。</p>" + (text.includes("with") ? ${JSON.stringify(TABLE)} : ""),
    box: () => { const box = document.createElement("div"); box.className = "cx-box"; box.append(document.createElement("textarea")); return box; },
  };
  document.documentElement.dataset.locale = "zh";
})();
</script>`;
  const values = Object.entries(THEME.light).map(([name, value]) => `${name}: ${value};`).join(" ");
  const head = `<style>:root { ${values} }</style><style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
  return pageWithParts().replace("<head>", `<head>${head}`).replace('<body class="kit">', `<body class="kit">${bridge}`);
};

let server: Server;
let address = "";
beforeAll(async () => {
  server = createServer((_request, response) => { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page()); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

type Seen = { readonly table: number; readonly height: number; readonly below: number; readonly options: number };

it.skipIf(at === undefined)("shows a table's first rows on a closed card, and none where it would push a question's choices away", async () => {
  for (const width of [390, 1280]) {
    const browser = await chrome(at!, width, 1600);
    try {
      await browser.open(address);
      await new Promise((done) => setTimeout(done, 1200));
      const seen = await browser.evaluate<Record<string, Seen>>(`Object.fromEntries([...document.querySelectorAll(".entry.t-card")].map((card) => {
        const box = card.getBoundingClientRect(), words = card.querySelector(".t-words").getBoundingClientRect(), table = card.querySelector("table")?.getBoundingClientRect();
        return [card.dataset.file.replace(".md", ""), { table: table?.height > 0 ? Math.round(Math.min(table.bottom, words.bottom) - table.top) : 0, height: Math.round(box.height),
          below: Math.round(Math.max(...[...card.querySelectorAll(".cx-box, .kit-asked > *")].map((one) => one.getBoundingClientRect().bottom), box.top) - box.bottom), options: Math.round(card.querySelector(".kit-options")?.getBoundingClientRect().height ?? 0) }];
      }))`);
      const said = `${width}: ${JSON.stringify(seen)}`;
      // The head row and one more, at the least.
      for (const kind of ["with-says", "with-asks"]) expect(seen[kind]!.table, `${kind} ${said}`).toBeGreaterThan(50);
      for (const kind of ["with-asks", "with-five", "with-yes"]) expect(seen[kind]!.below, `${kind} ${said}`).toBeLessThan(0);
      for (const kind of ["five", "yes", "lent"]) expect(seen[`with-${kind}`], `${kind} ${said}`).toEqual(seen[`plain-${kind}`]);
    } finally { await browser.close(); }
  }
}, 60_000);
