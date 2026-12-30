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

/** The words over the question, as the board draws them, by how they end. */
const WORDS: Readonly<Record<string, string>> = {
  list: "<h2>指令</h2><p>盯住杯子和托盘的 Buy Box，丢了告诉我。</p><ul><li>美国站：MUG-GLASS-2PK、TRAY-BAMBOO-M</li><li>能跟价的就跟，最低 24 美元</li><li>每小时看一次</li></ul>",
  line: "<h2>指令</h2><p>每小时看一次。</p>",
  table: "<h2>指令</h2><table><tbody><tr><td>MUG-GLASS-2PK</td><td>24</td></tr></tbody></table>",
  none: "",
};
const FORM = JSON.stringify({ form: "comchatx.options/1", ask: "a1", questions: [{ words: "允许 cx 按这份指令自动改价吗？", options: [{ name: "允许改价", line: "最低价见指令" }, { name: "不改价，只提醒我" }] }] });
const card = (ends: string): string => `---\ntitle: 要改价才能拿回 Buy Box\nasks: true\nlevel: 2\nquestions: ${FORM}\n---\n${WORDS[ends] === "" ? "" : "words\n"}`;

/** The card on its own tab: the board hands the page the card's file. */
function page(ends: string): string {
  const values = Object.entries(THEME.light).map(([name, value]) => `${name}: ${value};`).join(" ");
  const file = JSON.stringify({ file: "q.md", modified: 1000, text: card(ends) });
  const bridge = `<script>
window.cxBoard = {
  context: { theme: "light", locale: "zh", width: 384, quote: false },
  on: (name, listener) => { if (name === "file") setTimeout(() => listener(${file}), 0); },
  list: async () => [{ file: "q.md", modified: 1000, size: 100 }], read: async () => ${JSON.stringify(card(ends))}, write: async () => ({ modified: 1001, size: 0 }),
  send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => ${JSON.stringify(WORDS[ends])},
};
</script>`;
  const head = `<script>document.documentElement.dataset.theme = "light"; document.documentElement.dataset.locale = "zh";</script><style>:root { ${values} }</style>${bridge}`
    + `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
  return pageWithParts().replace('<body class="kit">', `<body class="kit">${head}`);
}

let server: Server;
let address = "";
beforeAll(async () => {
  server = createServer((request, response) => { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(new URL(request.url ?? "/", "http://x").searchParams.get("ends") ?? "none")); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

/** The room over the card's words, under its title, and the room over its question, under what stands before it. */
const read = `(() => {
  const over = (one) => Math.round(one.getBoundingClientRect().top - one.previousElementSibling.getBoundingClientRect().bottom);
  const words = document.querySelector(".t-page > .t-page-words"), asked = document.querySelector(".t-page > .kit-asked");
  return { words: words === null ? null : over(words), question: over(asked) };
})()`;

it.skipIf(at === undefined)("leaves the room over an opened card's question that stands over its words, however they end", async () => {
  const browser = await chrome(at!, 390, 700, 2);
  try {
    const rooms: unknown[] = [];
    for (const ends of ["list", "line", "table", "none"]) {
      await browser.open(`${address}?ends=${ends}`);
      await new Promise((done) => setTimeout(done, 800));
      rooms.push({ ends, ...await browser.evaluate<{ words: number | null; question: number }>(read) });
    }
    expect(rooms).toEqual([{ ends: "list", words: 16, question: 16 }, { ends: "line", words: 16, question: 16 }, { ends: "table", words: 16, question: 16 }, { ends: "none", words: null, question: 16 }]);
  } finally { await browser.close(); }
}, 30_000);
