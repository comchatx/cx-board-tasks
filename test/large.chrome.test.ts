import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const GUARD = "@comchatx/cx-featured-offer";
const card = (title: string, from?: string): string => `---\n${from === undefined ? "" : `from: "${from}"\n`}title: ${title}\n---\nWords.\n`;

/** The board's asks over four cards from two sources, and the file of sources. */
const bridge = (locale: "zh" | "en"): string => `<script>
(() => {
  const files = new Map([["a.md", ${JSON.stringify(card("Buy Box lost", GUARD))}], ["b.md", ${JSON.stringify(card("Floor price", GUARD))}],
    ["c.md", ${JSON.stringify(card("Storage fees rose"))}], ["d.md", ${JSON.stringify(card("Stock counted"))}],
    ["inbox-sources.json", ${JSON.stringify(JSON.stringify({ [GUARD]: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", pi: true } }))}]]);
  window.cxBoard = {
    context: { theme: "light", locale: "${locale}", width: 384, quote: false },
    on: () => {},
    list: async () => [...files].map(([file, text], k) => ({ file, modified: 1000 + k, size: text.length })),
    read: async (file) => files.get(file),
    write: async (file, text) => { files.set(file, text); return { modified: 5000, size: text.length }; },
    send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
    box: () => document.createElement("div"),
  };
  document.documentElement.dataset.locale = "${locale}";
  // What the page heard: each resize and the width it gave.
  window.heard = [];
  addEventListener("resize", () => { window.heard.push(innerWidth); });
})();
</script>`;
const kit = `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
/** main's scales (theme.css), in rem, so the board's large text (its root at 32 px) sizes them as it sizes main's. */
const SCALE = "--size-caption: 0.75rem; --size-small: 0.8125rem; --size-body: 0.9375rem; --size-lead: 1.0625rem; --size-title: 1.25rem; --leading-body: 1.65; --leading-small: 1.5; --leading-tight: 1.3; --weight-regular: 400; --weight-strong: 600; --space-1: 0.125rem; --space-2: 0.25rem; --space-3: 0.375rem; --space-4: 0.5rem; --space-5: 0.75rem; --space-6: 1rem; --space-7: 1.5rem; --space-8: 2rem; --space-9: 3rem; --radius-small: 4px; --radius: 6px; --radius-large: 12px;";
// The board's frame as main draws it: a page that has drawn and is out of sight is taken out of layout (src/web/site/app.css,
// `.board-body > .board-frame > .frame-stage > .frame-page.drawn[hidden] { display: none; }`), and shown again by dropping `hidden`.
const OUTER = `<!doctype html><html><head><style>.frame-page { display: block; width: 384px; height: 860px; border: 0; } .frame-page.drawn[hidden] { display: none; }</style></head>
<body style="margin:0"><iframe id="board" class="frame-page drawn" src="/page"></iframe></body></html>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const html = pageWithParts();
  // The stills may be drawn in main's look: `RIG_THEME` names a copy of main's theme.css.
  const look = process.env["RIG_THEME"] ? `<style>${readFileSync(process.env["RIG_THEME"], "utf8")}</style>` : "";
  const page = (locale: "zh" | "en") => html.replace("</head>", `${look}<style>:root { font-size: 32px; ${SCALE} }</style></head>`).replace('<body class="kit">', `<body class="kit">${bridge(locale)}${kit}`);
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(request.url === "/page?zh" ? page("zh") : request.url === "/page?en" ? page("en") : OUTER.replace('src="/page"', `src="/page?${request.url === "/?en" ? "en" : "zh"}"`));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const inPage = (body: string): string => `(() => { const page = document.getElementById("board").contentDocument, win = document.getElementById("board").contentWindow; ${body} })()`;

for (const locale of ["zh", "en"] as const) {
  it.skipIf(at === undefined)(`with large text on the narrowest board (${locale}), a chosen source's key takes a row of its own, its tile and name on a second line in sight, and its list stands inside the page`, async () => {
    const browser = await chrome(at!, 384, 900);
    try {
      await browser.open(`${address}?${locale}`);
      await pause(1200);
      await browser.evaluate(inPage(`page.getElementById("sort-src").click();`));
      await pause(200);
      await browser.evaluate(inPage(`[...page.querySelectorAll("#sort-src-menu [role=menuitemradio]")].find((one) => /Buy Box/.test(one.textContent)).click();`));
      await pause(300);
      await browser.evaluate(inPage(`page.getElementById("sort-src").click();`));
      await pause(300);
      const seen = await browser.evaluate<{ name: number; below: boolean; two: boolean; line: boolean; left: number; right: number; width: number }>(inPage(`
        const name = page.querySelector("#sort-src .t-from").getBoundingClientRect(), list = page.getElementById("sort-src-menu").getBoundingClientRect();
        return { name: Math.round(name.width), below: page.querySelector(".t-src").classList.contains("t-below"), two: page.querySelector(".t-src").classList.contains("t-two"),
        line: Math.abs(page.querySelector("#sort-src .t-tile").getBoundingClientRect().top - page.querySelector("#sort-src .t-from").getBoundingClientRect().top) < 12 && page.querySelector("#sort-src .t-tile").getBoundingClientRect().top > page.querySelector("#sort-src .t-label").getBoundingClientRect().bottom - 2, left: Math.round(list.left), right: Math.round(list.right), width: win.innerWidth };`));
      expect([seen.name > 96, seen.below, seen.two, seen.line, seen.left >= 0, seen.right <= seen.width], JSON.stringify(seen)).toEqual([true, true, true, true, true, true]);
      if (process.env["RIG_STILLS"]) writeFileSync(join(process.env["RIG_STILLS"], `large-${locale}-384.png`), await browser.shot());
    } finally { await browser.close(); }
  }, 60_000);
}
