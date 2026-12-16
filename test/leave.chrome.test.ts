import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const GUARD = "@comchatx/cx-featured-offer";
const card = (title: string, from?: string): string => `---\n${from === undefined ? "" : `from: "${from}"\n`}title: ${title}\n---\nWords.\n`;

/** The board's asks over four cards from two sources, and the file of sources. */
const bridge = `<script>
(() => {
  const files = new Map([["a.md", ${JSON.stringify(card("Buy Box lost", GUARD))}], ["b.md", ${JSON.stringify(card("Floor price", GUARD))}],
    ["c.md", ${JSON.stringify(card("Storage fees rose"))}], ["d.md", ${JSON.stringify(card("Stock counted"))}],
    ["inbox-sources.json", ${JSON.stringify(JSON.stringify({ [GUARD]: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", pi: true } }))}]]);
  window.cxBoard = {
    context: { theme: "light", locale: "en", width: 400, quote: false },
    on: () => {},
    list: async () => [...files].map(([file, text], k) => ({ file, modified: 1000 + k, size: text.length })),
    read: async (file) => files.get(file),
    write: async (file, text) => { files.set(file, text); return { modified: 5000, size: text.length }; },
    send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
    box: () => document.createElement("div"),
  };
  // What the page heard: each resize and the width it gave.
  window.heard = [];
  addEventListener("resize", () => { window.heard.push(innerWidth); });
})();
</script>`;
const kit = `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
// The board's frame as main draws it: a page that has drawn and is out of sight is taken out of layout (src/web/site/app.css,
// `.board-body > .board-frame > .frame-stage > .frame-page.drawn[hidden] { display: none; }`), and shown again by dropping `hidden`.
const OUTER = `<!doctype html><html><head><style>.frame-page { display: block; width: 400px; height: 700px; border: 0; } .frame-page.drawn[hidden] { display: none; }</style></head>
<body style="margin:0"><iframe id="board" class="frame-page drawn" src="/page"></iframe></body></html>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const page = readFileSync(join(ROOT, "page", "inbox.html"), "utf8").replace('<body class="kit">', `<body class="kit">${bridge}${kit}`);
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(request.url === "/page" ? page : OUTER);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const inPage = (body: string): string => `(() => { const page = document.getElementById("board").contentDocument, win = document.getElementById("board").contentWindow; ${body} })()`;

it.skipIf(at === undefined)("clears the source when the board takes the page out of sight, and the first frame drawn on its return shows every card", async () => {
  const browser = await chrome(at!, 400, 800);
  try {
    await browser.open(address);
    await pause(1200);
    await browser.evaluate(inPage(`page.getElementById("sort-src").click();`));
    await pause(200);
    await browser.evaluate(inPage(`[...page.querySelectorAll("#sort-src-menu [role=menuitemradio]")].find((one) => one.textContent.startsWith("Amazon Buy Box Guard")).click();`));
    await pause(200);
    const before = await browser.evaluate<number>(inPage(`return page.querySelectorAll(".t-card").length;`));
    await browser.evaluate(`document.getElementById("board").hidden = true`);
    await pause(400);
    const away = await browser.evaluate<number[]>(inPage(`return win.heard;`));
    // The return: what the page holds at the first frame Chrome draws after the frame is shown again.
    const first = await browser.evaluate<{ cards: number; says: string }>(inPage(`
      document.getElementById("board").hidden = false;
      return new Promise((done) => win.requestAnimationFrame(() => done({ cards: page.querySelectorAll(".t-card").length, says: page.getElementById("sort-src")?.getAttribute("aria-label") ?? "" })));`));
    expect([before, away.includes(0), first]).toEqual([2, true, { cards: 4, says: "Source: All" }]);
  } finally { await browser.close(); }
}, 60_000);

it.skipIf(at === undefined)("keeps the source on a page left in sight, as two tabs side by side leave it, through a change of the board's width", async () => {
  const browser = await chrome(at!, 800, 800);
  try {
    await browser.open(address);
    await pause(1200);
    await browser.evaluate(inPage(`page.getElementById("sort-src").click();`));
    await pause(200);
    await browser.evaluate(inPage(`[...page.querySelectorAll("#sort-src-menu [role=menuitemradio]")].find((one) => one.textContent.startsWith("Amazon Buy Box Guard")).click();`));
    await pause(200);
    await browser.evaluate(`document.getElementById("board").style.width = "300px"`);
    await pause(400);
    expect(await browser.evaluate<[number, number[]]>(inPage(`return [page.querySelectorAll(".t-card").length, win.heard];`))).toEqual([2, [300]]);
  } finally { await browser.close(); }
}, 60_000);
