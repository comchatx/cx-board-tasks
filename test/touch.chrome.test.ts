import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

// A press held by a finger, a pen or a mouse while a card read late would come above the card under it: the press lands on the card it
// was put down on, with the browser's own input, not events made by a script.
const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const card = (n: number): string => `---\ntitle: Card ${String(n).padStart(2, "0")}\n---\nWords.\n`;
/** Fifty-one cards, n0 the newest; n0's read answers only when the test lets it go, and every write is kept in order. */
const BRIDGE = `<script>
(() => {
  const files = new Map(Array.from({ length: 51 }, (_, n) => ["n" + n + ".md", ${JSON.stringify(card(0))}.replace("00", String(n).padStart(2, "0"))]));
  let let0; const late = new Promise((done) => { let0 = done; });
  window.letN0 = () => let0();
  window.wrote = [];
  window.cxBoard = {
    context: { theme: "light", locale: "en", width: 400, quote: false },
    on: () => {},
    list: async () => [...files].map(([file, text]) => ({ file, modified: 10000 - Number(file.slice(1, -3)), size: text.length })),
    read: async (file) => { if (file === "n0.md") await late; return files.get(file); },
    write: async (file, text) => { window.wrote.push(file); files.set(file, text); return { modified: 20000 + window.wrote.length, size: text.length }; },
    send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
    box: () => document.createElement("div"),
  };
  document.documentElement.dataset.locale = "en";
})();
</script>`;
const kit = `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const html = pageWithParts().replace('<body class="kit">', `<body class="kit">${BRIDGE}${kit}`);
  server = createServer((_, response) => { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

for (const kind of ["touch", "pen", "mouse"] as const) {
  it.skipIf(at === undefined)(`lands a ${kind}'s 完成 on the card it was put down on while a card read late would come above it, which comes once the list is still`, async () => {
    const browser = await chrome(at!, 400, 900);
    try {
      await browser.open(address);
      await pause(1200);
      const point = await browser.evaluate<{ x: number; y: number; top: string }>(`(() => { const b = document.querySelector('.t-card[data-file="n1.md"] .t-mark:not(.t-copy)').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, top: document.querySelector(".t-card").dataset.file }; })()`);
      await browser.down(kind, point.x, point.y);
      await browser.evaluate("window.letN0()");
      await pause(300);
      const whileDown = await browser.evaluate<string>(`document.querySelector(".t-card").dataset.file`);
      await browser.up(kind, point.x, point.y);
      await pause(150);
      const wrote = await browser.evaluate<string[]>("window.wrote");
      // n1 is written and gone; n0 waits for the list to be still.
      const soon = await browser.evaluate<string>(`document.querySelector(".t-card").dataset.file`);
      await pause(900);
      const after = await browser.evaluate<string>(`document.querySelector(".t-card").dataset.file`);
      // A mouse left resting on the list still holds it, until it leaves.
      if (kind === "mouse") { await browser.evaluate(`document.getElementById("page").dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }))`); await pause(200); }
      const later = await browser.evaluate<string>(`document.querySelector(".t-card").dataset.file`);
      expect([point.top, whileDown, wrote, soon, after, later]).toEqual(["n1.md", "n1.md", ["n1.md"], "n2.md", kind === "mouse" ? "n2.md" : "n0.md", "n0.md"]);
    } finally { await browser.close(); }
  }, 60_000);
}
