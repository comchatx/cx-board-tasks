import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
/** The theme's values the board hands every page (`theme.json`, the platform's `theme.css` as cx-schedule's rig copied it). */
const THEME = JSON.parse(readFileSync(join(import.meta.dirname, "theme.json"), "utf8")) as Record<"light" | "dark", Record<string, string>>;
const NAMES = ["Yiwu A, 7 days", "Ningbo B, 10 days", "Shenzhen C, 12 days", "Xiamen D, 14 days", "Qingdao E, 21 days"];
/** A card that asks one question with `n` options. */
const card = (n: number): string => `---\ntitle: Pick a supplier\nlevel: 2\nquestions: ${JSON.stringify(JSON.stringify({ form: "comchatx.options/1", questions: [{ words: "Which supplier?", options: NAMES.slice(0, n).map((name) => ({ name })) }] }))}\n---\nWho ships it?\n`;

/** The page as the board hands it: the theme's values, a bridge over one card file, then the kit. */
function page(n: number, locale: string, theme: "light" | "dark"): string {
  const values = Object.entries(THEME[theme]).map(([name, value]) => `${name}: ${value};`).join(" ");
  const bridge = `<script>
(() => {
  const files = new Map([["q.md", ${JSON.stringify(card(n))}]]);
  window.cxBoard = {
    context: { theme: ${JSON.stringify(theme)}, locale: ${JSON.stringify(locale)}, width: 384, quote: false },
    on: () => {},
    list: async () => [...files].map(([file, text]) => ({ file, modified: 1000, size: text.length })),
    read: async (file) => files.get(file), write: async () => ({ modified: 1001, size: 0 }), send: async () => "sent",
    count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
  };
})();
</script>`;
  const head = `<script>document.documentElement.dataset.theme = ${JSON.stringify(theme)}; document.documentElement.dataset.locale = ${JSON.stringify(locale)};</script><style>:root { ${values} }</style>${bridge}`
    + `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
  return readFileSync(join(ROOT, "page", "inbox.html"), "utf8").replace('<body class="kit">', `<body class="kit">${head}`);
}

let server: Server;
let address = "";
beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://options.invalid");
    const body = page(Number(url.searchParams.get("n") ?? "2"), url.searchParams.get("lang") ?? "en", url.searchParams.get("theme") === "dark" ? "dark" : "light");
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
/** The options box as drawn: its height, whether it fades, the card's height, and how far under the box's foot the nearest option's foot lies. */
const read = `(() => {
  const box = document.querySelector(".t-card .kit-options"), card = document.querySelector(".t-card");
  const foot = box.getBoundingClientRect().bottom;
  const ends = [...box.children].map((one) => one.getBoundingClientRect().bottom);
  return { more: box.classList.contains("t-cut"), card: Math.round(card.getBoundingClientRect().height), whole: Math.min(...ends.map((end) => Math.abs(end - foot))) < 1, scrolls: box.scrollHeight > box.clientHeight + 1 };
})()`;

for (const width of [384, 288]) {
  it.skipIf(at === undefined)(`fades the options box's foot only while more options lie under it, the box stopping at a whole option, the card's height kept, at ${String(width)} px`, async () => {
    const browser = await chrome(at!, width, 800);
    try {
      const seen: Record<number, unknown> = {};
      for (const n of [2, 3, 5]) {
        await browser.open(`${address}?n=${String(n)}`);
        await pause(800);
        seen[n] = await browser.evaluate(read);
      }
      // Five options are more than a card that asks holds at either width; two fit.
      expect(seen[5]).toEqual({ more: true, card: (seen[2] as { card: number }).card, whole: true, scrolls: true });
      expect(seen[2]).toMatchObject({ more: false, scrolls: false });
      // An option chosen by the pointer: the kit draws the question anew, and its new box stops and fades as the one before did.
      const first = await browser.evaluate<{ x: number; y: number }>(`(() => { const one = document.querySelector(".t-card .kit-options .kit-option").getBoundingClientRect(); return { x: one.left + 24, y: one.top + one.height / 2 }; })()`);
      await browser.press(first.x, first.y);
      await pause(300);
      expect(await browser.evaluate<boolean>(`document.querySelector(".t-card .kit-options input").checked`)).toBe(true);
      expect(await browser.evaluate(read)).toEqual(seen[5]);
      // Scrolled to its end, the box no longer fades.
      await browser.evaluate(`(() => { const box = document.querySelector(".t-card .kit-options"); box.scrollTop = box.scrollHeight; box.dispatchEvent(new Event("scroll")); return 1; })()`);
      await pause(200);
      expect(await browser.evaluate<boolean>(`document.querySelector(".t-card .kit-options").classList.contains("t-cut")`)).toBe(false);
    } finally { await browser.close(); }
  }, 60_000);
}
