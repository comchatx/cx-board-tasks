import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const CARD = "---\ntitle: \"The blue kettle is in stock at $24.10.\"\n---\n\nStock covers a week. [See it](/elsewhere)\n";

/**
 * The board around the page, in a frame drawn as the platform draws a board's: the card's words drawn as the chat draws an answer's, a
 * link opening its page in a new tab. `opened` holds each card the page asks the board to open; `heard` the page's listeners.
 */
const bridge = `<script>
(() => {
  window.opened = [];
  window.heard = {};
  window.cxBoard = {
    context: { theme: "light", locale: "en", width: 400, quote: false },
    on: (name, listener) => { (window.heard[name] ??= []).push(listener); },
    list: async () => [{ file: "a.md", modified: 1000, size: ${String(CARD.length)} }],
    read: async () => ${JSON.stringify(CARD)},
    write: async () => ({ modified: 1010, size: 1 }),
    open: async (given) => { window.opened.push(given); },
    markdown: async (text) => "<p>" + text.trim().replace(/\\[([^\\]]*)\\]\\(([^)]*)\\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>') + "</p>",
    count: async () => undefined, show: async () => undefined, draft: async () => undefined, send: async () => "sent",
  };
})();
</script>`;
const kit = `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads";
const OUTER = `<!doctype html><html><body style="margin:0"><iframe id="board" src="/page" sandbox="${SANDBOX}" style="display:block;width:400px;height:600px;border:0"></iframe></body></html>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const page = pageWithParts().replace('<body class="kit">', `<body class="kit">${bridge}${kit}`);
  server = createServer((request, response) => {
    const body = request.url === "/page" ? page : request.url?.startsWith("/elsewhere") ? "<!doctype html><title>Elsewhere</title>" : OUTER;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
type Browser = Awaited<ReturnType<typeof chrome>>;

/** The card's link given its own address, and where it is drawn in the window; none until the page draws it. */
const link = (browser: Browser, n: number) => browser.evaluate<{ x: number; y: number } | null>(`(() => {
  const frame = document.getElementById("board"), page = frame.contentDocument, box = frame.getBoundingClientRect();
  const link = page.querySelector('[data-file="a.md"] a, .t-page a');
  if (!link) return null;
  link.setAttribute("href", "/elsewhere?n=${String(n)}");
  const at = link.getBoundingClientRect();
  return { x: box.left + at.left + Math.min(at.width / 2, 10), y: box.top + at.top + at.height / 2 };
})()`);
async function drawn(browser: Browser, n: number): Promise<{ x: number; y: number }> {
  for (let tries = 0; tries < 80; tries++) { const point = await link(browser, n); if (point !== null) return point; await pause(50); }
  throw new Error("no link drawn");
}
async function opens(browser: Browser, n: number): Promise<boolean> {
  for (let tries = 0; tries < 80; tries++) { if ((await browser.pages()).includes(`${address}elsewhere?n=${String(n)}`)) return true; await pause(50); }
  return false;
}
/** What the page shows after a press: the cards the board was asked to open, and whether the list's card and the whole card are drawn. */
const after = (browser: Browser) => browser.evaluate<[number, boolean, boolean]>(`(() => {
  const page = document.getElementById("board").contentDocument;
  return [document.getElementById("board").contentWindow.opened.length, page.querySelector('.entry.t-card[data-file="a.md"]') !== null, page.querySelector(".t-page") !== null];
})()`);

it.skipIf(at === undefined)("opens a link in a card's words on a new tab, pressed with the pointer and with the keyboard, and leaves the card as it was", async () => {
  const browser = await chrome(at!, 400, 600);
  try {
    await browser.open(address);
    // On the list: a closed card.
    let point = await drawn(browser, 1);
    await browser.press(point.x, point.y);
    expect(await opens(browser, 1)).toBe(true);
    expect(await after(browser)).toEqual([0, true, false]);
    await drawn(browser, 2);
    await browser.evaluate(`document.getElementById("board").contentDocument.querySelector('[data-file="a.md"] a').focus()`);
    await browser.key("Enter");
    expect(await opens(browser, 2)).toBe(true);
    expect(await after(browser)).toEqual([0, true, false]);
    // The whole card, on a tab of its own.
    await browser.evaluate(`(() => { const page = document.getElementById("board").contentWindow; for (const listener of page.heard.file ?? []) listener({ file: "a.md", modified: 1000, text: ${JSON.stringify(CARD)} }); })()`);
    for (let tries = 0; tries < 80 && !(await after(browser))[2]; tries++) await pause(50);
    point = await drawn(browser, 3);
    await browser.press(point.x, point.y);
    expect(await opens(browser, 3)).toBe(true);
    expect((await after(browser))[2]).toBe(true);
    await drawn(browser, 4);
    await browser.evaluate(`document.getElementById("board").contentDocument.querySelector(".t-page a").focus()`);
    await browser.key("Enter");
    expect(await opens(browser, 4)).toBe(true);
    expect([(await after(browser))[0], (await after(browser))[2]]).toEqual([0, true]);
  } finally {
    await browser.close();
  }
}, 30_000);
