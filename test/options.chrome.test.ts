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
const card = (n: number, lines = false): string => `---\ntitle: Pick a supplier\nlevel: 2\nquestions: ${JSON.stringify(JSON.stringify({ form: "comchatx.options/1", questions: [{ words: "Which supplier?", options: NAMES.slice(0, n).map((name) => ({ name, ...(lines ? { line: "Seven days by sea, then two by road; the price holds until the end of the month" } : {}) })) }] }))}\n---\nWho ships it?\n`;

/** The page as the board hands it: the theme's values, a bridge over one card file, then the kit. */
function page(n: number, locale: string, theme: "light" | "dark", lines: boolean): string {
  const values = Object.entries(THEME[theme]).map(([name, value]) => `${name}: ${value};`).join(" ");
  const bridge = `<script>
(() => {
  const files = new Map([["q.md", ${JSON.stringify(card(n, lines))}]]);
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
    const body = page(Number(url.searchParams.get("n") ?? "2"), url.searchParams.get("lang") ?? "en", url.searchParams.get("theme") === "dark" ? "dark" : "light", url.searchParams.has("lines"));
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
/** The options as drawn: how many stand and how many wait, the row under them, the card's height, whether the box scrolls, and which are chosen. */
const read = `(() => {
  const card = document.querySelector(".t-card"), box = card.querySelector(".kit-options"), rows = [...box.children], key = card.querySelector(".t-rest");
  return { shown: rows.filter((one) => one.offsetHeight > 0).length, of: rows.length, says: key?.textContent ?? null, open: key?.getAttribute("aria-expanded") ?? null, card: Math.round(card.getBoundingClientRect().height),
    scrolls: box.scrollHeight > box.clientHeight + 1, chosen: rows.map((one, at) => (one.querySelector("input:checked") && one.offsetHeight > 0 ? at : -1)).filter((at) => at >= 0), at: rows.findIndex((one) => one.contains(document.activeElement)) };
})()`;
type Seen = { shown: number; of: number; says: string | null; open: string | null; card: number; scrolls: boolean; chosen: number[]; at: number };

for (const width of [384, 288]) {
  it.skipIf(at === undefined)(`shows the options that fit whole and says how many wait, opens them in place and folds them again with the chosen one left out, at ${String(width)} px`, async () => {
    const browser = await chrome(at!, width, 1200);
    const press = async (selector: string): Promise<void> => {
      const where = await browser.evaluate<{ x: number; y: number }>(`(() => { const one = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: one.left + 24, y: one.top + one.height / 2 }; })()`);
      await browser.press(where.x, where.y);
      await pause(300);
    };
    try {
      await browser.open(`${address}?n=2&lang=zh`);
      await pause(800);
      const two = await browser.evaluate<Seen>(read);
      expect(two).toMatchObject({ shown: 3, says: null, scrolls: false });
      await browser.open(`${address}?n=5&lang=zh`);
      await pause(800);
      const shut = await browser.evaluate<Seen>(read);
      expect(shut).toMatchObject({ of: 6, says: `查看其余 ${6 - shut.shown} 项`, open: "false", card: two.card, scrolls: false });
      expect(shut.shown).toBeGreaterThan(0);
      await press(".t-rest");
      const open = await browser.evaluate<Seen>(read);
      expect(open).toMatchObject({ shown: 6, says: "收起", open: "true", at: shut.shown, scrolls: false });
      expect(open.card).toBeGreaterThan(shut.card);
      // The kit draws the question anew at a choice: the options stay open, and folded the chosen one stays in sight.
      await press(".t-card .kit-option:nth-child(5)");
      expect(await browser.evaluate<Seen>(read)).toMatchObject({ shown: 6, chosen: [4] });
      await press(".t-rest");
      const folded = await browser.evaluate<Seen>(read);
      expect(folded).toMatchObject({ chosen: [4], open: "false", card: two.card });
      expect(folded.shown).toBeLessThan(6);
    } finally { await browser.close(); }
  }, 60_000);
}

for (const width of [384, 390, 769]) {
  it.skipIf(at === undefined)(`shows three options or fewer whole on a card that grows to hold them, and folds four, at ${String(width)} px`, async () => {
    const browser = await chrome(at!, width, 1200);
    const seen = async (n: number, lines: string): Promise<Seen> => { await browser.open(`${address}?n=${String(n)}&lang=zh${lines}`); await pause(800); return browser.evaluate<Seen>(read); };
    try {
      const short = await seen(1, "");
      for (const n of [2, 3]) {
        const whole = await seen(n, "&lines");
        expect(whole).toMatchObject({ shown: n + 1, of: n + 1, says: null, scrolls: false });
        expect(whole.card).toBeGreaterThan(short.card);
      }
      console.log(`HEIGHTS ${String(width)}: fixed ${String(short.card)}, three plain ${String((await seen(3, "")).card)}, three with a line ${String((await seen(3, "&lines")).card)}`);
      const four = await seen(4, "&lines");
      expect(four).toMatchObject({ of: 5, says: `查看其余 ${String(5 - four.shown)} 项`, card: short.card, scrolls: false });
    } finally { await browser.close(); }
  }, 60_000);
}
