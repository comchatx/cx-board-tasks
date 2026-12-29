import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { chrome, chromeAt } from "./chrome.js";
import { pageWithParts } from "./parts.js";

const at = chromeAt();
const ROOT = join(import.meta.dirname, "..");
const KIT = join(ROOT, "node_modules", "@comchatx", "cx-board", "kit");
/** The dark theme's ground, as the board hands a page its values on `:root`. */
const GROUND = [24, 27, 25] as const;

/** A tab with no card: the page is shorter than its frame. */
const bridge = `<script>
(() => {
  document.documentElement.dataset.theme = "dark";
  window.cxBoard = {
    context: { theme: "dark", locale: "en", width: 400, quote: false },
    on: () => {},
    list: async () => [],
    read: async () => { throw new Error("missing"); },
    write: async (file, text) => ({ modified: 5000, size: text.length }),
    send: async () => "sent", count: async () => undefined, show: async () => undefined, draft: async () => undefined, markdown: async () => { throw new Error("none"); },
    box: () => document.createElement("div"),
  };
})();
</script>`;
const head = `<style>:root { --ground: rgb(${GROUND.join(", ")}); --ink: rgb(230, 230, 225); }</style><style>${readFileSync(join(KIT, "kit.css"), "utf8")}</style><script>${readFileSync(join(KIT, "kit.js"), "utf8")}</script>`;

let server: Server;
let address = "";
beforeAll(async () => {
  const page = pageWithParts().replace("</head>", `${head}</head>`).replace('<body class="kit">', `<body class="kit">${bridge}`);
  server = createServer((_request, response) => { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const where = server.address();
  address = typeof where === "object" && where !== null ? `http://127.0.0.1:${String(where.port)}/` : "";
});
afterAll(async () => { await new Promise((done) => server.close(done)); });

it.skipIf(at === undefined)("the board's ground reaches the foot of the frame under a short page, in the dark theme", async () => {
  const browser = await chrome(at!, 400, 900);
  try {
    await browser.open(address);
    await new Promise((done) => setTimeout(done, 800));
    const tall = await browser.evaluate<number>(`document.body.getBoundingClientRect().height`);
    expect([tall < 800, await browser.colour(200, 890)]).toEqual([true, [...GROUND]]);
  } finally { await browser.close(); }
}, 60_000);
