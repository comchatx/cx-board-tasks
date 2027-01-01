// @vitest-environment happy-dom
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { cardOf as cardFrom, writeCard } from "../extensions/answer-card.js";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cardFile, SAID } from "./said.js";
import { PAGE, SCRIPT, STYLES } from "./parts.js";

// The stand-in DOM lays nothing out and reads every box 0 wide: the page's root is read as a board in sight leaves it.
beforeEach(() => { document.documentElement.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 800, width: 400, height: 800, toJSON: () => ({}) }) as DOMRect; });

const ROOT = process.cwd();
const KIT = readFileSync(join(ROOT, "node_modules", "@comchatx", "cx-board", "kit", "kit.js"), "utf8");
const BODY = /<body[^>]*>([\s\S]*?)<script>/.exec(PAGE)![1]!;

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
    write: vi.fn(async (file: string, text: string, given?: { at?: number }) => { asked.push(["write", file, text]); fail("write"); if (given?.at !== undefined && given.at !== (held.get(file)?.modified ?? 0)) throw new Error("moved"); const modified = clock++; held.set(file, { text, modified }); return { modified, size: text.length }; }),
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

/** A time `hours` before the run, so a done card stays in its week's recent rows whatever the day the tests run. */
const ago = (hours: number): string => new Date(Date.now() - hours * 3_600_000).toISOString();
const settle = async (): Promise<void> => { for (let n = 0; n < 20; n += 1) await new Promise((done) => setTimeout(done, 0)); };
const cards = (): string[] => [...document.querySelectorAll<HTMLElement>(".t-card")].map((one) => `${one.querySelector(".entry-title")!.textContent} ${one.querySelector<HTMLTextAreaElement>(".cx-box textarea") === null ? "tells" : "asks"}`);
const cardOf = (file: string): HTMLElement => document.querySelector<HTMLElement>(`.t-card[data-file="${file}"]`)!;
const heard = (): string | null => document.querySelector(".unseen[role=status]")!.textContent;

const ASK = "---\ntitle: Restock the blue kettle?\nasks: true\n---\n\nIt sells 6 a day.\n\n40 are left.\n";
const TELL = "---\ntitle: Storage fees rose\n---\nUp $41.20 on August.\n";

it("draws the cards that wait, those that ask first and each part newest first, titled by front matter, heading or name, with 0.2's files among them", async () => {
  const { board } = open({
    "a.md": TELL,
    "b.md": ASK,
    "notes/c.md": "# A heading as title\n\nWords.",
    "todo/20261027-021400-choice.md": "---\nkind: choice\ntitle: Which supplier?\nat: 2026-10-27T02:14:00Z\n---\nA or B.",
    "done/old.md": "---\nkind: finding\ntitle: Old finding\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.",
    "plain.md": "No title at all.",
    "page.txt": "not a card",
  });
  await settle();
  expect(cards()).toEqual(["Which supplier? asks", "Restock the blue kettle? asks", "plain tells", "A heading as title tells", "Storage fees rose tells"]);
  expect([...cardOf("b.md").querySelectorAll(".t-words p")].map((one) => one.textContent)).toEqual(["It sells 6 a day.", "40 are left."]);
  expect(board.read.mock.calls.map(([file]) => file)).not.toContain("page.txt");
  expect(board.count).toHaveBeenLastCalledWith(5, "2 to answer, 3 to read");
});

it("sends an answer as the seller's message naming its card, then marks the card answered in its own front matter and keeps every other line", async () => {
  const { board, held } = open({ "ask/restock.md": ASK });
  await settle();
  const field = cardOf("ask/restock.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  expect([field.getAttribute("aria-label"), field.placeholder]).toEqual(["Answer “Restock the blue kettle?”", "Answer cx"]);
  field.value = " Twenty units. ";
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await settle();
  expect(board.send).toHaveBeenCalledWith("Twenty units.", { card: "ask/restock.md" });
  const text = held.get("ask/restock.md")!.text;
  expect(text).toMatch(/^---\ntitle: Restock the blue kettle\?\nasks: true\ndone: answered\ndoneAt: \d{4}-\d\d-\d\dT[\d:.]+Z\nanswer: "Twenty units\."\nwritten: 1970-01-01T00:00:01\.000Z\n---\n\nIt sells 6 a day\.\n\n40 are left\.\n$/);
  expect([cards(), document.querySelector(".board-empty")!.textContent]).toEqual([[], "Nothing to do"]);
  await vi.waitFor(() => expect(heard()).toBe("Sent to cx"));
});

it("keeps the words and says the answer was not sent when the send is refused, and marks nothing", async () => {
  const { board, refuse, held } = open({ "b.md": ASK });
  await settle();
  refuse["send"] = ["no_press"];
  const card = cardOf("b.md");
  card.querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value = "Twenty";
  card.querySelector<HTMLButtonElement>(".cx-box button")!.click();
  await settle();
  const again = cardOf("b.md");
  expect([again.querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value, again.querySelector(".t-fail")!.textContent, board.write.mock.calls.length, held.get("b.md")!.text]).toEqual(["Twenty", "Your answer was not sent.", 0, ASK]);
});

it("leaves a card waiting as it was drawn, its words with it, when the app only put the answer in the message box, and marks it once a later send goes", async () => {
  const made = open({ "b.md": ASK });
  await settle();
  const before = cardOf("b.md").outerHTML;
  const answer = async (said: string): Promise<void> => {
    made.board.send.mockResolvedValueOnce(said);
    cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value = "Twenty";
    cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
    await settle();
  };
  await answer("drafted");
  await new Promise((done) => setTimeout(done, 60));
  expect([cards(), made.board.write.mock.calls.length, made.held.get("b.md")!.text, heard()]).toEqual([["Restock the blue kettle? asks"], 0, ASK, ""]);
  expect([cardOf("b.md").outerHTML, cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value]).toEqual([before, "Twenty"]);
  await answer("sent");
  expect([cards(), made.held.get("b.md")!.text.includes("\ndone: answered\n")]).toEqual([[], true]);
});

it("marks a card answered with the words it drafted once the board says they were sent from the message box, and not before", async () => {
  const made = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  made.board.send.mockResolvedValueOnce("drafted");
  cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value = "Twenty";
  cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  await settle();
  // A send from the box that named no card leaves it waiting.
  made.tell("sent", {});
  await settle();
  expect([cards().length, made.held.get("b.md")!.text]).toEqual([2, ASK]);
  made.tell("sent", { card: "b.md" });
  await settle();
  expect([cards().length, made.held.get("b.md")!.text]).toEqual([1, expect.stringMatching(/\ndone: answered\ndoneAt: .+\nanswer: "Twenty"\n/)]);
  expect(made.board.send.mock.calls.length).toBe(1);
});

it("marks a card answered with no words where the board says words were sent for it that this page did not draft", async () => {
  const made = open({ "b.md": ASK });
  await settle();
  made.tell("sent", { card: "b.md" });
  await settle();
  expect([cards(), made.held.get("b.md")!.text.includes("\ndone: answered\n"), made.held.get("b.md")!.text.includes("\nanswer:")]).toEqual([[], true, false]);
});

it("marks a card answered once where the board says its words were sent while the cards are being read again and the card is not yet drawn", async () => {
  const made = open({ "a.md": TELL });
  await settle();
  const reads = made.board.read;
  let release = (): void => undefined;
  const held = new Promise<void>((done) => { release = done; });
  made.board.read = vi.fn(async (file: string) => { await held; return reads(file); });
  made.add("b.md", ASK);
  made.tell("files");
  await settle();
  made.tell("sent", { card: "b.md" });
  await settle();
  expect(made.held.get("b.md")!.text).toBe(ASK);
  release();
  await settle();
  expect([cards().length, made.held.get("b.md")!.text.includes("\ndone: answered\n"), made.asked.filter(([verb, file]) => verb === "write" && file === "b.md").length]).toEqual([1, true, 1]);
});

for (const first of ["file", "sent"] as const) {
  it(`marks a card answered once on its own tab opened during the page's first read, where the board says its words were sent ${first === "sent" ? "before" : "after"} it hands the tab the card`, async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((done) => { release = done; });
    let made: Board | undefined;
    const list = vi.fn(async () => { await held; return [...made!.held].map(([file, one]) => ({ file, modified: one.modified, size: one.text.length })); });
    made = open({ "q.md": ASK }, "en", { list });
    await settle();
    const hand = (): void => made!.tell("file", { path: "board/acct/inbox/q.md", name: "q.md", tab: "inbox", file: "q.md", modified: made!.held.get("q.md")!.modified, text: ASK });
    if (first === "sent") { made.tell("sent", { card: "q.md" }); await settle(); hand(); } else { hand(); await settle(); made.tell("sent", { card: "q.md" }); }
    await settle();
    release();
    await settle();
    expect([made.held.get("q.md")!.text.includes("\ndone: answered\n"), made.asked.filter(([verb, file]) => verb === "write" && file === "q.md").length]).toEqual([true, 1]);
  });
}

it("leaves a card with options waiting, the seller's picks kept and nothing said, when the app only put the answer in the message box, on the list and on its own tab", async () => {
  for (const alone of [false, true]) {
    const made = open({ "q.md": FORM(TWO) });
    await settle();
    if (alone) { made.tell("file", { path: "board/acct/inbox/q.md", name: "q.md", tab: "inbox", file: "q.md", modified: made.held.get("q.md")!.modified, text: FORM(TWO) }); await settle(); }
    const press = (name: string): void => document.querySelector<HTMLElement>(`[data-focus="${name}"]`)!.click();
    press("o1");
    press("next");
    press("other");
    const own = document.querySelector<HTMLInputElement>('[data-focus="own"]')!;
    own.value = "Keep these words";
    own.dispatchEvent(new Event("input"));
    made.board.send.mockResolvedValueOnce("drafted");
    press("main");
    await settle();
    expect([made.held.get("q.md")!.text, document.querySelector(".t-fail"), document.querySelector<HTMLInputElement>('[data-focus="own"]')?.value], String(alone)).toEqual([FORM(TWO), null, "Keep these words"]);
    press("previous");
    expect(document.querySelector<HTMLInputElement>('[data-focus="o1"]')!.checked).toBe(true);
  }
});

it("marks a card that tells as done at its tick, and a dismissed one as dismissed with a line that takes it back", async () => {
  const { held } = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  const tick = cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!;
  expect([tick.getAttribute("aria-label"), tick.title]).toEqual(["Mark as done “Storage fees rose”", "Mark as done"]);
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  expect(held.get("a.md")!.text).toMatch(/^---\ntitle: Storage fees rose\ndone: read\ndoneAt: .+\nwritten: .+\n---\nUp \$41\.20 on August\.\n$/);
  const dismiss = cardOf("b.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!;
  expect([dismiss.getAttribute("aria-label"), dismiss.title]).toEqual(["Dismiss “Restock the blue kettle?”", "Dismiss"]);
  dismiss.click();
  await settle();
  expect(held.get("b.md")!.text).toContain("\ndone: dismissed\n");
  const line = document.querySelector<HTMLElement>(".t-gone")!;
  expect([cards(), line.querySelector("span")!.textContent]).toEqual([[], "Dismissed “Restock the blue kettle?”"]);
  line.querySelector<HTMLButtonElement>("button")!.click();
  await settle();
  expect([held.get("b.md")!.text, cards()]).toEqual([ASK.replace("asks: true\n", "asks: true\nwritten: 1970-01-01T00:00:01.001Z\n"), ["Restock the blue kettle? asks"]]);
});

it("lists what is done under Done, by how and when, with the seller's answer when a row is opened, and finds by title", async () => {
  open({
    "a.md": "---\ntitle: Raise the ad budget?\nasks: true\ndone: answered\ndoneAt: 2026-11-10T09:00:00.000Z\nanswer: \"Yes.\"\n---\nIt runs out by 15:00.",
    "b.md": "---\ntitle: Fees rose\ndone: read\ndoneAt: 2026-11-11T09:00:00.000Z\n---\nUp.",
  });
  await settle();
  document.querySelector<HTMLButtonElement>(".t-top .t-quiet")!.click();
  const rows = (): string[] => [...document.querySelectorAll(".t-done")].map((one) => `${one.querySelector(".entry-title")!.textContent} | ${one.querySelector(".t-when")!.textContent}`);
  vi.setSystemTime(new Date(2026, 10, 12, 12));
  document.querySelector<HTMLButtonElement>(".t-top .t-quiet")!.click();
  document.querySelector<HTMLButtonElement>(".t-top .t-quiet")!.click();
  expect(rows()).toEqual(["Raise the ad budget? | Answered · Nov 10", "Fees rose | Done · Nov 11"]);
  document.querySelectorAll<HTMLButtonElement>(".t-open")[0]!.click();
  expect([...document.querySelectorAll(".t-done p")].map((one) => one.textContent)).toEqual(["It runs out by 15:00.", "You: Yes."]);
  const search = document.querySelector<HTMLInputElement>("input[type=search]")!;
  search.value = "zzz";
  search.dispatchEvent(new Event("input"));
  expect(document.querySelector(".board-empty")!.textContent).toBe("No title has these words.");
});

it("brings the card the board names into view once it is read, a waiting one in the list and a done one open under Done", async () => {
  const made = open({ "b.md": ASK, "old.md": "---\ntitle: Old\ndone: read\n---\nx" });
  made.tell("focus", "b.md");
  await settle();
  expect(document.activeElement).toBe(cardOf("b.md"));
  made.tell("focus", "old.md");
  await settle();
  expect(document.activeElement?.matches(".t-open[aria-expanded=true]")).toBe(true);
});

it("draws a card the board names though a resting mouse holds new cards back, in its order, in view and with the focus; the others go on waiting", async () => {
  const made = open({ "a.md": ASK });
  await settle();
  const title = (file: string) => cardOf(file)?.querySelector(".entry-title")?.textContent;
  cardOf("a.md").dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
  for (const [file, name] of [["n1.md", "Air or sea?"], ["n2.md", "Which box?"]] as const) made.add(file, `---\ntitle: ${name}\nasks: true\n---\n`);
  made.tell("files");
  await vi.waitFor(() => expect(made.board.read.mock.calls.map(([file]) => file)).toEqual(expect.arrayContaining(["n1.md", "n2.md"])));
  await settle();
  const before = [title("n1.md"), title("n2.md")];
  const seen: string[] = [], view = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) { seen.push(this.id); });
  made.tell("focus", "n1.md");
  await settle();
  expect([before, title("n1.md"), cardOf("n1.md") !== null && document.activeElement === cardOf("n1.md"), seen.length, seen[0] === cardOf("n1.md")?.id, title("n2.md")]).toEqual([[undefined, undefined], "Air or sea?", true, 1, true, undefined]);
  view.mockRestore();
  // It has its place by the page's order, above the one drawn before it, and keeps it once the mouse goes and the rest come.
  const order = () => [...document.querySelectorAll<HTMLElement>("[data-file]")].map((one) => one.dataset["file"]).filter((one, at, all) => all.indexOf(one) === at);
  const held = order();
  document.getElementById("page")!.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  await settle();
  expect([held.indexOf("n1.md") < held.indexOf("a.md"), order().filter((one) => one !== "n2.md"), order().length]).toEqual([true, held, 3]);
});

it("reads again only what changed when the board's files change, and goes on reading after a read the frame turned away as busy", async () => {
  const made = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  made.board.read.mockClear();
  made.add("c.md", "---\ntitle: New one\n---\n");
  made.refuse["read"] = ["busy"];
  made.tell("files");
  await vi.waitFor(() => expect(cards()).toContain("New one tells"), { timeout: 3000 });
  expect(made.board.read.mock.calls.map(([file]) => file).filter((file) => file !== "inbox-opened.json")).toEqual(["c.md", "c.md"]);
});

it("speaks the seller's language: the signed Chinese words", async () => {
  const { board } = open({ "b.md": ASK, "a.md": TELL }, "zh");
  await settle();
  const card = cardOf("b.md");
  expect([card.querySelector<HTMLTextAreaElement>(".cx-box textarea")!.placeholder, card.querySelector(".t-mark:not(.t-copy)")!.getAttribute("aria-label"), cardOf("a.md").querySelector(".t-mark:not(.t-copy)")!.getAttribute("aria-label"), document.querySelector(".t-top .t-quiet")!.textContent]).toEqual(["回答 cx", "忽略“Restock the blue kettle?”", "标为完成“Storage fees rose”", "已处理"]);
  expect(board.count).toHaveBeenLastCalledWith(2, "1 条待作答，1 条待查看");
});

it("says what cx will leave here in the middle of the page before anything came, in both languages", async () => {
  for (const [locale, words] of [["en", ["Nothing needs your review yet", "Ask cx to put what it finds and what needs your decision here."]], ["zh", ["还没有要你处理的事", "让 cx 把发现和要你决定的事放在这里。"]]] as const) {
    open({}, locale);
    await settle();
    expect([document.querySelector(".t-void h2")?.textContent, document.querySelector(".t-void p")?.textContent, document.querySelector(".t-void svg") !== null]).toEqual([...words, true]);
  }
});

it("says 暂无待处理, not the welcome, where every card the Inbox holds is done and not read yet", async () => {
  const DONE = "---\ntitle: Old\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.";
  const first = open({ "d.md": DONE }, "zh");
  await settle();
  open({ "d.md": DONE, "inbox-done.json": first.held.get("inbox-done.json")!.text }, "zh");
  await settle();
  expect([document.querySelector(".board-empty")?.textContent, document.querySelector(".t-void")]).toEqual(["暂无待处理", null]);
});

it("keeps what cx wrote to a card while its answer was on its way, and what it wrote to a dismissed card before it was taken back", async () => {
  const made = open({ "b.md": ASK });
  await settle();
  let accept: (said: string) => void = () => {};
  made.board.send.mockImplementationOnce(() => new Promise<string>((done) => { accept = done; }));
  const field = cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  field.value = "Twenty";
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await settle();
  made.add("b.md", ASK.replace("40 are left.", "40 are left.\n\ncx: the supplier answered."));
  accept("sent");
  await settle();
  expect(made.held.get("b.md")!.text).toMatch(/\ndone: answered\n[\s\S]*cx: the supplier answered\.\n$/);
  made.add("c.md", "---\ntitle: Raise the budget?\nasks: true\n---\nWords.\n");
  made.tell("files");
  await settle();
  cardOf("c.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  made.add("c.md", `${made.held.get("c.md")!.text}\ncx: a later line.\n`);
  document.querySelector<HTMLElement>(".t-gone button")!.click();
  await settle();
  expect(made.held.get("c.md")!.text).toBe("---\ntitle: Raise the budget?\nasks: true\nwritten: 1970-01-01T00:00:01.003Z\n---\nWords.\n\ncx: a later line.\n");
});

it("keeps the words typed in every card that has not sent them when the page draws again", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK.replace("Restock the blue kettle?", "Raise the budget?") });
  await settle();
  cardOf("a.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value = "Twenty";
  const other = cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  other.value = "Yes";
  other.focus();
  made.add("c.md", TELL);
  made.tell("files");
  await settle();
  expect([cardOf("a.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value, cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value]).toEqual(["Twenty", "Yes"]);
});

it("takes an answered card from the list at the press, before its answer is sent, and sends it once", async () => {
  const made = open({ "b.md": ASK });
  await settle();
  let accept: (said: string) => void = () => {};
  made.board.send.mockImplementationOnce(() => new Promise<string>((done) => { accept = done; }));
  const field = cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  field.value = "Twenty";
  cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  expect(cards()).toEqual([]);
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await vi.waitFor(() => expect(made.board.send).toHaveBeenCalled());
  accept("sent");
  await settle();
  expect([made.board.send.mock.calls.length, made.board.write.mock.calls.length, cards()]).toEqual([1, 1, []]);
  expect(made.held.get("b.md")!.text).toContain("\ndone: answered\n");
});

it("brings a card back as it was when its mark is not written, saying on it that it did not go through, an answer with its words and its own line", async () => {
  const made = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  made.refuse["write"] = ["unavailable", "unavailable"];
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  expect(cards()).toEqual(["Restock the blue kettle? asks", "Storage fees rose tells"]);
  await settle();
  expect([cards(), document.querySelector(".t-fail")?.textContent]).toEqual([["Restock the blue kettle? asks", "Storage fees rose tells"], "That did not go through. Try again."]);
  cardOf("b.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  expect(document.querySelector(".t-gone")).toBeNull();
  await settle();
  expect([cards(), document.querySelector(".t-gone"), cardOf("b.md").querySelector(".t-fail")?.textContent]).toEqual([["Restock the blue kettle? asks", "Storage fees rose tells"], null, "That did not go through. Try again."]);
  made.refuse["send"] = ["unavailable"];
  cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value = "Twenty";
  cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  expect(cards()).toEqual(["Storage fees rose tells"]);
  await settle();
  expect([cards(), cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value, cardOf("b.md").querySelector(".t-fail")!.textContent]).toEqual([["Restock the blue kettle? asks", "Storage fees rose tells"], "Twenty", "Your answer was not sent."]);
  expect([made.held.get("a.md")!.text, made.held.get("b.md")!.text]).toEqual([TELL, ASK]);
});

it("draws an answered card where its file says once the next read comes, when the answer was sent and its mark was not written, and sends nothing again", async () => {
  const made = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  made.refuse["write"] = ["unavailable"];
  typeIn("b.md", "Twenty");
  cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  expect(cards()).toEqual(["Storage fees rose tells"]);
  await settle();
  made.tell("files");
  await settle();
  expect([cards(), document.querySelector(".t-fail"), made.held.get("b.md")!.text, made.board.send.mock.calls.length]).toEqual([["Restock the blue kettle? asks", "Storage fees rose tells"], null, ASK, 1]);
});

/** The tab with the mark on `a.md` held until `fail` refuses it, and the reload a press is followed by held at its list until `go`. */
async function pressedInAReload(): Promise<{ made: Board; fail: () => Promise<void>; go: () => Promise<void> }> {
  const made = open({ "a.md": TELL, "b.md": ASK });
  await settle();
  const list = made.board.list.getMockImplementation()!, write = made.board.write.getMockImplementation()!;
  let refuse!: () => void, pass!: () => void;
  made.board.write.mockImplementation(async (file: string, text: string) => {
    if (file !== "a.md") return write(file, text);
    await new Promise<void>((done) => { refuse = done; });
    throw new Error("board_unreadable");
  });
  made.board.list.mockImplementationOnce(async () => { await new Promise<void>((done) => { pass = done; }); return list(); });
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  made.tell("files");
  await settle();
  return { made, fail: async () => { refuse(); await settle(); }, go: async () => { pass(); await settle(); } };
}
const BOTH = ["Restock the blue kettle? asks", "Storage fees rose tells"];
const listedDone = (made: Board): unknown => JSON.parse(made.held.get("inbox-done.json")?.text ?? "{}");

it("keeps a card whose mark failed while a reload was out, and does not list it as done", async () => {
  const { made, fail, go } = await pressedInAReload();
  await fail();
  expect(cards()).toEqual(BOTH);
  await go();
  expect([cards(), listedDone(made), made.held.get("a.md")!.text]).toEqual([BOTH, {}, TELL]);
  made.tell("files");
  await settle();
  expect(cards()).toEqual(BOTH);
});

it("keeps a card whose mark is out in its place as a reload ends, lists it nowhere as done, and leaves the done list as it was for its own press once written", async () => {
  const { made, fail, go } = await pressedInAReload();
  await go();
  expect([cards(), listedDone(made)]).toEqual([BOTH, {}]);
  await fail();
  expect([cards(), listedDone(made)]).toEqual([BOTH, {}]);
  made.board.write.mockImplementation(async (file: string, text: string) => { const modified = 5000; made.held.set(file, { text, modified }); return { modified, size: text.length }; });
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  made.tell("files");
  await settle();
  expect([cards(), listedDone(made)]).toEqual([["Restock the blue kettle? asks"], {}]);
});

it.each(["before", "after"])("draws a card whose mark failed %s the reload ended as waiting on a page opened later", async (when) => {
  const { made, fail, go } = await pressedInAReload();
  if (when === "before") { await fail(); await go(); } else { await go(); await fail(); }
  const files = Object.fromEntries([...made.held].map(([file, one]) => [file, one.text]));
  document.body.replaceChildren();
  document.body.innerHTML = BODY;
  const later = stand(files);
  for (const [file, one] of made.held) later.held.set(file, { ...one });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: later.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await settle();
  expect(cards()).toEqual(BOTH);
});

it("draws every card of a tab longer than the frame's 32 asks out at once, and asks again a second later for a read refused busy", async () => {
  const files = Object.fromEntries(Array.from({ length: 45 }, (_, n) => [`f${String(n).padStart(2, "0")}.md`, `---\ntitle: Card ${n}\n---\nx\n`]));
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand(files);
  const read = made.board.read.getMockImplementation()!;
  let out = 0, most = 0, busy = 0;
  made.board.read.mockImplementation(async (file) => {
    if (out >= 32 || (busy < 2 && file === "f44.md")) { busy += 1; throw new Error("busy"); }
    out += 1; most = Math.max(most, out);
    try { await new Promise((done) => setTimeout(done, 10)); return await read(file); } finally { out -= 1; }
  });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await vi.waitFor(() => expect(cards()).toHaveLength(45), { timeout: 4000 });
  const cardReads = (): number => made.board.read.mock.calls.filter(([file]) => !file.endsWith(".json")).length;
  const asked = cardReads();
  await new Promise((done) => setTimeout(done, 1200));
  expect([busy, most <= 32, cardReads(), asked]).toEqual([2, true, 47, 47]);
});

it("asks for the board by a card's own name when a read brings a waiting card that asks it did not hold, and never on its first read", async () => {
  const made = open({ "a.md": TELL });
  await settle();
  made.tell("files");
  await settle();
  expect(made.board.show).not.toHaveBeenCalled();
  made.add("a.md", TELL.replace("Up", "Now up"));
  made.add("done/old.md", "---\ntitle: Old\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.");
  made.tell("files");
  await settle();
  expect(made.board.show).not.toHaveBeenCalled();
  made.add("x/new.md", "---\ntitle: New\n---\nWords.");
  made.tell("files");
  await settle();
  expect(made.board.show).not.toHaveBeenCalled();
  made.add("x/ask.md", "---\ntitle: Ask\nasks: true\n---\nWords.");
  made.add("x/asker.md", "---\ntitle: Asker\nasks: true\n---\nWords.");
  made.add("x/told.md", "---\ntitle: Told\n---\nWords.");
  made.tell("files");
  await settle();
  expect(made.board.show.mock.calls).toEqual([["x/asker.md"]]);
});

it("answers in the board's own message box, one a card for as long as the page lives, and draws no field or Send of its own", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK.replace("blue", "red"), "c.md": TELL });
  await settle();
  made.tell("files");
  await settle();
  expect(made.board.box.mock.calls.map(([given]) => given.placeholder)).toEqual(["Answer cx", "Answer cx"]);
  expect([document.querySelectorAll(".t-card .cx-box").length, document.querySelectorAll(".t-card input[type=text]").length, cardOf("c.md").querySelector(".cx-box")]).toEqual([2, 0, null]);
  expect([...cardOf("a.md").querySelector(".cx-box")!.children].map((one) => one.tagName)).toEqual(["TEXTAREA", "BUTTON"]);
});

it("reaches a card's title, its copy, its urgency, its answer, then the box's Send, then its dismiss by Tab", async () => {
  open({ "b.md": ASK });
  await settle();
  const order = [...cardOf("b.md").querySelectorAll<HTMLElement>("input, textarea, button:not([hidden])")].map((one) => one.getAttribute("aria-label") ?? one.textContent);
  expect(order).toEqual(["Restock the blue kettle?, unread", "Copy “Restock the blue kettle?”", "Urgency: routine", "Answer “Restock the blue kettle?”", "Send", "Dismiss “Restock the blue kettle?”"]);
});

it("stands a card that carries `reply: true` in its column by the ordinary order, with nothing above the columns", async () => {
  const made = open({ "b.md": ASK, "a.md": TELL });
  await settle();
  made.add("fee.md", "---\ntitle: The fee is $3.86 a unit\nreply: true\n---\nFrom the fee preview.\n");
  made.tell("files");
  await settle();
  expect(cards()).toEqual(["Restock the blue kettle? asks", "The fee is $3.86 a unit tells", "Storage fees rose tells"]);
  expect(document.querySelector(".t-all")!.children.length).toBe(1);
  expect(cardOf("fee.md").closest(".t-part")).toBe(cardOf("a.md").closest(".t-part"));
});

it("keeps the keyboard on the card that had it when the page draws again", async () => {
  const made = open({ "b.md": ASK, "a.md": TELL });
  await settle();
  cardOf("a.md").focus();
  made.add("c.md", "---\ntitle: New one\n---\n");
  made.tell("files");
  await settle();
  expect(document.activeElement).toBe(cardOf("a.md"));
});

const gate = () => { let release!: () => void; const promise = new Promise<void>((done) => { release = done; }); return { promise, release }; };
const typeIn = (file: string, words: string): HTMLTextAreaElement => { const field = cardOf(file).querySelector<HTMLTextAreaElement>(".cx-box textarea")!; field.value = words; return field; };

it("keeps what the seller typed after a refused send over the words that were refused, when the page draws again", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK });
  await settle();
  made.refuse["send"] = ["no_press"];
  typeIn("a.md", "Old ten").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await settle();
  typeIn("a.md", "New twenty");
  typeIn("b.md", "B draft").focus();
  made.tell("context", { width: 1280 });
  expect(cardOf("a.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value).toBe("New twenty");
  expect(cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value).toBe("B draft");
});

it("keeps an unsent answer while the seller looks under Done and comes back", async () => {
  open({ "a.md": ASK });
  await settle();
  typeIn("a.md", "Unsent while I read Done");
  document.querySelector<HTMLButtonElement>(".t-top button")!.click();
  document.querySelector<HTMLButtonElement>(".t-top button")!.click();
  expect(cardOf("a.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value).toBe("Unsent while I read Done");
});

it("keeps the words the seller selected selected, in their direction, when the page draws again", async () => {
  const made = open({ "a.md": ASK });
  await settle();
  const field = typeIn("a.md", "abcdef");
  field.focus();
  field.setSelectionRange(1, 5, "forward");
  made.tell("context", { width: 1280 });
  const active = document.activeElement as HTMLInputElement;
  expect([active.selectionStart, active.selectionEnd, active.selectionDirection]).toEqual([1, 5, "forward"]);
});

for (const action of ["tick", "dismiss", "undo"] as const) it(action === "undo" ? "does one undo for two presses while the first is on its way, its control held until it is" : `keeps a card in its place at its ${action} until the file is read and written, and does it once`, async () => {
  const made = open({ "a.md": action === "tick" ? TELL : ASK });
  await settle();
  if (action === "undo") { cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click(); await settle(); }
  const read = made.board.read.getMockImplementation()!;
  const g = gate();
  made.board.read.mockClear();
  made.board.read.mockImplementation(async (file) => { await g.promise; return await read(file); });
  const press = (): HTMLButtonElement => action === "undo" ? document.querySelector<HTMLButtonElement>(".t-gone button")! : cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!;
  const first = press();
  first.click();
  if (action === "undo") expect(press().disabled).toBe(true);
  else expect([cards().length, document.querySelector(".t-gone") !== null]).toEqual([1, false]);
  first.click();
  expect(made.board.read).toHaveBeenCalledTimes(1);
  g.release();
  await settle();
  expect(made.board.write).toHaveBeenCalledTimes(action === "undo" ? 2 : 1);
  if (action === "undo") expect(made.held.get("a.md")!.text).toBe(ASK.replace("asks: true\n", "asks: true\nwritten: 1970-01-01T00:00:01.000Z\n"));
  else expect(made.held.get("a.md")!.text).toContain(`done: ${action === "tick" ? "read" : "dismissed"}`);
});

it("reads every card it does not hold at once, not one after another", async () => {
  const g = gate();
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const board = stand({ "a.md": TELL, "b.md": ASK, "c.md": "---\ntitle: Third\n---\nx\n" });
  const read = board.board.read.getMockImplementation()!;
  board.board.read.mockImplementation(async (file) => { if (!file.endsWith(".json")) await g.promise; return await read(file); });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: board.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await settle();
  expect(board.board.read.mock.calls.map(([file]) => file).filter((file) => !file.endsWith(".json"))).toHaveLength(3);
  g.release();
  await settle();
  expect(cards()).toHaveLength(3);
});

it("draws a card's words as cx's answers in the chat are, by the board's markdown ask, and as paragraphs until it answers, where it refuses, or where the board has none", async () => {
  const LISTED = "---\ntitle: Profit this week\n---\n\n**Profit** by store:\n\n- US $1,284\n- UK £310\n";
  const drawnBy = vi.fn(async (text: string) => `<p><strong>drawn</strong> ${text.length}</p>`);
  const made = open({ "a.md": LISTED, "b.md": ASK }, "en", { markdown: drawnBy });
  await settle();
  const body = (file: string): HTMLElement => cardOf(file).querySelector<HTMLElement>(".t-words")!;
  expect(drawnBy.mock.calls.map(([text]) => text).sort()).toEqual(["\n**Profit** by store:\n\n- US $1,284\n- UK £310\n", "\nIt sells 6 a day.\n\n40 are left.\n"].sort());
  expect([body("a.md").classList.contains("markdown"), body("a.md").innerHTML]).toEqual([true, `<p><strong>drawn</strong> ${"\n**Profit** by store:\n\n- US $1,284\n- UK £310\n".length}</p>`]);
  // Drawn once a version: another drawing asks nothing more; a file written since is asked again.
  made.tell("context", { width: 500 });
  await settle();
  expect(drawnBy).toHaveBeenCalledTimes(2);
  made.add("a.md", LISTED.replace("1,284", "1,300"));
  made.tell("files");
  await settle();
  expect(drawnBy).toHaveBeenCalledTimes(3);
  // A refusal leaves the words as paragraphs, and is not asked again until the file changes.
  drawnBy.mockRejectedValueOnce(new Error("too_large"));
  made.add("a.md", LISTED);
  made.tell("files");
  await settle();
  expect([body("a.md").classList.contains("markdown"), [...body("a.md").querySelectorAll("p")].map((one) => one.textContent)]).toEqual([false, ["**Profit** by store:", "- US $1,284 - UK £310"]]);
  made.tell("context", { width: 600 });
  await settle();
  expect(drawnBy).toHaveBeenCalledTimes(4);
});

it("asks for a card's drawing again a second after the frame turns it away as busy, and draws paragraphs on a board with no markdown ask", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const drawnBy = vi.fn(async () => "<p>drawn</p>");
  drawnBy.mockRejectedValueOnce(new Error("busy"));
  open({ "b.md": ASK }, "en", { markdown: drawnBy });
  await settle();
  expect(cardOf("b.md").querySelector(".t-words")!.classList.contains("markdown")).toBe(false);
  await vi.advanceTimersByTimeAsync(1000);
  await settle();
  expect([drawnBy.mock.calls.length, cardOf("b.md").querySelector(".t-words")!.innerHTML]).toEqual([2, "<p>drawn</p>"]);
  vi.useRealTimers();
  open({ "b.md": ASK });
  await settle();
  expect([...cardOf("b.md").querySelectorAll(".t-words > p")].map((one) => one.textContent)).toEqual(["It sells 6 a day.", "40 are left."]);
});

it("draws a done card's words by the same drawing when its row is opened", async () => {
  const made = open({ "a.md": "---\ntitle: Storage fees rose\ndone: read\n---\n\nUp **$41.20**.\n" }, "en", { markdown: vi.fn(async () => "<p>Up <strong>$41.20</strong>.</p>") });
  await settle();
  made.tell("focus", "a.md");
  await settle();
  expect(document.querySelector(".t-done .t-past-words.markdown strong")?.textContent).toBe("$41.20");
});

it("says the answer field's placeholder in the page's language as it is now, not as it was when the field was made", async () => {
  const made = open({ "b.md": ASK });
  await settle();
  expect(cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.placeholder).toBe("Answer cx");
  document.documentElement.dataset["locale"] = "zh";
  made.tell("context", { locale: "zh" });
  await settle();
  expect(cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!.placeholder).toBe("回答 cx");
});

/**
 * The frame's bound on a page's asks, as the platform's proxy holds it: at most 32 out at once across every verb, any past them refused
 * `busy`; each answer comes a few milliseconds later, as across the frame.
 */
function bounded(made: Board, asks: Record<string, (...given: never[]) => Promise<unknown>>): { most: () => number; refused: string[] } {
  let out = 0, most = 0;
  const refused: string[] = [];
  const all = { ...asks };
  for (const verb of ["list", "read", "write", "send", "count", "show"] as const) all[verb] = made.board[verb].getMockImplementation() as never;
  for (const [verb, answer] of Object.entries(all)) {
    const one = async (...given: never[]): Promise<unknown> => {
      if (out >= 32) { refused.push(verb); throw new Error("busy"); }
      out += 1; most = Math.max(most, out);
      try { await new Promise((done) => setTimeout(done, 5)); return await answer(...given); } finally { out -= 1; }
    };
    if (verb in made.board && vi.isMockFunction((made.board as Record<string, unknown>)[verb])) (made.board as unknown as Record<string, { mockImplementation: (fn: unknown) => void }>)[verb]!.mockImplementation(one);
    else Object.assign(made.board, { [verb]: one });
  }
  return { most: () => most, refused };
}

it("leaves the frame's asks room for the icon's count with forty cards waiting, drawing their words a few at a time, and counts all forty", async () => {
  const files = Object.fromEntries(Array.from({ length: 40 }, (_, n) => [`f${String(n).padStart(2, "0")}.md`, `---\ntitle: Card ${n}\n---\n\n**${n}** left.\n`]));
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand(files);
  const asks = bounded(made, { markdown: async (text: string) => `<p>${text.trim()}</p>` });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await vi.waitFor(() => expect(document.querySelectorAll(".t-card .t-words.markdown")).toHaveLength(40), { timeout: 4000 });
  const counts = made.asked.filter(([verb]) => verb === "count").map(([, n]) => n);
  expect([counts.at(-1), asks.refused.filter((verb) => verb === "count"), asks.most() <= 32]).toEqual([40, [], true]);
});

it("asks for the count again at the next drawing when the board refused it, and only then holds it as told", async () => {
  const made = open({ "b.md": ASK });
  const answer = made.board.count.getMockImplementation()!;
  made.board.count.mockImplementation(async (n, words) => { if (n === 1 && made.board.count.mock.calls.filter(([one]) => one === 1).length === 1) throw new Error("busy"); return answer(n, words); });
  await settle();
  const told = (): number => made.board.count.mock.calls.filter(([n]) => n === 1).length;
  const before = told();
  made.tell("context", { width: 500 });
  await settle();
  const after = told();
  made.tell("context", { width: 600 });
  await settle();
  expect([before, after, told()]).toEqual([1, 2, 2]);
});

it("keeps a card's words as text where the board's drawing answers anything but text", async () => {
  for (const answer of [null, false, 17, ["<img src=x>"], { html: "<b>x</b>" }]) {
    open({ "b.md": ASK }, "en", { markdown: vi.fn(async () => answer) });
    await settle();
    const words = cardOf("b.md").querySelector(".t-words")!;
    expect([String(answer), words.classList.contains("markdown"), [...words.querySelectorAll("p")].map((one) => one.textContent), words.querySelector("img")]).toEqual([String(answer), false, ["It sells 6 a day.", "40 are left."], null]);
  }
});

const LEVELED = (title: string, level: number | undefined, asks = false): string => `---\ntitle: ${title}\n${asks ? "asks: true\n" : ""}${level === undefined ? "" : `level: ${level}\n`}---\nx\n`;
const lit = (file: string): number => cardOf(file).querySelectorAll(".t-level .t-bars rect.lit").length;
const heads = (): string[] => [...document.querySelectorAll(".t-part:not(.t-none) .t-parthead")].map((one) => one.textContent!.trim());

it("marks a card's urgency by its level, a card with none as routine, and orders by kind, the more urgent first inside a kind", async () => {
  open({ "a.md": LEVELED("Old and very urgent", 3, true), "b.md": LEVELED("New and routine", undefined, true), "c.md": LEVELED("Urgent notice", 2), "d.md": LEVELED("Plain notice", 1) });
  await settle();
  expect(cards()).toEqual(["Old and very urgent asks", "New and routine asks", "Urgent notice tells", "Plain notice tells"]);
  expect([lit("a.md"), lit("b.md"), lit("c.md"), lit("d.md")]).toEqual([3, 1, 2, 1]);
  expect(cardOf("a.md").querySelector(".t-level")!.getAttribute("aria-label")).toBe("Urgency: very urgent");
  expect(heads()).toEqual(["2 to answer", "2 to read"]);
});

it("shows a mark's level in a small card under the pointer, and Escape takes it away", async () => {
  open({ "a.md": LEVELED("Hot", 2, true), "b.md": TELL });
  await settle();
  const mark = cardOf("a.md").querySelector<HTMLButtonElement>(".t-level")!;
  mark.dispatchEvent(new Event("mouseenter"));
  expect(cardOf("a.md").querySelector(".t-tip")?.textContent).toBe("Urgent");
  mark.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(document.querySelector(".t-tip")).toBeNull();
});

it("draws the two presses and the columns in both views with no card, one card or many, and keeps the pairing picked in inbox.json", async () => {
  const presses = (): (string | null)[] => [...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"));
  const none = open({});
  await settle();
  expect([presses(), document.querySelector(".t-void") !== null]).toEqual([["Grouping: Type", "Ordering: Urgency"], true]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect(presses()).toEqual(["Grouping: Type", "Ordering: Urgency"]);
  expect(none.board.write).not.toHaveBeenCalled();
  const one = open({ "a.md": TELL, "d.md": `---\ntitle: Old\ndone: read\ndoneAt: ${ago(24)}\n---\nGone.` });
  await settle();
  expect([presses(), document.querySelector(".t-heads"), cards()]).toEqual([["Grouping: Type", "Ordering: Urgency"], null, ["Storage fees rose tells"]]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect([presses(), document.querySelector(".t-heads"), document.querySelector(".t-done .entry-title")?.textContent]).toEqual([["Grouping: Type", "Ordering: Urgency"], document.getElementById("page"), "Old"]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  document.querySelector<HTMLButtonElement>("#sort-by")!.click();
  document.querySelectorAll<HTMLButtonElement>("#sort-by-menu [role=menuitemradio]")[2]!.click();
  await settle();
  expect([one.held.get("inbox.json")?.text, presses(), document.querySelector(".t-heads"), cards()]).toEqual(['{"by":"time","in":"level","ins":{}}\n', ["Grouping: Date", "Ordering: Urgency"], document.getElementById("page"), ["Storage fees rose tells"]]);
  one.board.write.mockClear();
  const made = open({ "a.md": LEVELED("Hot", 3), "b.md": LEVELED("Cold", 1, true), "c.md": LEVELED("Warm", 2) });
  await settle();
  expect(one.board.write).not.toHaveBeenCalled();
  expect([...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"))).toEqual(["Grouping: Type", "Ordering: Urgency"]);
  document.querySelector<HTMLButtonElement>("#sort-by")!.click();
  expect([...document.querySelectorAll("#sort-by-menu [role=menuitemradio]")].map((item) => `${item.textContent}${item.getAttribute("aria-checked") === "true" ? " ✓" : ""}`)).toEqual(["Type ✓", "Urgency", "Date", "Unread"]);
  document.querySelectorAll<HTMLButtonElement>("#sort-by-menu [role=menuitemradio]")[1]!.click();
  await settle();
  expect(heads()).toEqual(["Very urgent1", "Urgent1", "Routine1"]);
  expect([...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"))).toEqual(["Grouping: Urgency", "Ordering: Newest"]);
  expect(made.held.get("inbox.json")?.text).toBe('{"by":"level","in":"time","ins":{}}\n');
  expect(cards()).toEqual(["Hot tells", "Warm tells", "Cold asks"]);
  const again = open({ "a.md": LEVELED("Hot", 3), "b.md": LEVELED("Cold", 1, true), "inbox.json": '{"by":"time","in":"kind"}\n' });
  await settle();
  expect([...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"))).toEqual(["Grouping: Date", "Ordering: Type"]);
  expect(cards()).toEqual(["Cold asks", "Hot tells"]);
  expect(again.board.read.mock.calls.map(([file]) => file)).not.toContain("inbox.md");
});

it("names the two presses and the ways in the signed Chinese", async () => {
  open({ "a.md": TELL, "b.md": ASK }, "zh");
  await settle();
  expect([...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"))).toEqual(["分组：类型", "排序：紧急程度"]);
  expect(cardOf("b.md").querySelector(".t-level")!.getAttribute("aria-label")).toBe("紧急程度：常规");
});

it("lays out Done in columns by the same two presses, each card's mark, state and day at its foot", async () => {
  open({
    "a.md": "---\ntitle: Raise the ad budget?\nasks: true\nlevel: 3\ndone: answered\ndoneAt: 2026-11-10T09:00:00.000Z\n---\nx",
    "b.md": "---\ntitle: Fees rose\ndone: read\ndoneAt: 2026-11-11T09:00:00.000Z\n---\nUp.",
    "c.md": "---\ntitle: Dropped\nasks: true\ndone: dismissed\ndoneAt: 2026-11-11T10:00:00.000Z\n---\nx",
  });
  vi.setSystemTime(new Date(2026, 10, 12, 12));
  await settle();
  document.querySelector<HTMLButtonElement>(".t-top .t-quiet")!.click();
  expect(heads()).toEqual(["Questions2", "Updates1"]);
  const foot = (one: Element): string => `${one.lastElementChild!.querySelectorAll("rect.lit").length} ${one.lastElementChild!.textContent}`;
  expect([...document.querySelectorAll(".t-done")].map(foot)).toEqual(["3 Answered · Nov 10", "1 Dismissed · Nov 11", "1 Done · Nov 11"]);
  expect([...document.querySelectorAll(".t-sortbtn")]).toHaveLength(2);
  expect(document.querySelector("input[type=search]")).not.toBeNull();
});

const FORM = (questions: unknown[]): string => `---\ntitle: Pick a supplier\nlevel: 2\nquestions: ${JSON.stringify(JSON.stringify({ form: "comchatx.options/1", questions }))}\n---\nWho ships it?\n`;
const ONE = [{ words: "Which supplier?", options: [{ name: "Yiwu A" }, { name: "Ningbo B" }] }];
const TWO = [...ONE, { words: "How many?", options: [{ name: "200" }, { name: "500" }] }];

it("draws a card that asks with options by the kit's questionnaire, sends the answer naming its card, and keeps it as answer and answers", async () => {
  const made = open({ "q.md": FORM(ONE), "a.md": TELL });
  await settle();
  const card = cardOf("q.md");
  expect(card.querySelector(".kit-asked .entry-title")!.textContent).toBe("Which supplier?");
  expect(card.querySelectorAll(".t-level rect.lit")).toHaveLength(2);
  expect([...card.querySelectorAll("button")].map((one) => one.textContent || one.getAttribute("aria-label"))).not.toContain("Skip");
  card.querySelectorAll<HTMLInputElement>(".kit-option input")[1]!.click();
  cardOf("q.md").querySelector<HTMLButtonElement>(".kit-asked-foot .primary")!.click();
  await settle();
  expect(made.board.send).toHaveBeenCalledWith("Which supplier?\nNingbo B", { card: "q.md" });
  const text = made.held.get("q.md")!.text;
  expect(text).toContain("done: answered\n");
  expect(text).toContain('answer: "Which supplier?\\nNingbo B"\n');
  const answers = /^answers: (.*)$/m.exec(text)![1]!;
  expect(JSON.parse(JSON.parse(answers))).toEqual({ form: "comchatx.options/1", answers: [{ chosen: ["Ningbo B"] }] });
  expect(cards()).toEqual(["Storage fees rose tells"]);
});

it("reads a question holding a line or paragraph separator whole, as the form was written", async () => {
  const words = ["Ship by sea\u2028or by air?", "Which\u2029warehouse?"];
  open({ "q.md": FORM(words.map((one) => ({ words: one, options: [{ name: "Yes" }, { name: "No" }] }))) });
  await settle();
  expect(cardOf("q.md").querySelector(".kit-asked .entry-title")?.textContent ?? "").toContain(words[0]);
});

it("offers Skip where a card asks several questions, keeps the picks across a draw, sends each question over its answer, and dismisses a card with every question skipped", async () => {
  const made = open({ "q.md": FORM(TWO), "s.md": FORM(TWO).replace("Pick a supplier", "Skip me"), "a.md": TELL });
  await settle();
  const press = (file: string, word: string): void => [...cardOf(file).querySelectorAll<HTMLButtonElement>(".kit-asked-foot button")].find((one) => one.textContent === word)!.click();
  cardOf("q.md").querySelectorAll<HTMLInputElement>(".kit-option input")[0]!.click();
  made.tell("context");
  expect(cardOf("q.md").querySelectorAll<HTMLInputElement>(".kit-option input")[0]!.checked).toBe(true);
  press("q.md", "Next question");
  press("q.md", "Skip");
  await settle();
  expect(made.board.send).toHaveBeenCalledWith("Which supplier?\nYiwu A\n\nHow many?\nNot answered", { card: "q.md" });
  press("s.md", "Skip");
  press("s.md", "Skip");
  await settle();
  expect(made.board.send).toHaveBeenCalledTimes(1);
  expect(made.held.get("s.md")!.text).toContain("done: dismissed\n");
});

it("dismisses a card that asks with options by its ×, sending nothing", async () => {
  const made = open({ "q.md": FORM(ONE) });
  await settle();
  cardOf("q.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  await settle();
  expect(made.board.send).not.toHaveBeenCalled();
  expect(made.held.get("q.md")!.text).toContain("done: dismissed\n");
});

it("says a card's words, then each question and its answer once, under Done", async () => {
  const answers = JSON.stringify(JSON.stringify({ form: "comchatx.options/1", answers: [{ chosen: ["Yiwu A"] }, null] }));
  const made = open({ "q.md": FORM(TWO).replace("level: 2\n", `level: 2\ndone: answered\ndoneAt: 2026-11-10T09:00:00.000Z\nanswers: ${answers}\n`) });
  await settle();
  made.tell("focus", "q.md");
  await settle();
  expect([...document.querySelectorAll(".t-done p")].map((one) => one.textContent)).toEqual(["Who ships it?", "Which supplier?", "Yiwu A", "How many?", "Not answered"]);
});

const CONFIRM = (title: string, more = ""): string => `---\ntitle: ${title}\n${more}questions: ${JSON.stringify(JSON.stringify({ form: "comchatx.confirm/1", title }))}\n---\nThe kettle sells 6 a day.\n`;

it("reads a saved answer only in its form's shape, so one in no shape draws from its words and invents no yes", async () => {
  const done = (answer: string, answers: unknown): string => `done: answered\ndoneAt: 2026-11-10T09:00:00.000Z\nanswer: ${JSON.stringify(answer)}\nanswers: ${JSON.stringify(JSON.stringify(answers))}\n`;
  const made = open({
    "q.md": FORM(ONE).replace("level: 2\n", `level: 2\n${done("Ningbo B", { form: "comchatx.options/1", answers: [{ chosen: 5 }] })}`),
    "c.md": CONFIRM("Ship 10 units?", done("No", { form: "comchatx.confirm/1", confirmed: "no" })),
  });
  await settle();
  made.tell("focus", "q.md");
  await settle();
  made.tell("focus", "c.md");
  await settle();
  made.tell("context");
  await settle();
  const all = [...document.querySelectorAll(".t-done p")].map((one) => one.textContent);
  expect(all).toEqual(expect.arrayContaining(["Who ships it?", "You: Ningbo B", "The kettle sells 6 a day.", "You: No"]));
  expect(all).not.toContain("Yes");
});

it("draws the words of a question cx finished for an answer in the chat once under 已处理, with the seller's own words under them", async () => {
  const done = 'done: answered\ndoneAt: 2026-11-10T09:00:00.000Z\nanswer: "Then white first"\n';
  const made = open({ "q.md": `${FORM(ONE).replace("level: 2\n", `level: 2\n${done}`)}\nWhite suits more rooms.\n`, "c.md": CONFIRM("Ship 10 units?", done) });
  await settle();
  for (const file of ["q.md", "c.md"]) { made.tell("focus", file); await settle(); }
  const all = [...document.querySelectorAll(".t-done p")].map((one) => one.textContent);
  for (const words of ["White suits more rooms.", "The kettle sells 6 a day."]) expect(all.filter((one) => one?.includes(words))).toHaveLength(1);
  expect(all.filter((one) => one === "You: Then white first")).toHaveLength(2);
});

it("sends a confirm as its question over the yes, and writes it onto no other question the file holds by then", async () => {
  const made = open({ "c.md": CONFIRM("Ship 10 units?") });
  await settle();
  const sent = made.board.send.getMockImplementation()!;
  made.board.send.mockImplementation(async (...asked) => { made.add("c.md", CONFIRM("Ship 500 units?")); return await sent(...asked); });
  cardOf("c.md").querySelector<HTMLButtonElement>('[data-focus="yes"]')!.click();
  await settle();
  expect(made.board.send).toHaveBeenCalledWith("Ship 10 units?\nYes", { card: "c.md" });
  expect(made.held.get("c.md")!.text).toBe(CONFIRM("Ship 500 units?"));
});

it("keeps the seller's picks, own words and place when the board refuses the send, and across a rewrite of the card's words alone", async () => {
  const made = open({ "q.md": FORM(TWO) });
  await settle();
  const press = (name: string): void => cardOf("q.md").querySelector<HTMLElement>(`[data-focus="${name}"]`)!.click();
  press("o1");
  made.add("q.md", FORM(TWO).replace("Who ships it?", "Who ships it, and when?"));
  made.tell("files");
  await settle();
  expect(cardOf("q.md").querySelector<HTMLInputElement>('[data-focus="o1"]')!.checked).toBe(true);
  press("next");
  press("other");
  const own = cardOf("q.md").querySelector<HTMLInputElement>('[data-focus="own"]')!;
  own.value = "  Keep these words  ";
  own.dispatchEvent(new Event("input"));
  made.refuse["send"] = ["busy"];
  press("main");
  await settle();
  expect(cardOf("q.md").querySelector(".t-fail")).not.toBeNull();
  expect(cardOf("q.md").querySelector(".kit-asked .entry-title")!.textContent).toContain("How many?");
  expect(cardOf("q.md").querySelector<HTMLInputElement>('[data-focus="own"]')!.value).toBe("Keep these words");
  press("previous");
  expect(cardOf("q.md").querySelector<HTMLInputElement>('[data-focus="o1"]')!.checked).toBe(true);
  press("next");
  press("main");
  await settle();
  expect(made.board.send).toHaveBeenLastCalledWith("Which supplier?\nNingbo B\n\nHow many?\nKeep these words", { card: "q.md" });
  expect(made.held.get("q.md")!.text).toContain("done: answered\n");
});

it("keeps the seller's picks, own words and place on a card's own tab when the board refuses the send", async () => {
  const made = open({ "q.md": FORM(TWO) });
  await settle();
  made.tell("file", { path: "board/acct/inbox/q.md", name: "q.md", tab: "inbox", file: "q.md", modified: made.held.get("q.md")!.modified, text: FORM(TWO) });
  await settle();
  const tab = () => document.querySelector<HTMLElement>(".t-page")!;
  const press = (name: string): void => tab().querySelector<HTMLElement>(`[data-focus="${name}"]`)!.click();
  press("o1");
  press("next");
  press("other");
  const own = tab().querySelector<HTMLInputElement>('[data-focus="own"]')!;
  own.value = "Keep these words";
  own.dispatchEvent(new Event("input"));
  made.refuse["send"] = ["busy"];
  press("main");
  await settle();
  expect([tab().querySelector(".t-fail") !== null, tab().querySelector(".kit-asked .entry-title")!.textContent, tab().querySelector<HTMLInputElement>('[data-focus="own"]')!.value]).toEqual([true, "Question 2 of 2: How many?", "Keep these words"]);
  press("previous");
  expect(tab().querySelector<HTMLInputElement>('[data-focus="o1"]')!.checked).toBe(true);
});

it("keeps the newer copy the board handed in while a read was out over the read's older one", async () => {
  const made = open({ "a.md": TELL });
  await settle();
  const at = made.held.get("a.md")!.modified, list = made.board.list.getMockImplementation()!;
  const held = gate();
  made.board.list.mockImplementationOnce(async () => { const rows = await list(); await held.promise; return rows; });
  made.tell("files");
  await settle();
  made.tell("file", { path: "board/acct/inbox/a.md", name: "a.md", tab: "inbox", file: "a.md", modified: at + 60_000, text: "---\ntitle: Storage fees rose again\n---\nUp $52.10 on September.\n" });
  await settle();
  held.release();
  await settle();
  expect(document.querySelector(".t-page h1")?.textContent).toBe("Storage fees rose again");
});

it("draws a done card the board hands in on a cold open, its entry in the done list and so not read by the page", async () => {
  const DONE = "---\ntitle: Old\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.";
  const first = open({ "d.md": DONE });
  await settle();
  const cold = open({ "d.md": DONE, "inbox-done.json": first.held.get("inbox-done.json")!.text });
  cold.tell("file", { path: "board/acct/inbox/d.md", name: "d.md", tab: "inbox", file: "d.md", modified: cold.held.get("d.md")!.modified, text: DONE });
  await settle();
  expect([document.querySelector(".t-page h1")?.textContent, document.querySelector(".t-page .t-page-words")?.textContent]).toEqual(["Old", "Gone."]);
});

it("draws nothing and counts nothing until its first read is whole, and keeps every card it holds and its count while it reads again", async () => {
  const files = { "a.md": TELL, "b.md": ASK, "c.md": "---\ntitle: Third\n---\nx\n" };
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand(files);
  const read = made.board.read.getMockImplementation()!;
  let g = gate();
  made.board.read.mockImplementation(async (file) => { if (file !== "b.md") await g.promise; return await read(file); });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await settle();
  expect([cards(), document.querySelector(".board-empty"), made.board.count.mock.calls]).toEqual([[], null, []]);
  g.release();
  await settle();
  expect(cards()).toHaveLength(3);
  expect(made.board.count.mock.calls).toEqual([[3, "1 to answer, 2 to read"]]);
  g = gate();
  for (const [file, text] of Object.entries(files)) made.add(file, text.replace("x", "y"));
  made.tell("files");
  await settle();
  expect(cards()).toHaveLength(3);
  expect(made.board.count.mock.calls).toHaveLength(1);
  g.release();
  await settle();
  expect(cards()).toHaveLength(3);
});

/** A tab of `n` cards that tell, `c00.md` the oldest, and the page opened on it with its card reads held at `held` until let go. */
function many(n: number, held: (file: string, nth: number) => boolean) {
  const files = Object.fromEntries(Array.from({ length: n }, (_, k) => [`c${String(k).padStart(2, "0")}.md`, `---\ntitle: Card ${k}\n---\nx\n`]));
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand(files);
  const read = made.board.read.getMockImplementation()!;
  const g = gate();
  let nth = 0;
  made.board.read.mockImplementation(async (file) => { if (file.endsWith(".md") && held(file, nth++)) await g.promise; return await read(file); });
  return { made, g, start: () => { Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board }); new Function(KIT)(); new Function(SCRIPT)(); } };
}
const readsOf = (made: Board): string[] => made.board.read.mock.calls.map(([file]) => file);

it("draws the card the board hands it on a tab of its own at once, reads no other card for it, and keeps the cards opened before", async () => {
  const { made, g, start } = many(40, () => true);
  made.add("inbox-opened.json", '{"c01.md":1001}\n');
  const list = made.board.list.getMockImplementation()!;
  const listed = gate();
  made.board.list.mockImplementation(async () => { await listed.promise; return await list(); });
  start();
  made.tell("file", { path: "board/acct/inbox/c05.md", name: "c05.md", tab: "inbox", file: "c05.md", modified: made.held.get("c05.md")!.modified, text: made.held.get("c05.md")!.text });
  await settle();
  expect(document.querySelector(".t-page h1")?.textContent).toBe("Card 5");
  listed.release();
  g.release();
  await settle();
  made.add("c41.md", "---\ntitle: New one\n---\n");
  made.tell("files");
  await settle();
  expect([readsOf(made).filter((file) => file.endsWith(".md")), made.board.list.mock.calls.length, made.board.count.mock.calls]).toEqual([[], 1, []]);
  expect(JSON.parse(made.held.get("inbox-opened.json")!.text)).toEqual({ "c01.md": 1001, "c05.md": made.held.get("c05.md")!.modified });
});

it("draws the skill's own card that asks with options as the questionnaire it describes", async () => {
  const skill = readFileSync(join(ROOT, "skills", "cx-board-tasks", "SKILL.md"), "utf8");
  const example = /```markdown\n(---\n[^`]*questions: [^`]*)```/.exec(skill)![1]!;
  open({ "kettle.md": example });
  await settle();
  expect([...cardOf("kettle.md").querySelectorAll(".kit-option-words")].map((one) => one.textContent)).toEqual(["Yiwu A$3.10 a unit, 12 days", "Ningbo B$3.40 a unit, 6 days", "Another answer"]);
});

it("draws the skill's own yes or no as a confirm, its question with Yes and No, and whole with its title over it", async () => {
  const skill = readFileSync(join(ROOT, "skills", "cx-board-tasks", "SKILL.md"), "utf8");
  const example = /```markdown\n(---\n[^`]*comchatx\.confirm[^`]*)```/.exec(skill)![1]!;
  const made = open({ "kettle.md": example });
  await settle();
  const asked = cardOf("kettle.md").textContent;
  for (const word of ["Lower the price of the blue kettle to $24.99?", "Yes", "No"]) expect(asked).toContain(word);
  made.tell("file", { path: "board/acct/inbox/kettle.md", name: "kettle.md", tab: "inbox", file: "kettle.md", modified: made.held.get("kettle.md")!.modified, text: example });
  await settle();
  const whole = document.querySelector(".t-page")!.textContent;
  for (const word of ["The blue kettle's price", "Lower the price of the blue kettle to $24.99?", "It sells"]) expect(whole).toContain(word);
});

it("takes out, once its press is written, that card's element alone: every other card stays the element it was", async () => {
  open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n", "c.md": "---\ntitle: Third\n---\nz\n", "d.md": ASK });
  await settle();
  const stay = ["b.md", "c.md", "d.md"];
  const before = stay.map(cardOf);
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!.click();
  expect(cardOf("a.md")).not.toBeNull();
  await settle();
  expect(cardOf("a.md")).toBeNull();
  document.querySelector<HTMLButtonElement>(`.t-card[data-file="d.md"] .t-mark:not(.t-copy)`)!.click();
  await settle();
  expect([cardOf("a.md"), cardOf("d.md"), ...stay.slice(0, 2).map((file, at) => cardOf(file) === before[at])]).toEqual([null, null, true, true]);
});

it("keeps the done cards it read in a file of their own, never in inbox.json, and a later page reads a done card the board still gives at that time only once 已处理 is opened", async () => {
  const DONE = "---\ntitle: Old\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.";
  const first = open({ "a.md": TELL, "d.md": DONE });
  await settle();
  const list = first.held.get("inbox-done.json")!.text;
  expect([JSON.parse(list), first.held.has("inbox.json")]).toEqual([{ "d.md": first.held.get("d.md")!.modified }, false]);
  const made = open({ "a.md": TELL, "d.md": DONE, "inbox-done.json": list });
  await settle();
  expect(made.board.read.mock.calls.map(([file]) => file).filter((file) => file !== "inbox-opened.json").sort()).toEqual(["a.md", "inbox-done.json", "inbox-sources.json", "inbox-unsent.json", "inbox.json"]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  document.querySelector<HTMLButtonElement>(".t-week")!.click();
  expect([made.board.read.mock.calls.map(([file]) => file).filter((file) => file === "d.md"), document.querySelector(".t-done .entry-title")?.textContent]).toEqual([["d.md"], "Old"]);
  expect(made.board.write).not.toHaveBeenCalled();
});

it("lands a press held across a files notice between its down and its up: the button pressed is still the one drawn, on a card and on the top bar, in both views", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n" });
  await settle();
  let more = 0;
  const across = async (button: HTMLButtonElement): Promise<void> => {
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    made.add(`new-${more++}.md`, "---\ntitle: Third\n---\nz\n");
    made.tell("files");
    await settle();
    expect(button.isConnected).toBe(true);
    button.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    button.click();
    await settle();
  };
  await across(cardOf("a.md").querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!);
  expect(made.held.get("a.md")!.text).toContain("\ndone: read\n");
  await across(document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!);
  expect(document.querySelector(".t-done .entry-title")?.textContent).toBe("Storage fees rose");
  await across(document.querySelector<HTMLButtonElement>(".t-done .t-open")!);
  expect(document.querySelector(".t-done .t-open")!.getAttribute("aria-expanded")).toBe("true");
  await across(document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!);
  expect([document.querySelector(".t-done"), cards().sort()]).toEqual([null, ["Second tells", ...Array.from({ length: 4 }, () => "Third tells")]]);
});

it("draws 已处理's rows as their files come, newest first, with no line saying nothing is done while they are read", async () => {
  const files = Object.fromEntries(Array.from({ length: 20 }, (_, n) => [`d${String(n).padStart(2, "0")}.md`, `---\ntitle: Done ${n}\ndone: read\ndoneAt: ${ago(24)}\n---\nx\n`]));
  const first = open({ "a.md": TELL, ...files });
  await settle();
  const made = open({ "a.md": TELL, ...files, "inbox-done.json": first.held.get("inbox-done.json")!.text });
  await settle();
  const read = made.board.read.getMockImplementation()!;
  let release: () => void = () => {};
  const rest = new Promise<void>((done) => { release = done; });
  let reads = 0;
  made.board.read.mockImplementation(async (file) => { if (file.startsWith("d") && reads++ >= 16) await rest; return await read(file); });
  const titles = (): string[] => [...document.querySelectorAll(".t-done .entry-title")].map((one) => one.textContent ?? "").sort();
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  expect([titles(), document.querySelector(".board-empty")]).toEqual([[], null]);
  await settle();
  expect([titles(), document.querySelector(".board-empty")]).toEqual([Array.from({ length: 16 }, (_, n) => `Done ${n + 4}`).sort(), null]);
  release();
  await settle();
  expect(titles()).toHaveLength(20);
});

it("never writes inbox.json for a done card: the grouping another page chose on the same board stands when this page reads a card done", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n" });
  await settle();
  made.add("inbox.json", `${JSON.stringify({ by: "date", in: "level" })}\n`);
  made.add("a.md", `${TELL.replace("---\nUp", `done: read\ndoneAt: ${ago(1)}\n---\nUp`)}`);
  made.tell("files");
  await settle();
  expect([JSON.parse(made.held.get("inbox.json")!.text), made.held.has("inbox-done.json")]).toEqual([{ by: "date", in: "level" }, true]);
  expect(made.board.write.mock.calls.map(([file]) => file)).toEqual(["inbox-done.json"]);
});

it("keeps the stored grouping when its first read of inbox.json is refused, and reads every file when the done list is refused", async () => {
  const DONE = "---\ntitle: Old\ndone: read\ndoneAt: 2026-10-20T08:00:00.000Z\n---\nGone.";
  const first = open({ "a.md": TELL, "d.md": DONE });
  await settle();
  const list = first.held.get("inbox-done.json")!.text;
  document.body.replaceChildren();
  const stored = `${JSON.stringify({ by: "date", in: "level" })}\n`;
  document.documentElement.dataset["locale"] = "en";
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  const made = stand({ "a.md": TELL, "d.md": DONE, "inbox.json": stored, "inbox-done.json": list });
  const read = made.board.read.getMockImplementation()!;
  made.board.read.mockImplementation(async (file) => { if (file.endsWith(".json")) throw new Error("box_not_running"); return await read(file); });
  Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
  new Function(KIT)();
  new Function(SCRIPT)();
  await settle();
  expect(made.held.get("inbox.json")!.text).toBe(stored);
  expect(made.board.read.mock.calls.map(([file]) => file).filter((file) => file.endsWith(".md")).sort()).toEqual(["a.md", "d.md"]);
});

it("keeps the page's width and the top bar as they were when a second card or a second done row arrives, so a press held on 已处理 or 返回 lands", async () => {
  const made = open({ "a.md": TELL, "d.md": `---\ntitle: Old\ndone: read\ndoneAt: ${ago(24)}\n---\nGone.` });
  await settle();
  const page = document.getElementById("page")!;
  // The page's width is its stylesheet's one rule for #page: no class it takes sizes it.
  expect(STYLES.match(/#page[.:][^{]*\{[^}]*max-width/g)).toBeNull();
  const across = async (file: string, text: string): Promise<void> => {
    const button = document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!, bar = button.parentElement, width = page.classList.contains("t-wide");
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    made.add(file, text);
    made.tell("files");
    await settle();
    expect(button.isConnected).toBe(true);
    expect(document.querySelector(".t-top") === bar).toBe(true);
    expect(page.classList.contains("t-wide")).toBe(width);
    button.click();
    await settle();
  };
  await across("b.md", "---\ntitle: Second\n---\ny\n");
  expect(document.querySelector(".t-done .entry-title")?.textContent).toBe("Old");
  await across("e.md", `---\ntitle: Older\ndone: read\ndoneAt: ${ago(48)}\n---\nGone.`);
  expect([document.querySelector(".t-done"), cards().sort()]).toEqual([null, ["Second tells", "Storage fees rose tells"]]);
});

it("reads the done files newest first across every folder, so the newest done row is in the first wave", async () => {
  const flat = Object.fromEntries(Array.from({ length: 16 }, (_, n) => [`d${String(n).padStart(2, "0")}.md`, `---\ntitle: Done ${n}\ndone: read\ndoneAt: ${ago(72)}\n---\nx\n`]));
  const files = { "a.md": TELL, ...flat, "done/new.md": `---\ntitle: Newest\ndone: read\ndoneAt: ${ago(1)}\n---\nx\n` };
  const first = open(files);
  await settle();
  const made = open({ ...files, "inbox-done.json": first.held.get("inbox-done.json")!.text });
  await settle();
  const read = made.board.read.getMockImplementation()!;
  let reads = 0;
  made.board.read.mockImplementation(async (file) => { if (file.endsWith(".md") && reads++ >= 16) await new Promise(() => {}); return await read(file); });
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect([...document.querySelectorAll(".t-done .entry-title")].map((one) => one.textContent)).toContain("Newest");
});


it("copies a card's title and words at its corner, says 已复制 by a tick for a moment, and says nothing where the clipboard is refused", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  open({ "a.md": TELL }, "zh");
  await vi.advanceTimersByTimeAsync(0);
  const press = (): HTMLButtonElement => cardOf("a.md").querySelector<HTMLButtonElement>(".t-copy")!;
  expect([press().getAttribute("aria-label"), press().title]).toEqual(["复制“Storage fees rose”", "复制"]);
  press().click();
  await vi.advanceTimersByTimeAsync(50);
  expect([writeText.mock.calls[0]![0], press().getAttribute("aria-label"), heard(), document.activeElement === press()]).toEqual(["Storage fees rose\n\nUp $41.20 on August.", "已复制", "已复制", true]);
  await vi.advanceTimersByTimeAsync(1_450);
  expect(press().getAttribute("aria-label")).toBe("复制“Storage fees rose”");
  writeText.mockRejectedValueOnce(new Error("NotAllowedError"));
  press().click();
  await vi.advanceTimersByTimeAsync(0);
  expect(press().getAttribute("aria-label")).toBe("复制“Storage fees rose”");
});

it("quotes a card whole at its corner, 引用 before 复制, where a chat takes a quote, and draws no 引用 where none does", async () => {
  const quote = vi.fn(async (_given: unknown) => "quoted");
  const made = open({ "a.md": TELL, "b.md": ASK }, "zh", { quote, context: { theme: "light", locale: "zh", width: 400, quote: true } });
  await settle();
  const marks = (file: string): string[] => [...cardOf(file).querySelectorAll<HTMLButtonElement>(".t-mark")].map((one) => one.getAttribute("aria-label")!);
  expect(marks("a.md").slice(0, 2)).toEqual(["引用“Storage fees rose”", "复制“Storage fees rose”"]);
  expect(marks("b.md").slice(0, 2)).toEqual(["引用“Restock the blue kettle?”", "复制“Restock the blue kettle?”"]);
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-quote")!.click();
  expect(quote.mock.calls).toEqual([[{ text: "Storage fees rose\n\nUp $41.20 on August.", card: "a.md", title: "Storage fees rose", whole: true }]]);
  expect(made.held.get("a.md")!.text).toBe(TELL);

  made.board.context = { theme: "light", locale: "zh", width: 400, quote: false };
  made.tell("context", made.board.context);
  await settle();
  expect(cardOf("a.md").querySelector(".t-quote")).toBeNull();
});

it("quotes a long card whole, its title and words as they stand: the board holds a quote to what a card holds", async () => {
  const quote = vi.fn(async (_given: unknown) => "quoted");
  const title = "Storage fees ".repeat(8).trim(), body = "Up on August. ".repeat(220).trim();
  open({ "long.md": `---\ntitle: ${title}\n---\n${body}\n` }, "zh", { quote, context: { theme: "light", locale: "zh", width: 400, quote: true } });
  await settle();
  cardOf("long.md").querySelector<HTMLButtonElement>(".t-quote")!.click();
  expect(quote.mock.calls).toEqual([[{ text: `${title}\n\n${body}`, card: "long.md", title, whole: true }]]);
});

it("opens a card's urgency menu at its mark or by ↓, writes the one picked into the card's head with the card's own time, and moves the card", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n" });
  await settle();
  expect(cards()).toEqual(["Second tells", "Storage fees rose tells"]);
  const mark = (): HTMLButtonElement => cardOf("a.md").querySelector<HTMLButtonElement>("button.t-level")!;
  mark().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".t-levels [role=menuitemradio]")];
  expect([items().map((one) => `${one.textContent}${one.getAttribute("aria-checked") === "true" ? " ✓" : ""}`), document.activeElement === items()[2]]).toEqual([["Very urgent", "Urgent", "Routine ✓"], true]);
  document.querySelector(".t-levels")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect([items(), document.activeElement === mark()]).toEqual([[], true]);
  mark().click();
  items()[0]!.click();
  expect([cards(), document.activeElement === mark()]).toEqual([["Storage fees rose tells", "Second tells"], true]);
  await settle();
  await vi.waitFor(() => expect(heard()).toBe("Urgency: very urgent"));
  expect(made.held.get("a.md")!.text).toBe("---\ntitle: Storage fees rose\nlevel: 3\nwritten: 1970-01-01T00:00:01.000Z\n---\nUp $41.20 on August.\n");
  expect(cardOf("a.md").querySelector("time")!.getAttribute("datetime")).toBe("1970-01-01T00:00:01.000Z");
  mark().click();
  document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(items()).toEqual([]);
});

it("marks a card not yet opened, opens it on its own tab at its title, keeps it opened in inbox-opened.json, and marks it again when cx writes it again", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n" });
  await settle();
  const name = (file: string): HTMLButtonElement => cardOf(file).querySelector<HTMLButtonElement>(".t-name")!;
  expect([cardOf("a.md").classList.contains("t-new"), name("a.md").getAttribute("aria-label")]).toEqual([true, "Storage fees rose, unread"]);
  name("a.md").click();
  await settle();
  expect([made.asked.filter(([verb]) => verb === "open"), cardOf("a.md").classList.contains("t-new"), name("a.md").getAttribute("aria-label"), cardOf("b.md").classList.contains("t-new")]).toEqual([[["open", "a.md"]], false, null, true]);
  expect(JSON.parse(made.held.get("inbox-opened.json")!.text)).toEqual({ "a.md": made.held.get("a.md")!.modified });
  cardOf("a.md").querySelector<HTMLButtonElement>("button.t-level")!.click();
  document.querySelectorAll<HTMLButtonElement>(".t-levels [role=menuitemradio]")[1]!.click();
  await settle();
  expect([cardOf("a.md").classList.contains("t-new"), JSON.parse(made.held.get("inbox-opened.json")!.text)]).toEqual([false, { "a.md": made.held.get("a.md")!.modified }]);
  made.add("a.md", "---\ntitle: Storage fees rose\n---\nUp $52.00 on September.\n");
  made.tell("files");
  await settle();
  expect(cardOf("a.md").classList.contains("t-new")).toBe(true);
  const later = open({ "a.md": TELL, "inbox-opened.json": '{"a.md":1000}\n' });
  await settle();
  expect([cardOf("a.md").classList.contains("t-new"), later.board.write.mock.calls.length]).toEqual([false, 0]);
});

it("groups by whether a card was opened, unread first, and orders by it, the unread first and each part newest first", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n", "c.md": "---\ntitle: Third\n---\nz\n", "inbox-opened.json": '{"b.md":1001}\n' });
  await settle();
  document.querySelector<HTMLButtonElement>("#sort-by")!.click();
  document.querySelectorAll<HTMLButtonElement>("#sort-by-menu [role=menuitemradio]")[3]!.click();
  await settle();
  expect([[...document.querySelectorAll(".t-heads h2, .t-col > h2")].map((one) => one.textContent), cards()]).toEqual([["Unread2", "Read1"], ["Third tells", "Storage fees rose tells", "Second tells"]]);
  expect(made.held.get("inbox.json")!.text).toBe('{"by":"read","in":"level","ins":{}}\n');
  document.querySelector<HTMLButtonElement>("#sort-by")!.click();
  document.querySelectorAll<HTMLButtonElement>("#sort-by-menu [role=menuitemradio]")[0]!.click();
  document.querySelector<HTMLButtonElement>("#sort-in")!.click();
  const ways = [...document.querySelectorAll<HTMLElement>("#sort-in-menu [role=menuitemradio]")];
  expect(ways.map((one) => one.textContent)).toContain("Unread");
  ways.find((one) => one.textContent === "Unread")!.click();
  await settle();
  expect(cards()).toEqual(["Third tells", "Storage fees rose tells", "Second tells"]);
});

it("brings back with each grouping the ordering the seller chose under it, kept in inbox.json beside the pair in force a page that knows only the pair reads", async () => {
  const made = open({ "a.md": TELL, "b.md": "---\ntitle: Second\n---\ny\n", "inbox-opened.json": '{"b.md":1001}\n' });
  await settle();
  const presses = (): (string | null)[] => [...document.querySelectorAll(".t-sortbtn")].map((press) => press.getAttribute("aria-label"));
  const pick = async (menu: "by" | "in", name: string): Promise<void> => {
    document.querySelector<HTMLButtonElement>(`#sort-${menu}`)!.click();
    [...document.querySelectorAll<HTMLElement>(`#sort-${menu}-menu [role=menuitemradio]`)].find((one) => one.textContent === name)!.click();
    await settle();
  };
  await pick("in", "Unread");
  await pick("by", "Unread");
  // Ordered by unread while grouped by it means nothing: the grouping's own ordering stands in for it.
  expect(presses()).toEqual(["Grouping: Unread", "Ordering: Urgency"]);
  await pick("by", "Type");
  expect(presses()).toEqual(["Grouping: Type", "Ordering: Unread"]);
  await pick("by", "Date");
  await pick("in", "Type");
  await pick("by", "Type");
  expect(presses()).toEqual(["Grouping: Type", "Ordering: Unread"]);
  await pick("by", "Date");
  expect(presses()).toEqual(["Grouping: Date", "Ordering: Type"]);
  const kept = JSON.parse(made.held.get("inbox.json")!.text);
  expect(kept).toEqual({ by: "time", in: "kind", ins: { kind: "read", time: "kind" } });
  // A later page reads it whole; one whose file holds only the pair, as an older page writes it, reads the pair.
  open({ "a.md": TELL, "inbox.json": `${JSON.stringify({ ...kept, by: "kind", in: "level" })}\n` });
  await settle();
  expect(presses()).toEqual(["Grouping: Type", "Ordering: Unread"]);
  open({ "a.md": TELL, "inbox.json": '{"by":"kind","in":"time"}\n' });
  await settle();
  expect(presses()).toEqual(["Grouping: Type", "Ordering: Newest"]);
});

it("keeps a card opened at its title where it stood under 类型 and 未读, its dot gone, until a press of the ordering or 已处理 takes the order again", async () => {
  open({ "a.md": "---\ntitle: First\n---\nx\n", "b.md": "---\ntitle: Second\n---\ny\n", "c.md": "---\ntitle: Third\n---\nz\n", "inbox.json": '{"by":"kind","in":"read"}\n' });
  await settle();
  const rows = (): (string | null)[] => [...document.querySelectorAll(".t-card")].map((one) => one.getAttribute("data-file"));
  expect(rows()).toEqual(["c.md", "b.md", "a.md"]);
  cardOf("c.md").querySelector<HTMLButtonElement>(".t-name")!.click();
  await settle();
  expect([rows(), cardOf("c.md").classList.contains("t-new"), cardOf("b.md").classList.contains("t-new")]).toEqual([["c.md", "b.md", "a.md"], false, true]);
  document.querySelector<HTMLButtonElement>("#sort-in")!.click();
  [...document.querySelectorAll<HTMLElement>("#sort-in-menu [role=menuitemradio]")].find((one) => one.textContent === "Unread")!.click();
  await settle();
  expect(rows()).toEqual(["b.md", "a.md", "c.md"]);
  cardOf("b.md").querySelector<HTMLButtonElement>(".t-name")!.click();
  await settle();
  expect(rows()).toEqual(["b.md", "a.md", "c.md"]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect(rows()).toEqual(["a.md", "c.md", "b.md"]);
});

it("keeps each question's words in the title press of a card that asks with several, as the seller turns from one to the next", async () => {
  const made = open({ "q.md": FORM(TWO) });
  await settle();
  const title = (): Element => cardOf("q.md").querySelector(".kit-asked > .entry-title")!;
  expect([title().querySelector(".t-name")?.textContent, title().querySelectorAll(".t-name").length]).toEqual(["Question 1 of 2: Which supplier?", 1]);
  cardOf("q.md").querySelectorAll<HTMLInputElement>(".kit-option input")[0]!.click();
  cardOf("q.md").querySelector<HTMLButtonElement>(".kit-asked-foot .primary")!.click();
  await settle();
  expect([title().querySelector(".t-name")?.textContent, title().querySelectorAll(".t-name").length]).toEqual(["Question 2 of 2: How many?", 1]);
  title().querySelector<HTMLButtonElement>(".t-name")!.click();
  expect(made.asked.filter(([verb]) => verb === "open")).toEqual([["open", "q.md"]]);
});

it("draws a card that asks with options or a confirmation whole on a tab of its own: its title and its words, and its question under them", async () => {
  for (const [file, text, question] of [["q.md", FORM(ONE), "Which supplier?"], ["c.md", CONFIRM("Order 400 more?"), "Order 400 more?"]] as const) {
    const made = open({ [file]: text }, "en", { markdown: async (words: string) => `<p>${words.trim()}</p>` });
    await settle();
    made.tell("file", { path: `board/acct/inbox/${file}`, name: file, tab: "inbox", file, modified: made.held.get(file)!.modified, text });
    await settle();
    const page = document.querySelector<HTMLElement>(".t-page")!;
    expect([page.querySelector("h1")?.textContent, page.querySelector(".t-page-words")?.textContent, page.querySelector(".kit-asked .entry-title")?.textContent, page.querySelector(".kit-asked") !== null])
      .toEqual([file === "q.md" ? "Pick a supplier" : "Order 400 more?", file === "q.md" ? "Who ships it?" : "The kettle sells 6 a day.", question, true]);
  }
});

it("draws the newer file the board hands it for a card it already holds", async () => {
  const made = open({ "a.md": TELL });
  await settle();
  const at = made.held.get("a.md")!.modified;
  made.tell("file", { path: "board/acct/inbox/a.md", name: "a.md", tab: "inbox", file: "a.md", modified: at, text: TELL });
  await settle();
  made.tell("file", { path: "board/acct/inbox/a.md", name: "a.md", tab: "inbox", file: "a.md", modified: at + 60_000, text: "---\ntitle: Storage fees rose again\n---\nUp $52.10 on September.\n" });
  await settle();
  expect(document.querySelector(".t-page h1")?.textContent).toBe("Storage fees rose again");
});

it("draws the whole card the board hands it on a tab of its own, titled by the card's head, its words under the board's rules for a read whole, and answers it there", async () => {
  const made = open({ "b.md": ASK }, "en", { markdown: async (text: string) => `<p>${text.trim()}</p>` });
  await settle();
  made.tell("file", { path: "board/acct/inbox/b.md", name: "b.md", tab: "inbox", file: "b.md", modified: made.held.get("b.md")!.modified, text: ASK });
  await settle();
  const page = document.querySelector<HTMLElement>(".t-page")!;
  expect([page.querySelector("h1")!.textContent, page.querySelector(".t-page-words")!.classList.contains("markdown-body"), document.querySelectorAll(".t-card:not(.t-page)").length]).toEqual(["Restock the blue kettle?", true, 0]);
  expect(JSON.parse(made.held.get("inbox-opened.json")!.text)).toEqual({ "b.md": made.held.get("b.md")!.modified });
  const field = page.querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  field.value = "Twenty";
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await settle();
  expect([made.board.send.mock.calls[0], made.held.get("b.md")!.text]).toEqual([["Twenty", { card: "b.md" }], expect.stringContaining("\ndone: answered\n")]);
});

// The card is one height, so in the questionnaire's column a part that may shrink gives up height its words still take: the title, held
// at its least height, drew its second line under the level and the time. Only the options shrink and scroll, as on every card only
// the words do.
it("keeps a card that asks with options from shrinking any part of its questionnaire but the options", async () => {
  const style = document.createElement("style");
  style.textContent = `${readFileSync(join(ROOT, "node_modules", "@comchatx", "cx-board", "kit", "kit.css"), "utf8")}\n${STYLES}`;
  document.head.append(style);
  try {
    open({ "q.md": FORM(ONE).replace("title: Pick a supplier", "title: Which of these should I turn into a change proposal for the blue kettle's listing?") });
    await settle();
    const parts = [...cardOf("q.md").querySelectorAll<HTMLElement>(".kit-asked > *")];
    expect(parts.map((one) => one.className)).toEqual(expect.arrayContaining(["entry-title", "t-under", "kit-options"]));
    expect(parts.map((one) => [one.className, getComputedStyle(one).flexShrink])).toEqual(parts.map((one) => [one.className, one.classList.contains("kit-options") ? "1" : "0"]));
  } finally {
    style.remove();
  }
});

// Who looks and who shares the board, as the platform tells a page (`cxBoard.context`): an organisation of three.
const PEOPLE = [{ person: "acct-ada", name: "Ada Lovelace", letter: "A" }, { person: "acct-li", name: "李娜", letter: "李" }, { person: "acct-wang", name: "王伟", letter: "王" }];
const own = { theme: "light", locale: "en", width: 400, quote: false, board: "own", person: "acct-ada", people: PEOPLE, organization: { letter: "E" } };
const org = { ...own, board: "organization" };

it("moves a card of one's own Inbox to the organisation's by the package's command on the presser's pi, the key the organisation's letter, and hands the keyboard to the next card's key", async () => {
  const command = vi.fn(async () => "handled");
  const { asked } = open({ "a.md": TELL, "b.md": ASK, "c.md": FORM(ONE) }, "en", { context: own, command });
  await settle();
  const keys = [...document.querySelectorAll<HTMLButtonElement>(".t-card .t-move")];
  expect(keys.map((one) => [one.closest<HTMLElement>(".t-card")!.dataset["file"], one.title, one.getAttribute("aria-label"), one.textContent])).toEqual([
    ["c.md", "Move to organisation board", "Move to organisation board “Pick a supplier”", "E"],
    ["b.md", "Move to organisation board", "Move to organisation board “Restock the blue kettle?”", "E"],
    ["a.md", "Move to organisation board", "Move to organisation board “Storage fees rose”", "E"],
  ]);
  // It stands first among the keys at a card's corner.
  expect(cardOf("a.md").querySelector(".t-acts")!.firstElementChild!.classList.contains("t-move")).toBe(true);
  cardOf("b.md").querySelector<HTMLButtonElement>(".t-move")!.click();
  await settle();
  expect(command.mock.calls).toEqual([["move", "b.md"]]);
  expect(cardOf("b.md")).toBeNull();
  await vi.waitFor(() => expect(heard()).toBe("Moved to organisation board"));
  expect(document.activeElement).toBe(cardOf("a.md").querySelector(".t-move"));
  // The page writes nothing of the card's itself: the move is the command's.
  expect(asked.filter(([verb, file]) => verb === "write" && file === "b.md")).toEqual([]);
});

it("keeps a card where the command is refused, and draws no move key on the organisation's board, outside an organisation, or where the board calls no command", async () => {
  const command = vi.fn(async () => { throw new Error("command_error: no"); });
  open({ "a.md": TELL }, "en", { context: own, command });
  await settle();
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-move")!.click();
  await settle();
  await new Promise((done) => setTimeout(done, 100));
  // Refused, the card stays with its key at rest and the keyboard on it, and nothing is said, as a refused ✓ or dismiss leaves its card.
  expect(cardOf("a.md")).not.toBeNull();
  expect(cardOf("a.md").querySelector<HTMLButtonElement>(".t-move")!.disabled).toBe(false);
  expect(document.activeElement).toBe(cardOf("a.md").querySelector(".t-move"));
  expect(heard()).toBe("");
  expect(document.querySelector("[role=alert]")).toBeNull();
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-move")!.click();
  await settle();
  expect(command.mock.calls).toEqual([["move", "a.md"], ["move", "a.md"]]);
  for (const [context, asks] of [[org, { command }], [{ ...own, organization: undefined }, { command }], [own, {}]] as const) {
    open({ "a.md": TELL, "c.md": FORM(ONE) }, "en", { context, ...asks });
    await settle();
    expect(document.querySelectorAll(".t-move").length).toBe(0);
  }
});

it("writes who answered, finished or dismissed a card into its head with the mark, and takes it out with the mark at Undo", async () => {
  const { held } = open({ "a.md": TELL, "b.md": ASK, "c.md": "---\ntitle: Dismiss me\nasks: true\n---\n" }, "en", { context: org });
  await settle();
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-acts .t-mark:last-child")!.click();
  await settle();
  expect(held.get("a.md")!.text).toMatch(/^---\ntitle: Storage fees rose\ndone: read\ndoneAt: .+\nby: "acct-ada"\nwritten: .+\n---\n/);
  const field = cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  field.value = "Yes, 200.";
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  await settle();
  expect(held.get("b.md")!.text).toContain('\nby: "acct-ada"\n');
  cardOf("c.md").querySelector<HTMLButtonElement>(":scope > .t-mark")!.click();
  await settle();
  expect(held.get("c.md")!.text).toContain('\ndone: dismissed\n');
  expect(held.get("c.md")!.text).toContain('\nby: "acct-ada"\n');
  document.querySelector<HTMLButtonElement>(".t-gone button")!.click();
  await settle();
  expect(held.get("c.md")!.text).not.toMatch(/\n(by|done):/);
});

it("writes no one into a mark where the board does not say who looks", async () => {
  const { held } = open({ "a.md": TELL });
  await settle();
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-acts .t-mark:last-child")!.click();
  await settle();
  expect(held.get("a.md")!.text).toContain("\ndone: read\n");
  expect(held.get("a.md")!.text).not.toContain("\nby:");
});

it("marks on the organisation's board who moved a card there and who answered, finished or dismissed one, by their letter and name, and on one's own board no one", async () => {
  const files = {
    "moved.md": "---\ntitle: Three new reviews say it runs small\naddedBy: \"acct-li\"\n---\n",
    "mine.md": "---\ntitle: The cart is back\naddedBy: \"acct-ada\"\n---\n",
    "x.md": `---\ntitle: Match the price?\nasks: true\ndone: answered\ndoneAt: ${ago(2)}\nanswer: "Yes"\nby: "acct-wang"\n---\n`,
    "y.md": `---\ntitle: Fees rose\ndone: read\ndoneAt: ${ago(3)}\nby: "acct-li"\n---\n`,
    "z.md": `---\ntitle: Old stock\ndone: dismissed\ndoneAt: ${ago(4)}\nby: "acct-ada"\n---\n`,
    "gone.md": `---\ntitle: By someone who left\ndone: read\ndoneAt: ${ago(5)}\nby: "acct-left"\n---\n`,
  };
  const marks = (): (string | null)[][] => [...document.querySelectorAll<HTMLElement>(".t-who")].map((one) => [one.textContent, one.title, one.getAttribute("aria-label")]);
  open(files, "en", { context: org });
  await settle();
  expect(marks().sort()).toEqual([["A", "Added by Ada Lovelace", "Added by Ada Lovelace"], ["李", "Added by 李娜", "Added by 李娜"]]);
  // It stands in the line under the title, before the time.
  expect(cardOf("moved.md").querySelector(".t-meta > .t-who + .t-when")).not.toBeNull();
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect(marks()).toEqual([["王", "王伟", "王伟"], ["李", "李娜", "李娜"], ["A", "Ada Lovelace", "Ada Lovelace"]]);
  expect([...document.querySelectorAll(".t-done .t-when")].map((one) => one.textContent)).toEqual([expect.stringMatching(/^王Answered · /), expect.stringMatching(/^李Done · /), expect.stringMatching(/^ADismissed · /), expect.stringMatching(/^Done · /)]);
  // An answer opened names who gave it, not "You".
  document.querySelector<HTMLButtonElement>(".t-done .t-open")!.click();
  await settle();
  expect(document.querySelector(".t-yours")?.textContent).toBe("王伟: Yes");

  open(files, "zh", { context: { ...org, locale: "zh" } });
  await settle();
  expect(cardOf("moved.md").querySelector(".t-who")!.getAttribute("aria-label")).toBe("由李娜添加");
  expect(cardOf("mine.md").querySelector(".t-who")!.getAttribute("aria-label")).toBe("由 Ada Lovelace 添加");

  open(files, "en", { context: own, command: vi.fn() });
  await settle();
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect(marks()).toEqual([]);
  document.querySelector<HTMLButtonElement>(".t-done .t-open")!.click();
  await settle();
  expect(document.querySelector(".t-yours")?.textContent).toBe("You: Yes");
});

it("stands the move key on a card that asks with options a key's width in from 引用, apart from ×, and gives the question the room of four keys", async () => {
  const style = document.createElement("style");
  style.textContent = `${readFileSync(join(ROOT, "node_modules", "@comchatx", "cx-board", "kit", "kit.css"), "utf8")}\n${STYLES}`;
  document.head.append(style);
  try {
    open({ "q.md": FORM(ONE) }, "en", { context: { ...own, quote: true }, command: vi.fn(), quote: vi.fn() });
    await settle();
    const card = cardOf("q.md");
    const right = (one: string) => getComputedStyle(card.querySelector<HTMLElement>(one)!).right;
    const x = [...card.querySelectorAll<HTMLElement>(":scope > .t-mark")].find((one) => !/t-(move|quote|copy)/.test(one.className))!;
    // The theme's values are not loaded here, so each place is read by its calc: the keys a place stands in from the corner.
    const keys = (value: string) => /(\d) \*/.exec(value)?.[1] ?? "0";
    expect([right(".t-move"), right(".t-quote"), getComputedStyle(x).right].map(keys)).toEqual(["3", "2", "0"]);
    expect(keys(getComputedStyle(card.querySelector<HTMLElement>(".kit-asked > .entry-title")!).paddingRight)).toBe("4");
  } finally {
    style.remove();
  }
});

it("names on the organisation's board only who it knows gave an answer: 你 for the looker's own, a member by name, and no one for one it does not know", async () => {
  const done = (file: string, by: string) => `---\ntitle: ${file}\nasks: true\ndone: answered\ndoneAt: ${ago(2)}\nanswer: "No"\nby: "${by}"\n---\n`;
  const files = { "mine.md": done("mine.md", "acct-ada"), "theirs.md": done("theirs.md", "acct-wang"), "left.md": done("left.md", "acct-left") };
  const answers = async (): Promise<Record<string, string | null>> => {
    document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
    await settle();
    for (const one of document.querySelectorAll<HTMLButtonElement>(".t-done .t-open")) { one.click(); await settle(); }
    return Object.fromEntries([...document.querySelectorAll(".t-done")].map((row) => [row.querySelector(".entry-title")!.textContent!, row.querySelector(".t-yours")?.textContent ?? null]));
  };
  open(files, "en", { context: org });
  await settle();
  expect(await answers()).toEqual({ "mine.md": "You: No", "theirs.md": "王伟: No", "left.md": "No" });
  // The people not read yet: no one is named but the looker.
  open(files, "en", { context: { ...org, people: [] } });
  await settle();
  expect(await answers()).toEqual({ "mine.md": "You: No", "theirs.md": "No", "left.md": "No" });
  // One's own board says 你 as it always has.
  open(files, "en", { context: own, command: vi.fn() });
  await settle();
  expect(await answers()).toEqual({ "mine.md": "You: No", "theirs.md": "You: No", "left.md": "You: No" });
});

it("writes nothing onto a card another member marked first, and draws it as that member left it", async () => {
  const made = open({ "a.md": TELL, "b.md": ASK }, "en", { context: org });
  await settle();
  const at = ago(0.1);
  const first = (by: string, how: string, text: string) => text.replace("---\n", `---\ndone: ${how}\ndoneAt: ${at}\nby: "${by}"\n`);
  // Wang marks the card that tells done, and Li dismisses the one that asks, between this page's read and its presses.
  made.add("a.md", first("acct-wang", "read", TELL));
  made.add("b.md", first("acct-li", "dismissed", ASK));
  // The board says the tab changed; the page has not drawn it yet when the presses come.
  const list = made.board.list.getMockImplementation()!;
  let pass!: () => void;
  made.board.list.mockImplementationOnce(async () => { await new Promise<void>((done) => { pass = done; }); return list(); });
  made.tell("files");
  await settle();
  cardOf("a.md").querySelector<HTMLButtonElement>(".t-acts .t-mark:last-child")!.click();
  await settle();
  cardOf("b.md").querySelector<HTMLButtonElement>(":scope > .t-mark")!.click();
  await settle();
  expect(made.asked.filter(([verb]) => verb === "write").map(([, file]) => file)).toEqual([]);
  expect([made.held.get("a.md")!.text, made.held.get("b.md")!.text]).toEqual([first("acct-wang", "read", TELL), first("acct-li", "dismissed", ASK)]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  pass();
  await settle();
  expect([...document.querySelectorAll(".t-done .t-when")].map((one) => one.textContent!.replace(/ · .*/, "")).sort()).toEqual(["李Dismissed", "王Done"]);
});

it("sends nothing and writes nothing where a stale page answers a card a colleague already answered, and shows that answer", async () => {
  const made = open({ "b.md": ASK }, "en", { context: { ...org, person: "acct-li" } });
  await settle();
  // Ada answered on her page a while ago; Li's page has not read the tab since.
  made.add("b.md", ASK.replace("---\n", `---\ndone: answered\ndoneAt: ${ago(5)}\nanswer: "Twenty units"\nby: "acct-ada"\n`));
  const field = cardOf("b.md").querySelector<HTMLTextAreaElement>(".cx-box textarea")!;
  field.value = "Sixty units";
  cardOf("b.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  await settle();
  expect([made.board.send.mock.calls.length, made.board.write.mock.calls.length, heard()]).toEqual([0, 0, ""]);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  document.querySelector<HTMLButtonElement>(".t-done .t-open")!.click();
  await settle();
  expect(document.querySelector(".t-done .t-yours")!.textContent).toBe("Ada Lovelace: Twenty units");
});

it("names by their letter a member the board gives no name, in both languages: the added mark, the done mark and the answer, never undefined", async () => {
  const files = {
    "moved.md": "---\ntitle: Three new reviews say it runs small\naddedBy: \"acct-sam\"\n---\n",
    "x.md": `---\ntitle: Match the price?\nasks: true\ndone: answered\ndoneAt: ${ago(2)}\nanswer: "Yes"\nby: "acct-sam"\n---\n`,
  };
  const people = [...PEOPLE, { person: "acct-sam", letter: "S" }];
  const mark = (place: Element) => { const one = place.querySelector<HTMLElement>(".t-who")!; return [one.textContent, one.title, one.getAttribute("aria-label")]; };
  for (const [locale, added, colon] of [["en", "Added by S", ": "], ["zh", "由 S 添加", "："]] as const) {
    open(files, locale, { context: { ...org, locale, people } });
    await settle();
    expect(mark(cardOf("moved.md"))).toEqual(["S", added, added]);
    document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
    await settle();
    expect(mark(document.querySelector(".t-done")!)).toEqual(["S", "S", "S"]);
    document.querySelector<HTMLButtonElement>(".t-done .t-open")!.click();
    await settle();
    expect(document.querySelector(".t-yours")!.textContent).toBe(`S${colon}Yes`);
  }
});

const ASKED = "---\nasked: [\"How many blue kettles are left?\",\"And the red one?\"]\ntitle: \"40 and 12\"\n---\n\nBlue 40, red 12.\n";
const endedCard = (ended: string, extra = ""): string => `---\nasked: ["Count the red kettles"]\nended: "${ended}"\n${extra}title: "Count the red kettles"\n---\n`;

it("draws what the seller asked over the card's title, a line a question, each said to a screen reader after 「你问：」; a card with none draws no line", async () => {
  open({ "a.md": ASKED, "b.md": TELL }, "zh");
  await settle();
  const lines = [...cardOf("a.md").querySelectorAll(".t-qs > .t-q")];
  expect(lines.map((one) => one.textContent)).toEqual(["你问：How many blue kettles are left?", "你问：And the red one?"]);
  expect([lines[0]!.querySelector(".t-hide")!.textContent, cardOf("a.md").firstElementChild!.className, cardOf("a.md").getAttribute("style"), cardOf("b.md").querySelector(".t-qs")]).toEqual(["你问：", "t-qs", "--t-qn: 2", null]);
  expect(cardOf("a.md").querySelector(".entry-title")!.textContent).toBe("40 and 12");
});

it("draws a card with no answer as the chat said that run: the question its title, the chat's line its words, 重试 after a Stop or an error and no key after an answer cut short or a conversation too long; no 引用 or 复制", async () => {
  open({ "s.md": endedCard("stopped"), "e.md": endedCard("error"), "c.md": endedCard("cut"), "t.md": endedCard("tooLong", "model: \"Big One\"\n") }, "zh");
  await settle();
  const said = (file: string) => [cardOf(file).querySelector(".entry-title")!.textContent, cardOf(file).querySelector(".t-ended-words")!.textContent, [...cardOf(file).querySelectorAll(".t-keys button")].map((one) => one.textContent), cardOf(file).querySelector(".t-quote, .t-copy"), cardOf(file).querySelector(".t-qs")];
  expect(["s.md", "e.md", "c.md", "t.md"].map(said)).toEqual([
    ["Count the red kettles", "已停止", ["重试"], null, null],
    ["Count the red kettles", "出错，已停止", ["重试"], null, null],
    ["Count the red kettles", "回答过长，已截断。", [], null, null],
    ["Count the red kettles", "对话长度已超出 Big One 的上限。", [], null, null],
  ]);
  expect(cardOf("s.md").querySelector(".t-keys button")!.getAttribute("aria-label")).toBe("重试“Count the red kettles”");
});

it("draws a card whose ended it does not know as a card of its title, with no line and no key", async () => {
  open({ "x.md": endedCard("later") });
  await settle();
  expect([cardOf("x.md").querySelector(".entry-title")!.textContent, cardOf("x.md").querySelector(".t-ended-words, .t-keys"), cardOf("x.md").querySelectorAll(".t-q").length]).toEqual(["Count the red kettles", null, 0]);
});

it("draws the card of an empty answer as its question alone: no line over the title, no words, no 重试, its ✓ as any card that tells", async () => {
  open({ "q.md": "---\nasked: [\"Which one?\",\"the red\"]\ntitle: \"Which one? the red\"\n---\n" });
  await settle();
  expect([cardOf("q.md").querySelector(".entry-title")!.textContent, cardOf("q.md").querySelector(".t-qs, .t-ended-words, .t-keys"), cardOf("q.md").querySelector(".t-mark:not(.t-copy):not(.t-quote)")!.getAttribute("aria-label")]).toEqual(["Which one? the red", null, "Mark as done “Which one? the red”"]);
});

it("重试 sends what the seller asked again as their own message, with no card named, and the card goes to 已处理", async () => {
  const made = open({ "s.md": "---\nasked: [\"Count the red kettles\",\"and the blue\"]\nended: \"stopped\"\ntitle: \"Count the red kettles and the blue\"\n---\n" });
  await settle();
  expect([cardOf("s.md").querySelector(".entry-title")!.textContent, cardOf("s.md").querySelector(".t-qs")]).toEqual(["Count the red kettles and the blue", null]);
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect(made.asked.filter(([verb]) => verb === "send")).toEqual([["send", "Count the red kettles\n\nand the blue", undefined]]);
  expect([cardOf("s.md"), made.held.get("s.md")!.text]).toEqual([null, expect.stringContaining("\ndone: read\n")]);
});

it("keeps the card where 重试's words were put in the chat's box and not sent, and where the send failed, saying so", async () => {
  const made = open({ "s.md": endedCard("error") });
  await settle();
  made.board.send.mockResolvedValueOnce("drafted" as never);
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect([cardOf("s.md") !== null, made.held.get("s.md")!.text.includes("done:")]).toEqual([true, false]);
  made.refuse["send"] = ["busy"];
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect([cardOf("s.md").querySelector(".t-fail")?.textContent, made.held.get("s.md")!.text.includes("done:")]).toEqual(["Your answer was not sent.", false]);
});

it("in 已处理 draws no count until every card it counts is read, then the counts; the rows come as they are read", async () => {
  const files = Object.fromEntries(Array.from({ length: 20 }, (_, n) => [`d${String(n).padStart(2, "0")}.md`, `---\ntitle: Done ${n}\ndone: read\ndoneAt: ${ago(24)}\n---\nx\n`]));
  const first = open({ "a.md": TELL, ...files });
  await settle();
  const made = open({ "a.md": TELL, ...files, "inbox-done.json": first.held.get("inbox-done.json")!.text });
  await settle();
  const read = made.board.read.getMockImplementation()!;
  let release: () => void = () => {};
  const rest = new Promise<void>((done) => { release = done; });
  let reads = 0;
  made.board.read.mockImplementation(async (file) => { if (file.startsWith("d") && reads++ >= 16) await rest; return await read(file); });
  const counts = (): string[] => [...document.querySelectorAll(".t-part:not(.t-none) .bp-head .t-n")].map((one) => one.textContent ?? "");
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect([document.querySelectorAll(".t-done").length, counts()]).toEqual([16, []]);
  // A head whose count waits has its name alone: nothing drawn in the count's place.
  expect([...document.querySelectorAll(".bp-head")].filter((one) => /false|undefined/.test(one.textContent ?? "")).length).toBe(0);
  release();
  await settle();
  expect([document.querySelectorAll(".t-done").length, counts()]).toEqual([20, ["20"]]);
});

it("offers 重试 only while the board says the chat would offer its own: none at `again: false`, back when it turns, and offered where the board says nothing", async () => {
  const made = open({ "s.md": endedCard("stopped") });
  await settle();
  const keys = (): number => cardOf("s.md").querySelectorAll(".t-keys button").length;
  expect(keys()).toBe(1);
  Object.assign(made.board.context, { again: false });
  made.tell("context");
  await settle();
  expect(keys()).toBe(0);
  Object.assign(made.board.context, { again: true });
  made.tell("context");
  await settle();
  expect(keys()).toBe(1);
});

it("says the platform's balance refusals in the chat's own words, with 重试 as after an error", async () => {
  open({ "b.md": endedCard("balance"), "o.md": endedCard("balanceOff") }, "zh");
  await settle();
  const said = (file: string) => [cardOf(file).querySelector(".t-ended-words")!.textContent, cardOf(file).querySelectorAll(".t-keys button").length];
  expect([said("b.md"), said("o.md")]).toEqual([["余额不足", 1], ["已停止，这个模型未开启从余额付费。", 1]]);
});

it("重试 marks the card read first and sends after: a mark refused sends nothing, however often it is pressed", async () => {
  const made = open({ "s.md": endedCard("error") });
  await settle();
  made.refuse["write"] = ["unavailable", "unavailable"];
  for (const _ of [1, 2]) { cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click(); await settle(); }
  expect([made.asked.filter(([verb]) => verb === "send"), cardOf("s.md").querySelector(".t-fail")?.textContent]).toEqual([[], "Your answer was not sent."]);
  const from = made.asked.length;
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  const order = made.asked.slice(from).filter(([verb, file]) => verb === "send" || (verb === "write" && file === "s.md")).map(([verb]) => verb);
  expect([order, cardOf("s.md")]).toEqual([["write", "send"], null]);
});

it("重试 takes its mark back where the send is refused or put in the chat's box, so the card waits again", async () => {
  const made = open({ "s.md": endedCard("stopped") });
  await settle();
  made.refuse["send"] = ["busy"];
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect([cardOf("s.md").querySelector(".t-fail")?.textContent, made.held.get("s.md")!.text.includes("done:")]).toEqual(["Your answer was not sent.", false]);
  made.board.send.mockResolvedValueOnce("drafted" as never);
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect([cardOf("s.md").querySelector(".t-fail"), made.held.get("s.md")!.text.includes("done:")]).toEqual([null, false]);
});

it("重试 sends what was sent, where the card keeps it apart from what the chat shows", async () => {
  const made = open({ "s.md": `---\nasked: ["Why?\\n\\nsales.csv"]\nsent: ["<quote entry=\\"e1\\" at=\\"t\\">Spend up</quote>\\n\\nWhy?\\n\\n@sales.csv"]\nended: "error"\ntitle: "Why? sales.csv"\n---\n` });
  await settle();
  cardOf("s.md").querySelector<HTMLButtonElement>(".t-keys button")!.click();
  await settle();
  expect(made.asked.filter(([verb]) => verb === "send").map(([, text]) => text)).toEqual(['<quote entry="e1" at="t">Spend up</quote>\n\nWhy?\n\n@sales.csv']);
});

it("draws the question line over a card with a form, as over every other", async () => {
  open({ "q.md": FORM(ONE).replace("---\ntitle:", "---\nasked: [\"Who should ship it?\"]\ntitle:") }, "zh");
  await settle();
  const card = cardOf("q.md");
  expect(card.querySelector(".kit-asked")).not.toBeNull();
  expect([card.classList.contains("t-asked-on"), [...card.querySelectorAll(":scope > .t-qs > .t-q")].map((one) => one.textContent)]).toEqual([true, ["你问：Who should ship it?"]]);
});

const fileOf = (n: number): string => `said-${String(n)}.md`;
/** The answers' cards as the extension writes them, drawn as the chat's Markdown draws their words. */
function answers(context: Record<string, unknown> = {}): Board {
  const drawn = new Map(SAID.map((one) => [one.words, one.drawn] as const));
  return open(Object.fromEntries(SAID.map((one, n) => [fileOf(n), cardFile(one)])), "en", {
    markdown: vi.fn(async (text: string) => drawn.get(text.trim()) ?? null),
    context: { theme: "light", locale: "en", width: 400, quote: false, ...context },
  });
}
const shown = (card: HTMLElement, where: string): string => card.querySelector(where)!.textContent!.replace(/\s+/g, " ").trim();

it("draws an answer's card with its first line as the title and every word of the answer under it, closed and open", async () => {
  const made = answers();
  await settle();
  await settle();
  for (const [n, one] of SAID.entries()) {
    // Of an answer of code alone the closed card shows one line; the open card draws the whole.
    expect([cardOf(fileOf(n)).querySelector(".entry-title")!.textContent, shown(cardOf(fileOf(n)), ".t-words").trim()], one.answer).toEqual([one.title, one.shown.trim()]);
  }
  expect([...cardOf(fileOf(0)).querySelectorAll(".t-words a")].map((one) => one.getAttribute("href"))).toEqual(["https://www.amazon.com/dp/B0EXAMPLE1"]);
  for (const n of [0, 7, 11]) {
    made.tell("file", { file: fileOf(n), modified: made.held.get(fileOf(n))!.modified, text: made.held.get(fileOf(n))!.text });
    await settle();
    await settle();
    expect([shown(cardOf(fileOf(n)), ".t-page-title"), shown(cardOf(fileOf(n)), ".t-page-words")]).toEqual([SAID[n]!.title, SAID[n]!.shown]);
  }
});

it("copies and quotes an answer's card as its title and every word under it", async () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const quote = vi.fn(async (_given: unknown) => "quoted");
  const made = answers({ quote: true });
  Object.assign(made.board, { quote });
  await settle();
  for (const n of SAID.keys()) {
    cardOf(fileOf(n)).querySelector<HTMLButtonElement>(".t-copy")!.click();
    cardOf(fileOf(n)).querySelector<HTMLButtonElement>(".t-quote")!.click();
    await settle();
  }
  const given = SAID.map((one) => `${one.title}\n\n${one.words}`);
  expect(writeText.mock.calls.map(([text]) => text)).toEqual(given);
  expect(quote.mock.calls.map(([one]) => (one as { text: string }).text)).toEqual(given);
});

it("cuts the open card's title at two lines only where its words say it again, so a title said once, or what was asked, stands whole", async () => {
  const long = "Buy Box 是亚马逊商品详情页上那个带「立即购买」和「加入购物车」按钮的区域，同一件商品有多个卖家在卖时，只有一个卖家能赢得它。";
  const table = "| 站点 | 币种 |\n| --- | --- |\n| 美国 | 美元（USD） |";
  const asked = "列一个三行两列的表：站点和币种，美国、加拿大、英国";
  const files = {
    "twice.md": `---\ntitle: ${JSON.stringify(long)}\n---\n\n${long}它决定了绝大多数订单归谁。\n`,
    "once.md": `---\ntitle: ${JSON.stringify(long)}\n---\n\n它决定了绝大多数订单归谁。\n`,
    "asked.md": `---\nasked: ${JSON.stringify([asked])}\ntitle: ${JSON.stringify(asked)}\n---\n\n${table}\n`,
  };
  const made = open(files, "zh", { markdown: vi.fn(async (text: string) => text.trim().startsWith("|") ? "<table><thead><tr><th>站点</th><th>币种</th></tr></thead><tbody><tr><td>美国</td><td>美元（USD）</td></tr></tbody></table>" : `<p>${text}</p>`) });
  await settle();
  const seen: [string, boolean, number, number][] = [];
  for (const file of Object.keys(files)) {
    made.tell("file", { path: `board/acct/inbox/${file}`, name: file, tab: "inbox", file, modified: made.held.get(file)!.modified, text: made.held.get(file)!.text });
    await settle();
    await settle();
    const title = document.querySelector<HTMLElement>(".t-page-title")!;
    seen.push([title.textContent!, title.classList.contains("t-twice"), document.querySelectorAll(".t-page .t-q").length, document.querySelectorAll(".t-page-words th").length]);
  }
  expect(seen).toEqual([[long, true, 0, 0], [long, false, 0, 0], [asked, false, 0, 2]]);
});

it("gives a title cut at two lines its whole words as its tip, as ComChatX's History rows do, and none to a title not cut", async () => {
  const long = "Buy Box 是亚马逊商品详情页上那个带「立即购买」和「加入购物车」按钮的区域，同一件商品有多个卖家在卖时，只有一个卖家能赢得它。";
  // jsdom lays nothing out: a box with words is drawn as taller than it shows where it holds the long title.
  const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) { return this.textContent === long ? 120 : 0; });
  const files = { "long.md": `---\ntitle: ${JSON.stringify(long)}\n---\n\n${long}\n`, "short.md": "---\ntitle: \"Short\"\n---\n\nShort and more.\n" };
  const made = open(files, "zh");
  await settle();
  const tipOf = (file: string): string | null => cardOf(file).querySelector(".t-name")!.getAttribute("title");
  expect([tipOf("long.md"), tipOf("short.md")]).toEqual([long, null]);
  made.tell("file", { path: "board/acct/inbox/long.md", name: "long.md", tab: "inbox", file: "long.md", modified: made.held.get("long.md")!.modified, text: made.held.get("long.md")!.text });
  await settle();
  await settle();
  expect(document.querySelector(".t-page-title")!.getAttribute("title")).toBe(long);
  height.mockRestore();
});

it("draws no box under a closed card's title where its words show nothing closed: a picture alone, or none; a table alone shows", async () => {
  const table = "| 站点 | 币种 |\n| --- | --- |\n| 美国 | 美元（USD） |";
  const asked = "列一个三行两列的表：站点和币种，美国、加拿大、英国";
  const files = {
    "table.md": `---\nasked: ${JSON.stringify([asked])}\ntitle: ${JSON.stringify(asked)}\n---\n\n${table}\n`,
    "bars.md": "---\ntitle: \"Sites\"\n---\n\n站点 | 币种\n--- | ---\n美国 | USD\n",
    "code.md": "---\ntitle: \"How?\"\n---\n\n## Install\n\n```sh\nnpm ci\n```\n",
    "picture.md": "---\ntitle: \"The chart\"\n---\n\n![](chart.png)\n\n---\n",
    "none.md": "---\ntitle: \"You're welcome.\"\n---\n",
    "words.md": `---\ntitle: "Three sites"\n---\n\nThree sites.\n\n${table}\n`,
    "asks.md": "---\ntitle: \"Ship it?\"\nasks: true\n---\n\n| a | b |\n| - | - |\n",
  };
  open(files, "zh", { markdown: vi.fn(async (text: string) => text.includes("|") ? "<table><tr><td>美国</td></tr></table>" : `<p>${text}</p>`) });
  await settle();
  await settle();
  const drawn = Object.keys(files).map((file) => [file, cardOf(file).classList.contains("t-bare"), cardOf(file).querySelector(":scope > .t-words") !== null]);
  expect(drawn).toEqual([["table.md", false, true], ["bars.md", false, true], ["code.md", false, true], ["picture.md", true, false], ["none.md", true, false], ["words.md", false, true], ["asks.md", false, true]]);
  // Its title and the line under it stay, as on a card with no answer.
  expect([cardOf("table.md").querySelector(".entry-title")!.textContent, cardOf("table.md").querySelector(".t-meta") !== null, cardOf("table.md").querySelectorAll(".t-q").length]).toEqual([asked, true, 0]);
});

it("draws a title that ends in a colon without it, closed and open, and copies and quotes the card's words with it", async () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const quote = vi.fn(async (_given: unknown) => "quoted");
  const file = (title: string, words: string, asked = "Which are low?"): string => `---\nasked: ${JSON.stringify([asked])}\ntitle: ${JSON.stringify(title)}\n---\n\n${words}\n`;
  const made = open({ "zh.md": file("库存不足：", "- 水壶"), "en.md": file("Two are low:", "- Kettle"), "in.md": file("At 9:30: the count", "Forty."), "only.md": file("：", "Words."), "mine.md": file("Translate this:", "| a |\n|---|\n| b |", "Translate this:") });
  Object.assign(made.board, { quote });
  made.board.context.quote = true;
  made.tell("context");
  await settle();
  const title = (name: string): string => cardOf(name).querySelector(".entry-title")!.textContent!;
  expect(["zh.md", "en.md", "in.md", "only.md", "mine.md"].map(title)).toEqual(["库存不足", "Two are low", "At 9:30: the count", "：", "Translate this"]);
  // A card titled with what the seller asked still draws no line of it over the title.
  expect([cardOf("mine.md").querySelector(".t-q"), cardOf("zh.md").querySelector(".t-q") !== null]).toEqual([null, true]);
  cardOf("zh.md").querySelector<HTMLButtonElement>(".t-copy")!.click();
  cardOf("zh.md").querySelector<HTMLButtonElement>(".t-quote")!.click();
  await settle();
  expect([writeText.mock.calls[0]![0], quote.mock.calls[0]![0]]).toEqual(["库存不足：\n\n- 水壶", { text: "库存不足：\n\n- 水壶", card: "zh.md", title: "库存不足", whole: true }]);
  const zh = made.held.get("zh.md")!;
  made.tell("file", { path: "board/acct/inbox/zh.md", name: "zh.md", tab: "inbox", file: "zh.md", modified: zh.modified, text: zh.text });
  await settle();
  await settle();
  expect(document.querySelector(".t-page-title")?.textContent).toBe("库存不足");
});

const INSTALL = (more = "", words = ""): string => `---\ntitle: "Install one of these?"\nasks: true\nquestions: ${JSON.stringify({ form: "comchatx.plugins/1", ask: "a1", title: "Install one of these?", packages: ["cx-review-lens"] })}\n${more}---\n${words}`;
const ASKED_BY_TOOL = (words = "", more = ""): string => `---\ntitle: "Which supplier?"\nasks: true\nquestions: ${JSON.stringify({ form: "comchatx.options/1", ask: "a1", questions: ONE })}\n${more}---\n${words}`;
const wholeOf = async (made: Board, file: string): Promise<HTMLElement> => {
  const one = made.held.get(file)!;
  made.tell("file", { path: `board/acct/inbox/${file}`, name: file, tab: "inbox", file, modified: one.modified, text: one.text });
  await settle();
  return document.querySelector<HTMLElement>(".t-page")!;
};

it("leaves the platform's install rows their place on a card that asks for an install, with cx's words over it, in the list, whole and done, and no box, form or move key", async () => {
  const made = open({ "i.md": INSTALL("", "\nThey read reviews.\n"), "d.md": INSTALL(`done: unanswered\ndoneAt: ${ago(1)}\n`) }, "zh");
  await settle();
  const card = cardOf("i.md"), place = card.querySelector<HTMLElement>(".t-place")!;
  expect([place.dataset["cxLent"], place.hasAttribute("data-cx-lent-rows"), card.querySelector(".t-words")!.textContent, card.querySelector("textarea"), card.querySelector(".kit-asked"), card.querySelector(".t-move")]).toEqual(["i.md", true, "They read reviews.", null, null, null]);
  made.tell("files", []);
  await settle();
  expect(cardOf("i.md").querySelector(".t-place")).toBe(place);
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  const done = document.querySelector<HTMLElement>(".t-done")!;
  expect(done.querySelector(".t-when")!.textContent).toContain("未作答");
  done.querySelector<HTMLButtonElement>(".t-open")!.click();
  await settle();
  expect(document.querySelector<HTMLElement>(".t-done .t-place")!.dataset["cxLent"]).toBe("d.md");
  expect((await wholeOf(made, "i.md")).querySelectorAll(".t-place")).toHaveLength(1);
});

it("declines an install at × by the platform's own road and leaves its file to the package that asked, with no 撤销; one the road refuses stays and says so", async () => {
  const answer = vi.fn(async () => undefined);
  const made = open({ "i.md": INSTALL() }, "en", { answer });
  await settle();
  answer.mockRejectedValueOnce(new Error("offline"));
  cardOf("i.md").querySelector<HTMLButtonElement>(":scope > .t-mark")!.click();
  await settle();
  expect([cardOf("i.md").querySelector(".t-fail")!.textContent, made.board.write.mock.calls.filter(([file]) => file === "i.md")]).toEqual(["Your answer was not sent.", []]);
  cardOf("i.md").querySelector<HTMLButtonElement>(":scope > .t-mark")!.click();
  await settle();
  expect(answer.mock.calls).toEqual([[{ card: "i.md" }], [{ card: "i.md" }]]);
  expect([document.querySelector(".t-card"), document.querySelector(".t-gone"), made.board.write.mock.calls.filter(([file]) => file === "i.md"), made.board.send.mock.calls]).toEqual([null, null, [], []]);
});

it("only puts an install away, with its 撤销, where nothing is asked on it any more", async () => {
  const made = open({ "i.md": INSTALL() }, "en", { answer: vi.fn(async () => { throw new Error("no_question"); }) });
  await settle();
  cardOf("i.md").querySelector<HTMLButtonElement>(":scope > .t-mark")!.click();
  await settle();
  expect([made.held.get("i.md")!.text.includes("done: dismissed"), document.querySelector(".t-gone button")!.textContent]).toEqual([true, "Undo"]);
});

it("draws a card's words under its question, in the list and whole, whether a tool of cx's wrote the card or cx itself", async () => {
  const made = open({ "t.md": ASKED_BY_TOOL("\nYiwu is **cheaper**.\n"), "n.md": ASKED_BY_TOOL(), "own.md": FORM(ONE) });
  await settle();
  expect(["t.md", "n.md", "own.md"].map((file) => cardOf(file).querySelector(".t-words")?.textContent)).toEqual(["Yiwu is **cheaper**.", undefined, "Who ships it?"]);
  const whole = await wholeOf(made, "t.md");
  expect([whole.querySelector(".t-page-words")!.textContent, whole.classList.contains("t-once"), [...whole.querySelectorAll("h1")].map((one) => one.textContent)]).toEqual(["Yiwu is **cheaper**.", true, ["Which supplier?"]]);
  expect((await wholeOf(made, "n.md")).querySelector(".t-page-words")).toBeNull();
  expect((await wholeOf(made, "own.md")).querySelector(".t-page-words")!.textContent).toContain("Who ships it?");
});

it("copies what a card asks and its options, where nothing is written under it", async () => {
  const copied: string[] = [];
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
  open({ "n.md": ASKED_BY_TOOL() });
  await settle();
  cardOf("n.md").querySelector<HTMLButtonElement>(".t-copy")!.click();
  await settle();
  expect(copied).toEqual(["Which supplier?\n\nWhich supplier?\n- Yiwu A\n- Ningbo B"]);
});

it("says what a helper did about a card done, as the card holds it", async () => {
  open({ "g.md": `---\ntitle: "The mug lost its Buy Box"\ndid: "Lowered to $25.70 and won it back at 16:00."\ndone: read\ndoneAt: ${ago(1)}\n---\n` });
  await settle();
  document.querySelector<HTMLButtonElement>(".t-top > .t-quiet")!.click();
  await settle();
  expect(document.querySelector(".t-done .t-said")!.textContent).toBe("Lowered to $25.70 and won it back at 16:00.");
});

it("says no count while a read is out, nor after one that left a card unread, and says it once every card is read", async () => {
  const made = open({ "a.md": TELL });
  await settle();
  const read = made.board.read.getMockImplementation()!, g = gate();
  made.board.read.mockImplementation(async (file) => { if (file === "c.md") { await g.promise; throw new Error("unreadable"); } return await read(file); });
  made.add("b.md", ASK);
  made.add("c.md", TELL);
  made.tell("files");
  await new Promise((done) => setTimeout(done, 60));
  expect(cards()).toHaveLength(2);
  expect(made.board.count.mock.calls).toEqual([[1, "1 to read"]]);
  g.release();
  await settle();
  expect(made.board.count.mock.calls).toHaveLength(1);
  made.board.read.mockImplementation(read);
  made.tell("files");
  await settle();
  expect(made.board.count.mock.calls).toEqual([[1, "1 to read"], [3, "1 to answer, 2 to read"]]);
});

it("looks again a second later for a card it could not read, and then counts without one that is refused again", async () => {
  const made = open({ "a.md": TELL, "bad.md": TELL });
  const read = made.board.read.getMockImplementation()!;
  made.board.read.mockImplementation(async (file) => { if (file === "bad.md") throw new Error("too_large"); return await read(file); });
  await settle();
  expect([cards().length, made.board.count.mock.calls]).toEqual([1, []]);
  await expect.poll(() => made.board.count.mock.calls, { timeout: 3_000 }).toEqual([[1, "1 to read"]]);
  const reads = made.board.read.mock.calls.filter(([file]) => file === "bad.md").length;
  await new Promise((done) => setTimeout(done, 1_300));
  expect([reads, made.board.read.mock.calls.filter(([file]) => file === "bad.md").length]).toEqual([2, 2]);
});

const drawnAs = (html: Readonly<Record<string, string>>) => ({ markdown: vi.fn(async (text: string) => Object.entries(html).find(([held]) => text.includes(held))![1]) });
const closed = (file: string): string => cardOf(file).querySelector(".t-words")!.innerHTML.replace(/ dir="auto"/g, "");

it("shows a block of one line on the closed card as code in the line, the space before it outside, the heading above it and the words after it", async () => {
  open({ "a.md": "---\ntitle: Done\n---\n\n## date -u\n\n```\nWed Dec 23 13:30:26 UTC 2026\n```\n\nThat is all.\n" }, "en",
    drawnAs({ "date -u": "<h2>date -u</h2><pre><code>Wed Dec 23 13:30:26 UTC 2026\n</code></pre><p>That is all.</p>" }));
  await settle();
  expect(closed("a.md")).toBe("<h2>date -u</h2><p> <code>Wed Dec 23 13:30:26 UTC 2026</code></p><p>That is all.</p>");
});

it("shows of a longer block the first line with a letter or a figure in it and that there is more, under a question too, and nothing of one with neither; the open card keeps the whole", async () => {
  const block = "<pre><code>{\n  \"sku\": 6,\n  \"left\": 13\n}\n</code></pre>", asks = { form: "comchatx.options/1", ask: "a1", questions: [{ words: "Send it?", options: [{ name: "Yes" }, { name: "No" }] }] };
  const made = open({
    "a.md": "---\ntitle: Stock\n---\n\nWritten:\n\n```json\n{\n  \"sku\": 6\n}\n```\n",
    "b.md": `---\ntitle: "Send it?"\nasks: true\nquestions: ${JSON.stringify(asks)}\n---\n\nIt says:\n\n\`\`\`json\n{\n\`\`\`\n`,
    "c.md": "---\ntitle: Rule\n---\n\n```\n-----\n```\n",
  }, "en", drawnAs({ "Written": `<p>Written:</p>${block}`, "It says": `<p>It says:</p>${block}`, "-----": "<pre><code>-----\n</code></pre>" }));
  await settle();
  const line = "<p> <code>\"sku\": 6, …</code></p>";
  expect([closed("a.md"), closed("b.md"), cardOf("b.md").querySelector(".t-under > .t-words") !== null, cardOf("c.md").classList.contains("t-bare")]).toEqual([`<p>Written:</p>${line}`, `<p>It says:</p>${line}`, true, true]);
  made.tell("file", { file: "a.md", modified: made.held.get("a.md")!.modified, text: made.held.get("a.md")!.text });
  await settle();
  expect(document.querySelector(".t-page-words pre")?.textContent).toBe("{\n  \"sku\": 6,\n  \"left\": 13\n}\n");
});

// ---- What the seller typed and has not sent ----
const typed = (file: string, words: string): void => { const field = typeIn(file, words); field.dispatchEvent(new Event("input", { bubbles: true })); };
const boxOf = (file: string): string => cardOf(file).querySelector<HTMLTextAreaElement>(".cx-box textarea")!.value;
const keptWords = (made: Board, file = "inbox-unsent.json"): unknown => { const one = made.held.get(file); return one === undefined ? undefined : JSON.parse(one.text); };
/** The page the seller leaves writes at once what it had noted and not written. */
const left = async (): Promise<void> => { window.dispatchEvent(new Event("blur")); await settle(); };
const filesOf = (made: Board): Record<string, string> => Object.fromEntries([...made.held].map(([file, one]) => [file, one.text]));

it("keeps the words typed in a card's answer box and not sent for the page loaded again, written once they rest", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK });
  await settle();
  typed("a.md", "Twen");
  typed("a.md", "Twenty");
  expect(keptWords(made)).toBeUndefined();
  await vi.waitFor(() => expect(keptWords(made)).toEqual({ "a.md": "Twenty" }), { timeout: 2_000 });
  expect(made.board.write.mock.calls.filter(([file]) => file === "inbox-unsent.json")).toHaveLength(1);
  const again = open(filesOf(made));
  await settle();
  expect([boxOf("a.md"), boxOf("b.md")]).toEqual(["Twenty", ""]);
  expect(again.board.send).not.toHaveBeenCalled();
});

it("writes the last keys in one ask as the seller leaves a card's own tab, which may be gone before an answer, and never over another page's words", async () => {
  const other = '{"b.md":"from the other page"}\n', made = open({ "a.md": ASK, "b.md": ASK, "inbox-unsent.json": other });
  made.tell("file", { path: "board/acct/inbox/a.md", name: "a.md", tab: "inbox", file: "a.md", modified: made.held.get("a.md")!.modified, text: ASK });
  await settle();
  typed("a.md", "to the last let");
  await left();
  typed("a.md", "to the last letter");
  const reads = made.board.read.mock.calls.length;
  window.dispatchEvent(new Event("blur"));
  // The page is closed by the same press: nothing it asks from here on is answered.
  made.board.read.mockImplementation(() => new Promise(() => {}));
  await settle();
  expect([keptWords(made), made.board.read.mock.calls.length]).toEqual([{ "a.md": "to the last letter", "b.md": "from the other page" }, reads]);
  // Another page wrote since: its words are read first, and both stand.
  made.board.read.mockImplementation(async (file: string) => made.held.get(file)!.text);
  made.add("inbox-unsent.json", '{"a.md":"to the last letter","b.md":"written since"}\n');
  typed("a.md", "to the last letter.");
  await left();
  expect(keptWords(made)).toEqual({ "a.md": "to the last letter.", "b.md": "written since" });
});

it("takes the new time of the unsent words only with the words: where their reading was refused once, the next write is over no other page's", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK, "c.md": ASK, "inbox-unsent.json": '{"a.md":"sent since"}\n' });
  await settle();
  // Another page sent the words of the one card and keeps words of another; the list tells the new time, and the file itself is refused once.
  made.add("inbox-unsent.json", '{"c.md":"from the other page"}\n');
  const read = made.board.read.getMockImplementation()!;
  let refused = 0;
  made.board.read.mockImplementation(async (file: string) => { if (file === "inbox-unsent.json" && refused++ === 0) throw new Error("busy"); return read(file); });
  made.tell("files");
  await settle();
  expect(refused).toBe(1);
  typed("b.md", "new");
  await left();
  expect(keptWords(made)).toEqual({ "b.md": "new", "c.md": "from the other page" });
});

it("lets go of a card's words once they are sent, and once the card is done by another hand, and keeps those of a send that was refused", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK, "c.md": ASK });
  await settle();
  for (const file of ["a.md", "b.md", "c.md"]) typed(file, `for ${file}`);
  await left();
  made.refuse["send"] = ["offline"];
  cardOf("c.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  await settle();
  cardOf("a.md").querySelector<HTMLButtonElement>(".cx-box button")!.click();
  await settle();
  made.add("b.md", ASK.replace("asks: true", `asks: true\ndone: answered\ndone_at: ${ago(1)}`));
  made.tell("files");
  await settle();
  await left();
  expect([keptWords(made), boxOf("c.md")]).toEqual([{ "c.md": "for c.md" }, "for c.md"]);
});

it("keeps the newest words where a write of them was refused, over the older ones the file holds, and writes them the next time", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK, "inbox-unsent.json": '{"a.md":"older"}\n' });
  await settle();
  expect(boxOf("a.md")).toBe("older");
  typed("a.md", "newer");
  made.refuse["write"] = ["asleep"];
  await left();
  made.add("inbox-unsent.json", '{"a.md":"older","b.md":"from the other page"}\n');
  made.tell("files");
  await settle();
  expect([boxOf("a.md"), boxOf("b.md")]).toEqual(["newer", "from the other page"]);
  await left();
  expect(keptWords(made)).toEqual({ "a.md": "newer", "b.md": "from the other page" });
});

it("keeps each member's unsent words in a file of their own on an organisation's board, and shows no member another's", async () => {
  const ada = open({ "a.md": ASK }, "en", { context: org });
  await settle();
  typed("a.md", "Ask the factory first");
  await left();
  expect([...ada.held.keys()]).toContain("inbox-unsent-acct-ada.json");
  const li = open(filesOf(ada), "en", { context: { ...org, person: "acct-li" } });
  await settle();
  expect([boxOf("a.md"), li.board.read.mock.calls.map(([file]) => file).filter((file) => file.startsWith("inbox-unsent"))]).toEqual(["", ["inbox-unsent-acct-li.json"]]);
});

it("hands a questionnaire the words left under its own answer, and keeps what it says was left", async () => {
  const made = open({ "q.md": FORM(TWO), "inbox-unsent.json": '{"q.md":{"Which supplier?":"Yiwu C"}}\n' });
  const host = window as unknown as { Kit: { questions: (given: Record<string, unknown>) => HTMLElement } }, was = host.Kit.questions;
  const given: { left?: unknown; leave?: (words?: string[]) => void }[] = [];
  host.Kit = { ...host.Kit, questions: (one) => { given.push(one); return was(one); } };
  await settle();
  expect(given.at(-1)!.left).toEqual(["Yiwu C", ""]);
  given.at(-1)!.leave!(["", "300"]);
  await left();
  expect(keptWords(made)).toEqual({ "q.md": { "How many?": "300" } });
  // The card asks something else by now: the words go with the question they were given to, and a box's words answer no question.
  for (const [asks, held] of [[{ words: "What size?", options: [{ name: "Large" }] }, "{}"], [{ ...TWO[1]!, own: false }, "{}"], [ONE[0], '{"q.md":"Old message"}']] as const) {
    if (held !== "{}") made.add("inbox-unsent.json", held);
    made.add("q.md", FORM([asks]));
    made.tell("files");
    await settle();
    expect(given.at(-1)!.left).toEqual([""]);
  }
});

it("keeps newer words over a read of the file from before they were written, and over one that comes while their write is out and is then refused", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK, "inbox-unsent.json": '{"a.md":"old"}\n' });
  await settle();
  const held = async (): Promise<() => void> => {
    const before = made.held.get("inbox-unsent.json")!.text;
    let answer!: () => void;
    made.board.read.mockImplementation(async (file: string) => { if (file !== "inbox-unsent.json") return made.held.get(file)!.text; await new Promise<void>((done) => { answer = done; }); return before; });
    made.add("inbox-unsent.json", before);
    made.tell("files");
    await settle();
    made.board.read.mockImplementation(async (file: string) => made.held.get(file)!.text);
    return answer;
  };
  let answer = await held();
  typed("a.md", "new");
  await left();
  answer();
  await settle();
  expect([boxOf("a.md"), keptWords(made)]).toEqual(["new", { "a.md": "new" }]);
  answer = await held();
  typed("a.md", "newest");
  made.refuse["write"] = ["asleep"];
  await left();
  answer();
  await settle();
  expect([boxOf("a.md"), keptWords(made)]).toEqual(["newest", { "a.md": "new" }]);
  await left();
  expect(keptWords(made)).toEqual({ "a.md": "newest" });
});

it("writes its own card's words alone, so what another page cleared or wrote meanwhile stays so, and writes nothing where the file cannot be read", async () => {
  const made = open({ "a.md": ASK, "b.md": ASK, "c.md": ASK, "inbox-unsent.json": '{"a.md":"old"}\n' });
  await settle();
  made.add("inbox-unsent.json", '{"c.md":"from there"}\n');
  typed("b.md", "from here");
  made.refuse["read"] = ["asleep"];
  await left();
  expect(keptWords(made)).toEqual({ "c.md": "from there" });
  await left();
  expect([keptWords(made), boxOf("a.md"), boxOf("c.md")]).toEqual([{ "b.md": "from here", "c.md": "from there" }, "", "from there"]);
});

it("asks again for words that hold code when it is told its context, so a file listed since is its key and one gone is not, the old words standing until the answer and where it is refused", async () => {
  const key = '<p>Saved: <code><button data-cx-file="new/a.md">a.md</button></code></p>', plain = "<p>Saved: <code>new/a.md</code></p>";
  let answer = async (): Promise<string> => plain;
  const markdown = vi.fn(async (text: string) => (text.includes("Saved") ? answer() : "<p>No name here.</p>"));
  const made = open({ "a.md": "---\ntitle: The list\n---\n\nSaved: `new/a.md`\n", "b.md": "---\ntitle: Else\n---\n\nNo name here.\n" }, "en", { markdown });
  const again = async (): Promise<string> => { made.tell("context", {}); await settle(); await settle(); return cardOf("a.md").querySelector(".t-words")!.innerHTML; };
  await settle();
  await settle();
  const first = markdown.mock.calls.length;
  expect(cardOf("a.md").querySelector("[data-cx-file]")).toBeNull();
  answer = async () => key;
  expect(await again()).toBe(key);
  expect(markdown.mock.calls.slice(first).map(([text]) => text.trim())).toEqual(["Saved: `new/a.md`"]);
  answer = async () => { throw new Error("unavailable"); };
  expect(await again()).toBe(key);
  let come: (html: string) => void = () => undefined;
  answer = () => new Promise((done) => { come = done; });
  expect(await again()).toBe(key);
  come(plain);
  await settle();
  await settle();
  expect(cardOf("a.md").querySelector("[data-cx-file]")).toBeNull();
});

/** File times as on a computer whose clock gives files written together the same one, each kept `under` milliseconds below what was asked. */
const clock = vi.hoisted(() => ({ under: 0 }));
vi.mock("node:fs", async (real) => {
  const fs = await real<typeof import("node:fs")>();
  const set = (file: string, ms: number) => { fs.utimesSync(file, (ms - clock.under) / 1000, (ms - clock.under) / 1000); };
  const coarse = {
    ...fs,
    writeFileSync: (file: string, text: string) => { fs.writeFileSync(file, text); set(file, Math.floor(Date.now() / 1000) * 1000 + (clock.under > 0 ? 60_000 : 0)); },
    utimesSync: (file: string, _: Date, modified: Date) => { set(file, modified.getTime()); },
  };
  return { ...coarse, default: coarse };
});

it.each([
  ["in whole seconds", 0],
  ["that keeps a fraction of a millisecond less than asked", 0.25],
])("stands three answers written together with the later one above, whatever order their cards are read in, as they come and after a reload: a clock %s", async (_, under) => {
  clock.under = under;
  const person = mkdtempSync(join(tmpdir(), "together-")), dir = join(person, "inbox");
  try {
    mkdirSync(dir);
    for (const words of ["Zebra first.", "Apple second.", "Mango third."]) writeCard(person, cardFrom(words), Date.now());
    const written = readdirSync(dir).map((file) => [file, { text: readFileSync(join(dir, file), "utf8"), modified: statSync(join(dir, file)).mtimeMs }] as const);
    const titles = () => [...document.querySelectorAll(".t-card .entry-title")].map((one) => one.textContent);
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (const reload of [false, true]) {
      const files = order.map((n) => written[n]!), made = stand({});
      if (reload) for (const [file, one] of files) made.held.set(file, one);
      const read = made.board.read.getMockImplementation()!;
      // Each card's words come only once those before it in this order have.
      made.board.read.mockImplementation(async (file: string) => { for (let n = files.findIndex(([name]) => name === file); n > 0; n -= 1) await new Promise((done) => setTimeout(done, 5)); return read(file); });
      document.documentElement.dataset["locale"] = "en";
      document.body.className = "kit";
      document.body.innerHTML = BODY;
      Object.defineProperty(window, "cxBoard", { configurable: true, value: made.board });
      new Function(KIT)();
      new Function(SCRIPT)();
      await settle();
      if (!reload) { for (const [file, one] of files) made.held.set(file, one); made.tell("files"); }
      await vi.waitFor(() => { expect(titles()).toHaveLength(3); });
      expect(titles(), `${order.join(" ")} ${reload}`).toEqual(["Mango third.", "Apple second.", "Zebra first."]);
    }
  } finally {
    clock.under = 0;
    rmSync(person, { recursive: true, force: true });
  }
});
