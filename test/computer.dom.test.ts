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

// A card the board hands in its context (`context.cards`): no file of the tab.
type Told = { id: string; count: number; files: string[]; keys?: unknown[]; level?: number; ended?: unknown; since?: number };
const MARK = { on: "plate", draw: [{ d: "M6 8h12v8H6z" }] };
const told = ({ id, count, files, keys = [GROW, ASK], level = 2, ended, since = Date.now() - 60_000 }: Told) => ({
  id, count, since, asks: true, level, files,
  source: { name: { zh: "来源甲", en: "Source A" }, mark: MARK },
  title: { zh: `${count} 个文件要你看`, en: `${count} files need a look` },
  body: { zh: "卡上的一句话。", en: "The card's one sentence." },
  keys, ...(ended === undefined ? {} : { ended }),
});
const GROW = { name: "settings", place: "place", word: { zh: "去设置", en: "Go to Settings" } };
const ASK = { name: "draft", text: { zh: "请删除文件“a.csv”。", en: "Delete the file “a.csv”." }, word: { zh: "让 cx 做", en: "Ask cx" } };
const ID = "computer:no_room:1765900000000";
const ONE = told({ id: ID, count: 3, files: ["reports/a.csv", "reports/b.csv", "c.csv"] });
const FILE = `---\ntitle: Restock the blue kettle?\nasks: true\n---\nWords.\n`;

/** The page with the board's context holding `cards`, and the asks a board that hands cards has. */
function given(cards: unknown[] | undefined, locale = "en", files: Record<string, string> = { "q.md": FILE }): Board {
  return open(files, locale, {
    context: { theme: "light", locale, width: 400, quote: true, ...(cards === undefined ? {} : { cards }) },
    settings: vi.fn(async () => undefined), away: vi.fn(async () => undefined),
  });
}
const computer = (): HTMLElement | null => document.querySelector<HTMLElement>(`.t-card[data-file="${ID}"]`);
const keys = (): string[] => [...computer()!.querySelectorAll<HTMLButtonElement>(".t-keys button")].map((one) => `${one.textContent}${one.classList.contains("primary") ? " (main)" : ""}`);
const tell = (made: Board, cards: unknown[]): void => { const board = made.board as { context: object }; board.context = { ...board.context, cards }; made.tell("context"); };

it("draws the card the board hands among the cards to answer, at its level, its first file and how many more, its words and its keys in the reader's language, the main key first, and counts it", async () => {
  const made = given([ONE]);
  await settle();
  expect(cards().sort()).toEqual(["3 files need a look tells", "Restock the blue kettle? asks"]);
  const card = computer()!;
  expect(card.classList.contains("t-asks")).toBe(true);
  expect(card.querySelector(".t-level")!.getAttribute("aria-label")).toBe("Urgency: urgent");
  expect([...card.querySelectorAll<HTMLElement>(".t-files .file-ref")].map((one) => [one.textContent, one.dataset["cxFile"]])).toEqual([["a.csv", "reports/a.csv"]]);
  expect(card.querySelector(".t-files .t-rest")!.textContent).toBe("and 2 more");
  expect(card.querySelector(".t-words")!.textContent).toContain("The card's one sentence.");
  expect(keys()).toEqual(["Go to Settings (main)", "Ask cx"]);
  expect(card.querySelector(".t-mark[aria-label^='Dismiss']")).not.toBeNull();
  expect(made.asked.filter(([verb]) => verb === "count").at(-1)![1]).toBe(2);
  document.body.replaceChildren();
  given([ONE], "zh");
  await settle();
  expect([computer()!.querySelector(".entry-title")!.textContent, computer()!.querySelector(".t-files .t-rest")!.textContent, keys()]).toEqual(["3 个文件要你看", "等 3 个", ["去设置 (main)", "让 cx 做"]]);
});

it("draws a key only where the card carries it, and on a board that hands no cards the Inbox is as it was", async () => {
  given([told({ id: ID, count: 1, files: ["a.csv"], keys: [ASK] })]);
  await settle();
  expect(keys()).toEqual(["Ask cx"]);
  expect(computer()!.querySelector(".t-files .t-rest")).toBeNull();
  document.body.replaceChildren();
  given([told({ id: ID, count: 1, files: ["a.csv"], keys: [] })]);
  await settle();
  expect(computer()!.querySelector(".t-keys")).toBeNull();
  document.body.replaceChildren();
  const made = given(undefined);
  await settle();
  expect(cards()).toEqual(["Restock the blue kettle? asks"]);
  expect(made.asked.filter(([verb]) => verb === "count").at(-1)![1]).toBe(1);
});

it("opens the place of Settings a key names, and puts a key's words in the message box, in the reader's language", async () => {
  const made = given([ONE], "zh");
  await settle();
  const [grow, ask] = [...computer()!.querySelectorAll<HTMLButtonElement>(".t-keys button")];
  grow!.click();
  ask!.click();
  await settle();
  expect((made.board as unknown as { settings: ReturnType<typeof vi.fn> }).settings.mock.calls).toEqual([["place"]]);
  expect(made.board.draft.mock.calls).toEqual([["请删除文件“a.csv”。"]]);
});

it("keeps a card opened by its id and the count it spoke of in inbox-opened.json: more files make it unread again, fewer keep it read", async () => {
  const made = given([ONE]);
  await settle();
  expect(computer()!.classList.contains("t-new")).toBe(true);
  computer()!.querySelector<HTMLButtonElement>(".t-name")!.click();
  await settle();
  expect(computer()!.classList.contains("t-new")).toBe(false);
  expect(JSON.parse(made.held.get("inbox-opened.json")!.text)).toMatchObject({ [ID]: 3 });
  tell(made, [told({ id: ID, count: 2, files: ["reports/a.csv", "c.csv"] })]);
  await settle();
  expect(computer()!.classList.contains("t-new")).toBe(false);
  tell(made, [told({ id: ID, count: 4, files: ["reports/a.csv", "c.csv", "d.csv", "e.csv"] })]);
  await settle();
  expect(computer()!.classList.contains("t-new")).toBe(true);
});

it("hides a card at × only while the ask is on its way, then draws what the board hands: three seen, two kept, a third back is drawn; refused, it stands again", async () => {
  const made = given([ONE]);
  await settle();
  const away = (made.board as unknown as { away: ReturnType<typeof vi.fn> }).away;
  let answer!: (value: unknown) => void;
  away.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
  computer()!.querySelector<HTMLButtonElement>(".t-mark[aria-label^='Dismiss']")!.click();
  await settle();
  expect(away.mock.calls).toEqual([[ID]]);
  expect(computer()).toBeNull();
  // A list told while the ask is out still holds the card: it stays hidden until the answer.
  tell(made, [ONE]);
  await settle();
  expect(computer()).toBeNull();
  // Kept at two files: the board reads again before it answers, so its list holds none when the ask settles.
  tell(made, []);
  answer(undefined);
  await settle();
  expect(computer()).toBeNull();
  // A third file brings it back at three, above the two the board kept: the board's number decides.
  tell(made, [ONE]);
  await settle();
  expect(computer()).not.toBeNull();
  // Kept, and a file failed again before the board answered: its list, read before the answer, holds the card, and no other comes.
  away.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
  computer()!.querySelector<HTMLButtonElement>(".t-mark[aria-label^='Dismiss']")!.click();
  await settle();
  tell(made, [told({ id: ID, count: 4, files: ["reports/a.csv", "reports/b.csv", "c.csv", "d.csv"] })]);
  answer(undefined);
  await settle();
  expect(computer()).not.toBeNull();
  away.mockImplementationOnce(async () => { throw new Error("no_press"); });
  computer()!.querySelector<HTMLButtonElement>(".t-mark[aria-label^='Dismiss']")!.click();
  await settle();
  expect(computer()).not.toBeNull();
  expect(made.board.write.mock.calls.some(([file]) => file === ID)).toBe(false);
});

it("stands a card handed as ended in 已处理 as 已解决 with its sentence, not among the cards to answer nor in the count", async () => {
  const ended = { at: Date.now() - 1000, word: { zh: "已解决", en: "Resolved" }, body: { zh: "“a.csv”已保存。", en: "“a.csv” is saved." } };
  const made = given([told({ id: ID, count: 1, files: ["a.csv"], ended })]);
  await settle();
  expect(computer()).toBeNull();
  expect(made.asked.filter(([verb]) => verb === "count").at(-1)![1]).toBe(1);
  document.querySelector<HTMLButtonElement>(".t-top .t-quiet")!.click();
  await settle();
  const row = [...document.querySelectorAll<HTMLElement>(".t-done")].find((one) => one.textContent!.includes("1 files need a look"))!;
  expect(row.querySelector(".t-when")!.textContent).toContain("Resolved");
  row.querySelector<HTMLButtonElement>(".t-open")!.click();
  await settle();
  const open = [...document.querySelectorAll<HTMLElement>(".t-done")].find((one) => one.textContent!.includes("1 files need a look"))!;
  expect(open.textContent).toContain("“a.csv” is saved.");
});

it("names the card's source in the filter by the name and mark it is handed, and shows its card alone when chosen", async () => {
  given([ONE]);
  await settle();
  document.querySelector<HTMLButtonElement>("#sort-src")!.click();
  await settle();
  const row = [...document.querySelectorAll<HTMLButtonElement>("#sort-src-menu [role=menuitemradio]")].find((one) => one.textContent!.startsWith("Source A"))!;
  expect(row.querySelector(".t-tile svg")).not.toBeNull();
  row.click();
  await settle();
  expect(cards()).toEqual(["3 files need a look tells"]);
});

it("asks for the board by the card's id when a new handed card that waits comes, and for none that stood at the page's start", async () => {
  const made = given([ONE]);
  await settle();
  expect(made.board.show.mock.calls).toEqual([]);
  const next = told({ id: "computer:no_place:1765900500000", count: 1, files: ["n.csv"] });
  tell(made, [ONE, next]);
  await settle();
  expect(made.board.show.mock.calls).toEqual([["computer:no_place:1765900500000"]]);
  tell(made, [ONE, told({ ...next, id: next.id, count: 2, files: ["n.csv", "m.csv"] })]);
  await settle();
  expect(made.board.show.mock.calls.length).toBe(1);
});
