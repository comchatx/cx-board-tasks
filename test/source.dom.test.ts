// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The stand-in DOM lays nothing out and reads every box 0 wide: the page's root is read as a board in sight leaves it.
beforeEach(() => { document.documentElement.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 800, width: 400, height: 800, toJSON: () => ({}) }) as DOMRect; });

const ROOT = process.cwd();
const PAGE = readFileSync(join(ROOT, "page", "inbox.html"), "utf8");
const KIT = readFileSync(join(ROOT, "node_modules", "@comchatx", "cx-board", "kit", "kit.js"), "utf8");
const SCRIPT = /<script>([\s\S]*)<\/script>/.exec(PAGE)![1]!;
const BODY = /<body[^>]*>([\s\S]*?)<script>/.exec(PAGE)![1]!;

// The board as page.dom.test.ts stands it in.
type File = { text: string; modified: number };
type Board = ReturnType<typeof stand>;

/** The board's asks as the frame answers them, over files kept here; `refuse` makes the next asks of a verb fail with a reason. */
function stand(files: Record<string, string>) {
  let clock = 1_000;
  const held = new Map<string, File>(Object.entries(files).map(([file, text]) => [file, { text, modified: clock++ }]));
  const hearing: Record<string, ((value?: unknown) => void)[]> = { files: [], focus: [], context: [], file: [], sent: [] };
  const refuse: Record<string, string[]> = {};
  const fail = (verb: string): void => { const reason = refuse[verb]?.shift(); if (reason !== undefined) throw new Error(reason); };
  const asked: [string, ...unknown[]][] = [];
  const board = {
    context: { theme: "light", locale: "en", width: 400, quote: false },
    on: (name: string, listener: (value?: unknown) => void) => { hearing[name]?.push(listener); },
    open: vi.fn(async (given: { file: string }) => { asked.push(["open", given.file]); return undefined; }),
    list: vi.fn(async () => { asked.push(["list"]); fail("list"); return [...held].map(([file, one]) => ({ file, modified: one.modified, size: one.text.length })); }),
    read: vi.fn(async (file: string) => { asked.push(["read", file]); fail("read"); const one = held.get(file); if (one === undefined) throw new Error("no_file"); return one.text; }),
    write: vi.fn(async (file: string, text: string) => { asked.push(["write", file, text]); fail("write"); const modified = clock++; held.set(file, { text, modified }); return { modified, size: text.length }; }),
    send: vi.fn(async (text: string, given?: { card?: string }) => { asked.push(["send", text, given?.card]); fail("send"); return "sent"; }),
    count: vi.fn(async (n: number, words?: string | null) => { asked.push(["count", n, words]); return undefined; }),
    draft: vi.fn(), show: vi.fn(async (name: string) => { asked.push(["show", name]); return undefined; }),
    // The chat's message box as the board hands it: a field and its control; Enter or the control sends the field's words, which are
    // emptied once the page's send is fulfilled with the same words still there, and stay where it is refused.
    box: vi.fn(({ placeholder, send }: { placeholder: string; send: (text: string) => Promise<unknown> }) => {
      const box = document.createElement("div");
      box.className = "cx-box";
      const field = document.createElement("textarea");
      field.placeholder = placeholder;
      const control = document.createElement("button");
      control.type = "button";
      control.setAttribute("aria-label", "Send");
      const go = (): void => { const words = field.value; if (words.trim() === "") return; void (async () => send(words))().then(() => { if (field.value === words) field.value = ""; }, () => {}); };
      field.addEventListener("keydown", (event) => { if (event.key !== "Enter" || event.shiftKey || event.isComposing) return; event.preventDefault(); go(); });
      control.addEventListener("click", go);
      box.append(field, control);
      return box;
    }),
  };
  const tell = (name: string, value?: unknown): void => { for (const one of hearing[name] ?? []) one(value); };
  return { board, held, refuse, asked, tell, add: (file: string, text: string) => { held.set(file, { text, modified: clock++ }); } };
}

function open(files: Record<string, string>, locale = "en", asks: Record<string, unknown> = {}): Board {
  document.documentElement.dataset["locale"] = locale;
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand(files);
  Object.assign(made.board, asks);
  Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  return made;
}
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

const settle = async (): Promise<void> => { for (let n = 0; n < 20; n += 1) await new Promise((done) => setTimeout(done, 0)); };
const cards = (): string[] => [...document.querySelectorAll<HTMLElement>(".t-card")].map((one) => `${one.querySelector(".entry-title")!.textContent} ${one.querySelector<HTMLTextAreaElement>(".cx-box textarea") === null ? "tells" : "asks"}`);
const cardOf = (file: string): HTMLElement => document.querySelector<HTMLElement>(`.t-card[data-file="${file}"]`)!;
const heard = (): string | null => document.querySelector(".unseen[role=status]")!.textContent;

const GUARD = "@comchatx/cx-featured-offer", SCHEDULE = "@comchatx/cx-schedule";
const SOURCES = `${JSON.stringify({
  [GUARD]: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: { on: "glass", draw: [{ d: "M2.6 4.2h2.1l2.6 11.2h11.6", width: 1.9 }] } },
  [SCHEDULE]: { name: "Scheduled Tasks", nameZh: "定时任务", mark: { draw: [{ d: "M4.4 13.4a7.6 7.6 0 1 1 15.2 0z", rule: "evenodd" }] } },
})}\n`;
const card = (title: string, from?: string, more = ""): string => `---\n${from === undefined ? "" : `from: "${from}"\n`}title: ${title}\n${more}---\nWords.\n`;
const FILES = {
  "bb-1.md": card("Buy Box lost", GUARD, "asks: true\nlevel: 3\n"),
  "bb-2.md": card("Floor price", GUARD),
  "st-1.md": card("Stock counted", SCHEDULE),
  "cx-1.md": card("Storage fees rose"),
  "inbox-sources.json": SOURCES,
};
const press = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>("#sort-src");
const rows = (): string[] => [...document.querySelectorAll<HTMLElement>("#sort-src-menu [role=menuitemradio]")].map((one) => `${one.getAttribute("aria-checked") === "true" ? "✓ " : ""}${one.querySelector(".t-from")!.textContent}${one.querySelector(".t-n")!.textContent}`);
async function choose(name: string): Promise<void> {
  press()!.click();
  await settle();
  [...document.querySelectorAll<HTMLButtonElement>("#sort-src-menu [role=menuitemradio]")].find((one) => one.textContent!.startsWith(name))!.click();
  await settle();
}
const titles = (): string[] => cards().map((one) => one.replace(/ (asks|tells)$/, "")).sort();

it("draws the third press where cards come from two sources or more, lists cx first and each plugin by its name with its count, and none where one source wrote every card", async () => {
  open(FILES);
  await settle();
  expect([press()!.textContent, press()!.getAttribute("aria-label"), press()!.getAttribute("aria-haspopup")]).toEqual(["Source", "Source: All", "menu"]);
  press()!.click();
  await settle();
  expect(rows()).toEqual(["✓ All4", "cx1", "Amazon Buy Box Guard2", "Scheduled Tasks1"]);
  expect(document.querySelectorAll("#sort-src-menu .t-tile svg").length).toBe(3);
  document.body.replaceChildren();
  open({ "bb-1.md": FILES["bb-1.md"], "bb-2.md": FILES["bb-2.md"], "inbox-sources.json": SOURCES });
  await settle();
  expect(press()).toBeNull();
});

it("shows one source's cards while the tab's count, the grouping and the ordering stay the whole Inbox's, and writes nothing of it", async () => {
  const { board } = open(FILES);
  await settle();
  const writes = board.write.mock.calls.length;
  const picks = [...document.querySelectorAll(".t-ctls > .t-sort:not(.t-src) .t-sortbtn")].map((one) => one.getAttribute("aria-label"));
  await choose("Amazon Buy Box Guard");
  expect(titles()).toEqual(["Buy Box lost", "Floor price"]);
  expect([press()!.getAttribute("aria-label"), press()!.querySelector(".t-from")!.textContent, press()!.closest(".t-src")!.classList.contains("t-on")]).toEqual(["Source: Amazon Buy Box Guard", "Amazon Buy Box Guard", true]);
  expect(board.count).toHaveBeenLastCalledWith(4, "1 to answer, 3 to read");
  expect([...document.querySelectorAll(".t-ctls > .t-sort:not(.t-src) .t-sortbtn")].map((one) => one.getAttribute("aria-label"))).toEqual(picks);
  await vi.waitFor(() => expect(heard()).toBe("1 to answer, 1 to read"));
  const clear = document.querySelector<HTMLButtonElement>(".t-clear")!;
  expect([clear.getAttribute("aria-label"), clear.title]).toEqual(["Clear filter", "Clear filter"]);
  clear.click();
  await settle();
  expect([titles(), document.querySelector(".t-clear"), document.activeElement?.id]).toEqual([["Buy Box lost", "Floor price", "Stock counted", "Storage fees rose"], null, "sort-src"]);
  expect(board.write.mock.calls.length).toBe(writes);
});

it("names cx's own cards cx, and a source the file does not hold by its package name", async () => {
  open({ ...FILES, "ex-1.md": card("Restock plan", "@example/planner") });
  await settle();
  await choose("cx");
  expect(titles()).toEqual(["Storage fees rose"]);
  press()!.click();
  await settle();
  expect(rows()).toEqual(["All5", "✓ cx1", "@example/planner1", "Amazon Buy Box Guard2", "Scheduled Tasks1"]);
});

it("where the source in force has none left, says so with its name and offers every card, the keyboard on it, until the seller clears it", async () => {
  open(FILES);
  await settle();
  await choose("Scheduled Tasks");
  cardOf("st-1.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  const left = document.querySelector(".t-left")!;
  expect([left.querySelector(".t-whose")!.textContent, left.querySelector("button")!.textContent, document.activeElement?.textContent]).toEqual(["Nothing to do from Scheduled Tasks", "Show all 3", "Show all 3"]);
  await vi.waitFor(() => expect(heard()).toBe("Marked as done. Nothing to do from Scheduled Tasks"));
  expect(press()!.getAttribute("aria-label")).toBe("Source: Scheduled Tasks");
  left.querySelector<HTMLButtonElement>("button")!.click();
  await settle();
  expect([titles(), document.querySelector(".t-left")]).toEqual([["Buy Box lost", "Floor price", "Storage fees rose"], null]);
});

it("in Chinese, prints 来源： before the source and says none is left against its name", async () => {
  open(FILES, "zh");
  await settle();
  expect(press()!.textContent).toBe("来源");
  await choose("定时任务");
  expect([press()!.querySelector(".t-label")!.textContent, press()!.querySelector(".t-from")!.textContent]).toEqual(["来源：", "定时任务"]);
  cardOf("st-1.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  expect([document.querySelector(".t-left .t-whose")!.textContent, document.querySelector(".t-left button")!.textContent]).toEqual(["定时任务暂无待处理", "查看全部 3 条"]);
});

it("clears the source when the board takes the page out of sight, its root read 0 wide, so it comes back showing every card; a page left in sight keeps it", async () => {
  // The root as laid out: the stand-in DOM lays nothing out, so the test says how wide the board leaves the page.
  let wide = 400;
  document.documentElement.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: wide, bottom: 800, width: wide, height: 800, toJSON: () => ({}) }) as DOMRect;
  open(FILES);
  await settle();
  await choose("Amazon Buy Box Guard");
  await new Promise((done) => setTimeout(done, 1100));
  expect(titles()).toEqual(["Buy Box lost", "Floor price"]);
  wide = 0;
  await new Promise((done) => setTimeout(done, 600));
  expect([titles(), press()!.getAttribute("aria-label")]).toEqual([["Buy Box lost", "Floor price", "Stock counted", "Storage fees rose"], "Source: All"]);
});

it("a card the board brings from another source clears the source and comes forward with the keyboard on it; one of the source in force leaves it", async () => {
  const made = open(FILES);
  await settle();
  await choose("cx");
  made.tell("focus", "bb-1.md");
  await settle();
  expect([titles().length, press()!.getAttribute("aria-label"), document.activeElement?.closest(".t-card")?.getAttribute("data-file")]).toEqual([4, "Source: All", "bb-1.md"]);
  await choose("Amazon Buy Box Guard");
  made.tell("focus", "bb-2.md");
  await settle();
  expect([titles(), press()!.getAttribute("aria-label")]).toEqual([["Buy Box lost", "Floor price"], "Source: Amazon Buy Box Guard"]);
});

it("reads the file of sources again when the board gives it a new time, so a source added since is drawn by its name", async () => {
  const made = open({ ...FILES, "inbox-sources.json": "{}\n" });
  await settle();
  press()!.click();
  await settle();
  expect(rows()).toEqual(["✓ All4", "cx1", "@comchatx/cx-featured-offer2", "@comchatx/cx-schedule1"]);
  made.add("inbox-sources.json", SOURCES);
  made.tell("files");
  await settle();
  press()!.click();
  await settle();
  if (rows().length === 0) { press()!.click(); await settle(); }
  expect(rows()).toEqual(["✓ All4", "cx1", "Amazon Buy Box Guard2", "Scheduled Tasks1"]);
});

it("on the organisation's Inbox, a card a member moved there is shown under where it came from", async () => {
  open({ ...FILES, "bb-1.md": card("Buy Box lost", GUARD, "addedBy: \"p-ann\"\n") }, "en", { context: { theme: "light", locale: "en", width: 400, quote: false, board: "organization", person: "p-bob", people: [{ person: "p-ann", name: "Ann", letter: "A" }, { person: "p-bob", name: "Bob", letter: "B" }], organization: { letter: "O" } } });
  await settle();
  await choose("Amazon Buy Box Guard");
  expect(titles()).toEqual(["Buy Box lost", "Floor price"]);
});

it("names a plugin whose first card comes with the Inbox's first file of sources, the page standing open", async () => {
  const made = open({ "cx-1.md": card("Storage fees rose") });
  await settle();
  made.add("bb-1.md", card("Buy Box lost", GUARD));
  made.add("inbox-sources.json", SOURCES);
  made.tell("files");
  await settle();
  press()!.click();
  await settle();
  expect(rows()).toEqual(["✓ All2", "cx1", "Amazon Buy Box Guard1"]);
});
