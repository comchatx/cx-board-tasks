import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
const ASK = (title: string) => `---\ntitle: ${title}\nasks: true\n---\n\nIt sells 6 a day.\n`;

/**
 * The board around the page: the chat's message box in the window, the 收件箱 page in a frame under it. The page's send answers `sent`,
 * or, where the window says `drafting`, does as the app does with words that cannot go now: puts them in the message box, the keyboard
 * there, and answers `drafted`.
 */
const bridge = `<script>
(() => {
  const files = new Map([["b.md", ${JSON.stringify(ASK("Restock the blue kettle?"))}], ["c.md", ${JSON.stringify(ASK("Reprice the red kettle?"))}]]);
  const stamps = new Map([["b.md", 2000], ["c.md", 1000]]);
  window.sends = [];
  window.cxBoard = {
    context: { theme: "light", locale: "en", width: 400, quote: false },
    on: () => {},
    list: async () => [...files].map(([file, text]) => ({ file, modified: stamps.get(file), size: text.length })),
    read: async (file) => files.get(file),
    write: async (file, text) => { files.set(file, text); stamps.set(file, stamps.get(file) + 10); return { modified: stamps.get(file), size: text.length }; },
    send: async (text, given) => {
      window.sends.push(given?.card);
      if (!parent.drafting) return "sent";
      const box = parent.document.getElementById("box");
      box.value = text;
      box.focus();
      return "drafted";
    },
    count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
    // The chat's message box as the board hands a card: a field and its control, which sends the field's words by the page's \`send\`.
    box: ({ placeholder, send }) => {
      const box = document.createElement("div");
      box.className = "cx-box";
      const field = document.createElement("textarea");
      field.placeholder = placeholder;
      const control = document.createElement("button");
      control.type = "button";
      control.setAttribute("aria-label", "Send");
      control.textContent = "Send";
      control.addEventListener("click", () => { const words = field.value; if (words.trim() !== "") void (async () => send(words))().then(() => { if (field.value === words) field.value = ""; }, () => {}); });
      box.append(field, control);
      return box;
    },
  };
})();
</script>`;
const kit = `<style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;
const OUTER = `<!doctype html><html><body style="margin:0"><textarea id="box" aria-label="Message"></textarea><iframe id="board" src="/page" style="display:block;width:400px;height:700px;border:0"></iframe></body></html>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const page = pageWithParts().replace('<body class="kit">', `<body class="kit">${bridge}${kit}`);
  server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(request.url === "/page" ? page : OUTER);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
/** The answer typed on the first card that waits and its 提交 pressed, by the pointer, as the browser's own input. */
async function answer(browser: Awaited<ReturnType<typeof chrome>>, drafting: boolean): Promise<void> {
  const point = await browser.evaluate<{ x: number; y: number }>(`(() => {
    window.drafting = ${String(drafting)};
    const page = document.getElementById("board").contentDocument, frame = document.getElementById("board").getBoundingClientRect();
    const card = page.querySelector('.t-card[data-file="b.md"]');
    card.querySelector(".cx-box textarea").value = "Twenty";
    const press = card.querySelector(".cx-box button").getBoundingClientRect();
    return { x: frame.left + press.left + press.width / 2, y: frame.top + press.top + press.height / 2 };
  })()`);
  await browser.press(point.x, point.y);
  await pause(600);
}
/** Where the keyboard is: the window's message box, or the card it is on in the page. */
const keyboard = `(() => {
  if (document.activeElement?.id === "box") return "box";
  const page = document.getElementById("board").contentDocument;
  return document.activeElement?.id === "board" ? "page " + (page.activeElement?.closest("[data-file]")?.dataset.file ?? page.activeElement?.tagName) : document.activeElement?.tagName;
})()`;

for (const drafting of [true, false]) {
  it.skipIf(at === undefined)(drafting
    ? "leaves the keyboard in the chat's message box after an answer the app put there, the card still waiting"
    : "moves the keyboard to the next card that waits after an answer that went", async () => {
    const browser = await chrome(at!, 400, 800);
    try {
      await browser.open(address);
      await pause(1200);
      await answer(browser, drafting);
      expect(await browser.evaluate<string>(keyboard)).toBe(drafting ? "box" : "page c.md");
      const waiting = await browser.evaluate<string[]>(`[...document.getElementById("board").contentDocument.querySelectorAll(".t-card")].map((one) => one.dataset.file)`);
      expect(waiting).toEqual(drafting ? ["b.md", "c.md"] : ["c.md"]);
    } finally { await browser.close(); }
  }, 60_000);
}
