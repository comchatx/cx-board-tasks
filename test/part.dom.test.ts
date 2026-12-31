// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { askedOf, endedCard } from "../extensions/answer-card.js";
import { CARD, PAGE } from "./parts.js";

const read = (...path: string[]): string => readFileSync(join(process.cwd(), ...path), "utf8");
const KIT = read("node_modules", "@comchatx", "cx-board", "kit", "kit.js");
const settle = async (): Promise<void> => { for (let n = 0; n < 20; n += 1) await new Promise((done) => setTimeout(done, 0)); };
type At = { tab: string; file: string };

/** Another plugin's page, which reaches the Inbox's tab as the board lets it: every file named with its tab, none by its path alone. */
function open(files: Record<string, string>, { reaches = ["inbox"], locale = "en", send = "sent" }: { reaches?: string[]; locale?: string; send?: string } = {}) {
  let clock = 1_000;
  const held = new Map(Object.entries(files).map(([file, text]) => [file, { text, modified: clock++ }]));
  const hearing: Record<string, ((value?: unknown) => void)[]> = {};
  const own = (at: At): string => { if (typeof at !== "object" || at.tab !== "inbox") throw new Error("out_of_tab"); return at.file; };
  const board = {
    context: { theme: "light", locale, width: 400, quote: false, reaches, again: true },
    on: (name: string, listener: (value?: unknown) => void) => { (hearing[name] ??= []).push(listener); },
    list: vi.fn(async (at: { tab: string }) => { if (at.tab !== "inbox") throw new Error("out_of_tab"); return [...held].map(([file, one]) => ({ file, modified: one.modified })); }),
    read: vi.fn(async (at: At) => { const one = held.get(own(at)); if (one === undefined) throw new Error("no_file"); return one.text; }),
    write: vi.fn(async (at: At, text: string) => { const modified = clock++; held.set(own(at), { text, modified }); return { modified }; }),
    send: vi.fn(async (_text: string, _given?: unknown) => send), show: vi.fn(async () => undefined), open: vi.fn(),
    box: ({ send: go }: { send: (text: string) => Promise<unknown> }) => { const box = document.createElement("div"), field = document.createElement("textarea"), key = document.createElement("button"); box.className = "cx-box"; key.addEventListener("click", () => void go(field.value).catch(() => {})); box.append(field, key); return box; },
  };
  document.documentElement.dataset["locale"] = locale;
  Object.defineProperty(window, "cxBoard", { configurable: true, value: board });
  new Function(KIT)();
  new Function(CARD)();
  const put = (file: string, text: string): void => { held.set(file, { text, modified: clock++ }); for (const one of hearing["files"] ?? []) one({ files: [{ tab: "inbox", file }] }); };
  return { board, held, put, tell: (name: string, value?: unknown) => { for (const one of hearing[name] ?? []) one(value); } };
}
/** A placed card, and every state it told the page of. */
async function placed(file: string, as = "card") {
  const el = document.createElement("cx-board-tasks-card"), states: string[] = [];
  el.setAttribute("tab", "inbox"); el.setAttribute("file", file); el.setAttribute("as", as);
  el.addEventListener("cx-card-change", (event) => { states.push((event as CustomEvent<{ state: string }>).detail.state); });
  document.body.append(el);
  await settle();
  return { el, states, press: async (name: string) => { [...el.querySelectorAll("button")].find((one) => one.textContent === name || one.getAttribute("aria-label")?.startsWith(name))!.click(); await settle(); } };
}
afterEach(() => { document.body.replaceChildren(); });

/** The card the package itself writes for a run that ended with no answer, from the messages as the board's send put them. */
const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
const stopped = (ended: "balance" | "cut", ...sent: string[]): string => endedCard(askedOf(sent.map(user)), ended).text;
const FROM = "Watch my mug.\n\n<board from=\"buy-box\"></board>", answer = (words: string, card: string, tab = "inbox"): string => `${words}\n\n<board from="${tab}" card="${card}"></board>`;
const FLOOR = `---\ntitle: "What is the floor?"\nasks: true\nlevel: 2\nquestions: ${JSON.stringify({ form: "comchatx.options/1", ask: "q1", questions: [{ words: "What is the floor?", options: [{ name: "£20", line: "No price goes below it" }, { name: "Only tell me", line: "No price changes" }] }] })}\n---\n`;
const ASK = "---\ntitle: Restock?\nasks: true\n---\nIt sells 6 a day.\n";

it("a run that stopped stands with its words and Try again, which marks the card and sends the words from this page", async () => {
  const { board, held } = open({ "a.md": stopped("balance", FROM) }), { el, states, press } = await placed("a.md");
  expect([el.dataset["state"], el.querySelector(".t-ended-words")!.textContent]).toEqual(["waits", "Balance too low"]);
  await press("Try again");
  expect(held.get("a.md")!.text).toContain("done: read");
  expect(board.send.mock.calls).toEqual([["Watch my mug.", undefined]]);
  expect([states, el.querySelector(".t-card")]).toEqual([["waits", "done"], null]);
});

it("Try again names the card the words had answered, with what was asked beside it; answers to two cards, or one of a tab the page does not reach, name none", async () => {
  const { board } = open({ "a.md": stopped("balance", answer("£20", "a &quot;b&quot;.md"), "And the tray?"), "b.md": stopped("balance", answer("Yes", "one.md"), answer("No", "two.md")), "c.md": stopped("balance", answer("Yes", "one.md", "@org/inbox")) });
  for (const file of ["a.md", "b.md", "c.md"]) await (await placed(file)).press("Try again");
  expect(board.send.mock.calls).toEqual([["£20\n\nAnd the tray?", { tab: "inbox", card: "a \"b\".md" }], ["Yes\n\nNo", undefined], ["Yes", undefined]]);
});

it("an answer cut short has no Try again, nor has any while the chat offers none", async () => {
  const { board, tell } = open({ "a.md": stopped("balance", FROM), "b.md": stopped("cut", FROM) }), { el } = await placed("a.md");
  Object.assign(board.context, { again: false });
  tell("context");
  expect(el.querySelector(".t-keys")).toBeNull();
  Object.assign(board.context, { again: true });
  tell("context");
  expect([el.querySelector(".t-keys") !== null, (await placed("b.md")).el.querySelector(".t-keys")]).toEqual([true, null]);
});

it("words refused, or put in the chat's box, leave the card waiting", async () => {
  const { held } = open({ "a.md": stopped("balance", FROM) }, { send: "drafted" }), { el, press } = await placed("a.md");
  await press("Try again");
  expect([el.dataset["state"], held.get("a.md")!.text.includes("done:"), el.querySelector(".t-keys") !== null]).toEqual(["waits", false, true]);
});

it("an answer put in the chat's box marks the card with its words once it is sent from there, once, also where the card was drawn anew or stands twice", async () => {
  const { board, held, put, tell } = open({ "a.md": ASK }, { send: "drafted" }), { el } = await placed("a.md");
  el.querySelector("textarea")!.value = "Yes, 200";
  el.querySelector<HTMLButtonElement>(".cx-box button")!.click(); await settle();
  expect([el.dataset["state"], held.get("a.md")!.text, board.write.mock.calls.length]).toEqual(["waits", ASK, 0]);
  el.remove();
  const anew = await placed("a.md"), twice = await placed("a.md", "whole");
  tell("sent", { card: "a.md" }); tell("sent", { tab: "inbox", card: "b.md" }); await settle();
  expect(held.get("a.md")!.text).toBe(ASK);
  tell("sent", { tab: "inbox", card: "a.md" }); await settle();
  expect([held.get("a.md")!.text.includes("done: answered"), held.get("a.md")!.text.includes("Yes, 200"), board.write.mock.calls.length]).toEqual([true, true, 1]);
  put("a.md", held.get("a.md")!.text); await settle();
  expect([anew.el.dataset["state"], twice.el.dataset["state"]]).toEqual(["done", "done"]);
});

it("a page told that the card's answer was sent, and that has forgotten the words, marks it answered with none, as the Inbox does", async () => {
  const { held, tell } = open({ "a.md": ASK }), { el } = await placed("a.md");
  tell("sent", { tab: "inbox", card: "a.md" }); await settle();
  expect([el.dataset["state"], held.get("a.md")!.text.includes("done: answered"), /^answer:/m.test(held.get("a.md")!.text)]).toEqual(["done", true, false]);
});

it("a question's answer goes to cx as the card's, in the Inbox's tab, and the card is marked with it", async () => {
  const { board, held } = open({ "a.md": FLOOR }), { el, press } = await placed("a.md");
  el.querySelector<HTMLInputElement>("input[type=radio]")!.click();
  await press("Submit");
  expect(board.send.mock.calls.map(([text, given]) => [text.includes("£20"), given])).toEqual([[true, { card: "a.md", tab: "inbox" }]]);
  expect([held.get("a.md")!.text.includes("done: answered"), held.get("a.md")!.text.includes("£20"), el.dataset["state"]]).toEqual([true, true, "done"]);
});

it("a dismissed card leaves Undo in its place, and Undo brings it back", async () => {
  const { held } = open({ "a.md": ASK }), { el, states, press } = await placed("a.md");
  await press("Dismiss");
  expect([held.get("a.md")!.text.includes("done: dismissed"), el.querySelector(".t-gone") !== null]).toEqual([true, true]);
  await press("Undo");
  expect([held.get("a.md")!.text.includes("done:"), states]).toEqual([false, ["waits", "undo", "waits"]]);
});

it("draws nothing where the page does not reach the Inbox or it has no such card, and the card once it comes", async () => {
  open({ "a.md": ASK }, { reaches: [] });
  expect((await placed("a.md")).el.childNodes.length).toBe(0);
  const { board, put } = open({}), { el, states } = await placed("a.md");
  expect([el.dataset["state"], el.querySelector(".t-card")]).toEqual(["", null]);
  put("b.md", ASK); await settle();
  expect(board.list).toHaveBeenCalledTimes(1);
  put("a.md", ASK); await settle();
  expect([states, el.querySelector(".entry-title")!.textContent]).toEqual([["waits"], "Restock?"]);
});

it("words being typed stay as the card is drawn again; its title opens it in the Inbox", async () => {
  const { board, tell } = open({ "a.md": ASK }), { el, press } = await placed("a.md"), field = el.querySelector("textarea")!;
  field.value = "Not yet"; field.focus();
  Object.assign(board.context, { again: false });
  document.documentElement.dataset["locale"] = "zh";
  tell("context");
  expect([el.querySelector("textarea") === field, field.value, document.activeElement === field]).toEqual([true, "Not yet", true]);
  await press("Restock?");
  expect(board.show.mock.calls).toEqual([["inbox", { file: "a.md" }]]);
  const told: unknown[] = [];
  el.addEventListener("cx-card-open", (event) => { event.preventDefault(); told.push((event as CustomEvent).detail); });
  await press("Restock?");
  expect([told, board.show.mock.calls.length]).toEqual([[{ tab: "inbox", file: "a.md" }], 1]);
});

it("a card not opened yet has the Inbox's dot, which goes once the Inbox says it was opened and comes back as cx writes the card again; the part writes no such mark", async () => {
  const { board, held, put } = open({ "a.md": ASK }), { el } = await placed("a.md"), dot = (): boolean => el.querySelector(".t-card")!.classList.contains("t-new");
  const opened = (): void => put("inbox-opened.json", JSON.stringify({ "a.md": held.get("a.md")!.modified }));
  expect(dot()).toBe(true);
  opened(); await settle();
  expect([dot(), (await placed("a.md")).el.querySelector(".t-new")]).toEqual([false, null]);
  put("a.md", ASK.replace("6 a day", "7 a day")); await settle();
  expect(dot()).toBe(true);
  // A list that does not come leaves the card as it stands.
  board.read.mockRejectedValueOnce(new Error("busy"));
  opened(); await settle();
  expect([dot(), el.dataset["state"], board.write.mock.calls.length]).toEqual([true, "waits", 0]);
});

it("the card is this part's own, also on a page that carries an older copy of it", async () => {
  open({ "a.md": ASK });
  const older = vi.fn(() => { throw new Error("older copy"); }), own = (window as unknown as { cxInboxCard: unknown }).cxInboxCard;
  Object.assign(window, { cxInboxCard: older });
  expect([(await placed("a.md")).el.querySelector(".entry-title")!.textContent, older.mock.calls.length]).toEqual(["Restock?", 0]);
  Object.assign(window, { cxInboxCard: own });
});

it("words typed and not sent stand on the card drawn anew, and are let go once it is answered elsewhere", async () => {
  const { board, put } = open({ "a.md": ASK, "b.md": FLOOR }), first = await placed("a.md");
  const type = (field: HTMLInputElement | HTMLTextAreaElement, words: string): void => { field.value = words; field.dispatchEvent(new Event("input", { bubbles: true })); };
  type(first.el.querySelector("textarea")!, "Not y");
  first.el.remove();
  const anew = await placed("a.md");
  expect(anew.el.querySelector("textarea")!.value).toBe("Not y");
  put("a.md", ASK.replace("asks: true", "asks: true\ndone: answered")); await settle();
  anew.el.remove(); put("a.md", ASK); await settle();
  expect((await placed("a.md")).el.querySelector("textarea")!.value).toBe("");
  // A question's own words go through the kit, which hands them over as they are left and draws them where it is given them.
  type Given = { left?: string[]; leave: (what?: string[]) => void };
  const host = window as unknown as { Kit: { questions: (given: Given) => HTMLElement } }, was = host.Kit.questions, given: Given[] = [];
  host.Kit = { ...host.Kit, questions: (one) => { given.push(one); return was(one); } };
  for (const what of [["£18"], undefined, undefined]) { const { el } = await placed("b.md"); given.at(-1)!.leave(what); el.remove(); }
  expect(given.map((one) => one.left)).toEqual([[""], ["£18"], [""]]);
  expect([board.write.mock.calls.length, board.send.mock.calls.length]).toEqual([0, 0]);
});

it("the card is the Inbox's own, element for element, in both languages", async () => {
  const files = { "a.md": stopped("balance", FROM), "b.md": FLOOR, "c.md": ASK, "d.md": "---\ntitle: Fees rose\nlevel: 3\n---\nUp $41.20.\n" };
  // The last was opened, the others are new.
  const all = { ...files, "inbox-opened.json": JSON.stringify({ "d.md": 1_003 }) };
  for (const locale of ["en", "zh"]) {
    open(all, { locale });
    const mine: string[] = [];
    for (const file of Object.keys(files)) mine.push((await placed(file)).el.querySelector(".t-card")!.outerHTML);
    document.body.innerHTML = /<body[^>]*>([\s\S]*?)<script>/.exec(PAGE)![1]!;
    const { board, held } = open(all, { locale }), bare = (at: At | string): At => (typeof at === "string" ? { tab: "inbox", file: at } : at), { read: from, write: to } = board;
    Object.assign(board, { list: async () => [...held].map(([file, one]) => ({ file, modified: one.modified })), read: (at: string) => from(bare(at)), write: (at: string, text: string) => to(bare(at), text), count: async () => undefined });
    new Function(/<script>([\s\S]*)<\/script>/.exec(PAGE)![1]!)();
    await settle();
    expect(mine.map((one) => one.includes(" t-new"))).toEqual([true, true, true, false]);
    expect(mine).toEqual(Object.keys(files).map((file) => document.querySelector(`.t-card[data-file="${file}"]`)!.outerHTML));
    document.body.replaceChildren();
  }
});

it("draws every one of 80 cards on a page whose board refuses more than 32 asks at once: one list for all, and one read of each file", async () => {
  const names = Array.from({ length: 80 }, (_one, n) => `${n}.md`), { board, put } = open({ ...Object.fromEntries(names.map((name) => [name, ASK])), "inbox-opened.json": "{}" });
  let out = 0, most = 0;
  const limited = <T extends (...given: never[]) => Promise<unknown>>(ask: T) => vi.fn(async (...given: Parameters<T>) => {
    if (out >= 32) throw new Error("busy");
    most = Math.max(most, out += 1);
    try { await new Promise((done) => setTimeout(done, 0)); return await ask(...given); } finally { out -= 1; }
  });
  Object.assign(board, { list: limited(board.list), read: limited(board.read) });
  const cards = names.map((name) => { const el = document.createElement("cx-board-tasks-card"); el.setAttribute("tab", "inbox"); el.setAttribute("file", name); return el; });
  document.body.append(...cards);
  await vi.waitFor(() => { expect(out).toBe(0); expect(cards.filter((el) => el.dataset["state"] === "waits")).toHaveLength(80); });
  expect([board.list.mock.calls.length, board.read.mock.calls.length, most]).toEqual([1, 81, 8]);
  // A card that changes is read alone.
  put("7.md", ASK.replace("Restock?", "Restock the tray?"));
  await vi.waitFor(() => { expect(cards[7]!.textContent).toContain("Restock the tray?"); });
  expect([board.list.mock.calls.length, board.read.mock.calls.length]).toEqual([2, 82]);
});
