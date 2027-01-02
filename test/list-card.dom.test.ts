import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const part = readFileSync(join(ROOT, "page", "inbox-card.js"), "utf8");
const kit = readFileSync(join(dirname(createRequire(import.meta.url).resolve("@comchatx/cx-board/package.json")), "kit", "kit.js"), "utf8");
const windows: Window[] = [];
afterEach(async () => { vi.useRealTimers(); for (const window of windows.splice(0)) await window.happyDOM.close(); });

const FORM = { form: "comchatx.options/1", questions: [{ words: "Restock or cut the price?", options: [{ name: "Restock", line: "3 days" }, { name: "Cut" }] }] };
const ASKS = `---\ntitle: "Restock or cut the price?"\nasks: true\ngroup: Orders\nquestions: ${JSON.stringify(JSON.stringify(FORM))}\n---\nStock is low.\n`, TELLS = `---\ntitle: "Ads last week"\n---\nSpend went up.\n`;
const DONE = ASKS.replace("\n---\nStock", `\ndone: answered\nanswer: "Restock or cut the price?\\nRestock"\n---\nStock`);
const settle = async () => { for (let n = 0; n < 12; n += 1) { await Promise.resolve(); await new Promise((done) => setTimeout(done, 0)); } };

/** The card's element for `file` on the Inbox's own page, as a list makes it: a line, and the card whole beside it. */
async function shown(text: string, given: { send?: (words: string, how: Record<string, unknown>) => Promise<string>; unsend?: ((how: unknown) => Promise<boolean>) | undefined; held?: unknown[]; who?: Record<string, unknown>; beside?: Record<string, string>; markdown?: (words: string) => Promise<string>; read?: (file: string) => void; write?: (file: string, words: string) => void } = {}) {
  const window = new Window({ url: "https://pages.invalid/" }); windows.push(window);
  const files: Record<string, string> = { "a.md": text, ...given.beside }, times: Record<string, number> = {}, heard: Record<string, ((value?: unknown) => void)[]> = {}, sent: unknown[] = []; let clock = 1000;
  const cxBoard = Object.freeze({
    get context() { return { people: [], held: given.held, ...given.who }; },
    on: (name: string, then: (value?: unknown) => void) => { (heard[name] ??= []).push(then); },
    list: async () => Object.keys(files).map((file) => ({ file, modified: times[file] ?? 1000 })),
    read: async (file: string) => { given.read?.(file); if (files[file] === undefined) throw new Error("no_file"); return files[file]; },
    write: async (file: string, words: string, how?: { at?: number }) => { given.write?.(file, words); if (how?.at !== undefined && how.at !== (files[file] === undefined ? 0 : times[file] ?? 1000)) throw new Error("moved"); files[file] = words; times[file] = ++clock; return { modified: clock, size: words.length }; },
    send: async (words: string, how: Record<string, unknown>) => { sent.push([words, how]); return given.send === undefined ? "held" : given.send(words, how); },
    unsend: "unsend" in given ? given.unsend : async () => true,
    markdown: given.markdown ?? (async (words: string) => `<p>${words}</p>`), open: async () => undefined, show: async () => undefined,
    box: () => window.document.createElement("div"),
  });
  Object.assign(window, { cxBoard });
  window.document.write('<!doctype html><html lang="en"><body></body></html>');
  new Function("window", `with (window) { ${kit}\n${part} }`)(window);
  const Card = window.customElements.get("cx-board-tasks-card") as unknown as { props: (row: unknown, beside: unknown) => Record<string, unknown>; headline: (rows: unknown[]) => string };
  const states: string[] = [];
  window.document.body.addEventListener("cx-card-change", (event) => { const { state } = (event as unknown as { detail: { state: string } }).detail; if ((event.target as unknown as HTMLElement).getAttribute("as") === "row") states.push(state); });
  const row = () => ({ file: "a.md", modified: clock, text: files["a.md"], props: Card.props({ file: "a.md", modified: clock, text: files["a.md"] }, {}) });
  const make = (as: string) => { const one = window.document.createElement("cx-board-tasks-card") as unknown as HTMLElement & { own: boolean; row: unknown; key(name: string): boolean; undo(): void }; one.setAttribute("file", "a.md"); one.setAttribute("as", as); one.own = true; one.row = row(); window.document.body.append(one as never); return one; };
  const line = make("row"), whole = make("whole");
  await settle();
  return { given, window, files, line, whole, sent, states, Card, row, press: async (words: string) => { [...line.querySelectorAll("button")].find((one) => one.matches(".m-choice, .m-undo") && one.textContent!.startsWith(words))!.click(); await settle(); }, say: async (name: string, value: unknown) => { for (const one of heard[name] ?? []) one(value); await settle(); }, head: () => files["a.md"]!.split("\n---")[0]! };
}

it("answers at one press, holds the answer ten seconds, and takes it back whole", async () => {
  const back = vi.fn(async () => true), at = await shown(ASKS, { unsend: back });
  await at.press("Restock");
  expect(at.sent).toEqual([["Restock or cut the price?\nRestock", { card: "a.md", hold: 10_000 }]]);
  // The page writes no mark: until cx has the answer the file says what it said.
  expect(at.head().includes("done:")).toBe(false);
  expect([at.line.textContent, at.states.at(-1)]).toEqual(["Answered Restock or cut the price? RestockUndo", "undo"]);
  // The second half of a double press is no Undo.
  await at.press("Undo");
  expect(back).not.toHaveBeenCalled();
  await new Promise((done) => setTimeout(done, 420));
  await at.press("Undo");
  expect(back).toHaveBeenCalledWith({ card: "a.md" });
  expect([at.head().includes("done:"), at.head().includes("group: Orders"), at.states.at(-1)]).toEqual([false, true, "waits"]);
});

it("offers no Undo once the answer has gone: on a board that holds none, at its time, sent early, and where the taking back came too late", async () => {
  const old = await shown(ASKS, { send: async () => "sent", unsend: undefined });
  await old.press("Restock");
  expect([old.sent, old.line.textContent!.includes("Undo"), old.states.at(-1)]).toEqual([[["Restock or cut the price?\nRestock", { card: "a.md" }]], false, "sent"]);
  const early = await shown(ASKS);
  await early.press("Restock");
  await early.say("sent", { card: "a.md" });
  expect([early.states.at(-1), early.line.textContent!.includes("Undo")]).toEqual(["sent", false]);
  // The mark in the file, which the Inbox's extension writes, ends it.
  early.files["a.md"] = DONE; early.line.row = { ...early.row(), modified: 5000 }; await settle();
  expect([early.states.at(-1), early.line.textContent!.includes("Answered")]).toEqual(["over", true]);
  const late = await shown(ASKS, { unsend: async () => false });
  await late.press("Restock");
  await new Promise((done) => setTimeout(done, 420));
  await late.press("Undo");
  expect([late.states.at(-1), late.head().includes("done:")]).toEqual(["sent", false]);
});

it("keeps the card waiting where the answer did not go, and sends nothing over another hand's mark", async () => {
  const lost = await shown(ASKS, { send: async () => { throw new Error("offline"); } });
  await lost.press("Restock");
  expect([lost.head().includes("done:"), lost.states.at(-1), lost.line.querySelector("[role=alert]")!.textContent]).toEqual([false, "waits", "Your answer was not sent."]);
  const other = await shown(ASKS);
  other.files["a.md"] = ASKS.replace("---\n", "---\ndone: dismissed\n");
  await other.press("Restock");
  expect([other.sent, other.states.at(-1)]).toEqual([[], "done"]);
});

it("marks a report done with nothing sent, by its key too, and gives it back", async () => {
  const at = await shown(TELLS);
  expect(at.line.key("1")).toBe(false);
  expect(at.line.key("e")).toBe(true);
  await settle();
  expect([at.sent, /^done: read$/m.test(at.head()), at.states.at(-1), at.whole.dataset["state"]]).toEqual([[], true, "undo", "undo"]);
  await new Promise((done) => setTimeout(done, 420));
  at.line.undo();
  await settle();
  expect([at.head().includes("done:"), at.states.at(-1)]).toEqual([false, "waits"]);
});

it("hands a list the fields people group by, and says what waits in one sentence", async () => {
  const { Card, row } = await shown(ASKS);
  expect(Card.props(row(), { "inbox-sources.json": "{}" })).toMatchObject({ title: "Restock or cut the price?", asks: true, level: 1, done: false, unread: true, source: "cx" });
  expect(Card.headline([{ unread: true, asks: true }, { unread: true }, { asks: true, done: true }])).toBe("2 unread, 1 waiting for your answer");
  expect(Card.headline([{ asks: true }])).toBe("Nothing unread, 1 waiting for your answer");
});

const wait = async (ms: number) => { await new Promise((done) => setTimeout(done, ms)); await settle(); };
const alert = (at: { line: HTMLElement }) => at.line.querySelector("[role=alert]")?.textContent;

it("sends nothing to a question that changed since it was drawn, and shows the one there is", async () => {
  const at = await shown(ASKS);
  at.files["a.md"] = ASKS.replaceAll("Restock or cut the price?", "Close the shop?");
  await at.press("Restock");
  expect([at.sent, at.head().includes("done:"), at.states.at(-1), alert(at)]).toEqual([[], false, "waits", "The question has changed. Your answer was not sent."]);
  expect(at.line.querySelector(".m-t")!.textContent).toBe("Close the shop?");
});

const WRITTEN = '---\ntitle: "What next?"\nasks: true\n---\nTell me.\n';
const box = (at: { line: HTMLElement }) => at.line.querySelector<HTMLInputElement>(".m-own > input")!;
const type = (at: { line: HTMLElement; window: Window }, words: string) => { box(at).value = words; box(at).dispatchEvent(new at.window.Event("input", { bubbles: true }) as unknown as Event); };

it("keeps what a member of an organisation typed in a file of their own, also typed before the board says who looks", async () => {
  const theirs = '{"a.md":"Theirs"}', at = await shown(WRITTEN, { who: { board: "organization" }, beside: { "inbox-unsent.json": theirs, "inbox-unsent-u1.json": theirs, "inbox-unsent-u2.json": '{"b.md":"Mine, on another card"}' } });
  expect(box(at).value).toBe("");
  type(at, "Mine");
  await wait(700);
  expect([at.files["inbox-unsent.json"], at.files["inbox-unsent-u1.json"]]).toEqual([theirs, theirs]);
  at.given.who = { board: "organization", person: "u2" };
  await at.say("context", undefined);
  await wait(50);
  expect(JSON.parse(at.files["inbox-unsent-u2.json"]!)).toEqual({ "a.md": "Mine", "b.md": "Mine, on another card" });
  expect([box(at).value, at.files["inbox-unsent.json"], at.files["inbox-unsent-u1.json"]]).toEqual(["Mine", theirs, theirs]);
  const other = await shown(WRITTEN, { who: { board: "organization", person: "u1" }, beside: { "inbox-unsent-u1.json": theirs, "inbox-unsent-u2.json": '{"a.md":"Mine"}' } });
  expect(box(other).value).toBe("Theirs");
});

it("leaves the field somebody writes in as it is when the page is drawn again, and keeps the caret where the card itself changed", async () => {
  const at = await shown(WRITTEN), doc = at.window.document, field = () => at.line.querySelector(".m-own > input") as unknown as HTMLInputElement, first = field();
  const type = (words: string, caret: number) => { const one = field(); one.value = words; one.dispatchEvent(new at.window.Event("input", { bubbles: true }) as unknown as Event); one.setSelectionRange(caret, caret); };
  first.focus(); type("half", 2);
  await at.say("context", undefined);
  expect([field() === first, doc.activeElement === (first as unknown), first.value, first.selectionStart]).toEqual([true, true, "half", 2]);
  // Written anew by another hand, the card has to be drawn: the words, the focus and the caret go over.
  at.files["a.md"] = WRITTEN.replace("\n---\n", "\nlevel: 2\n---\n");
  at.line.row = { ...at.row(), modified: 5000, text: at.files["a.md"] } as never;
  await settle();
  expect([field() === first, doc.activeElement === (field() as unknown), field().value, field().selectionStart]).toEqual([false, true, "half", 2]);
});

it("writes over no drafts it could not read, and owes what a refused write did not keep", async () => {
  let unread = true, unwritten = true;
  const at = await shown(WRITTEN, { beside: { "inbox-unsent.json": '{"b.md":"Kept"}' }, read: (file) => { if (unread && file === "inbox-unsent.json") throw new Error("busy"); }, write: (file) => { if (unwritten && file === "inbox-unsent.json") throw new Error("busy"); } });
  type(at, "Mine");
  await wait(700);
  expect(at.files["inbox-unsent.json"]).toBe('{"b.md":"Kept"}');
  unread = false;
  await wait(5100);
  expect(at.files["inbox-unsent.json"]).toBe('{"b.md":"Kept"}');
  unwritten = false;
  await wait(5100);
  expect(JSON.parse(at.files["inbox-unsent.json"]!)).toEqual({ "a.md": "Mine", "b.md": "Kept" });
}, 15_000);

const UNSURE = "No reply came back. Your answer may or may not have gone: look in the conversation first.";
it("leaves Undo to be pressed again where the taking back got no answer", async () => {
  let line = false;
  const at = await shown(ASKS, { unsend: async () => { if (!line) throw new Error("unavailable"); return true; } });
  await at.press("Restock");
  await wait(420);
  await at.press("Undo");
  expect([at.states.at(-1), at.line.textContent!.includes("Undo"), alert(at)]).toEqual(["undo", true, UNSURE]);
  line = true;
  await at.press("Undo");
  expect([at.states.at(-1), at.head().includes("done:"), alert(at)]).toEqual(["waits", false, undefined]);
});

it("says that nobody knows where no reply came, to the answer or to the taking back", async () => {
  const at = await shown(ASKS, { send: async () => { throw new Error("unanswered"); } });
  await at.press("Restock");
  expect([at.states.at(-1), at.head().includes("done:"), alert(at)]).toEqual(["waits", false, UNSURE]);
  const early = await shown(ASKS, { unsend: async () => { throw new Error("unanswered"); } });
  await early.press("Restock");
  await wait(420);
  await early.press("Undo");
  await early.say("sent", { card: "a.md" });
  expect([early.states.at(-1), early.line.textContent!.includes("Undo"), alert(early)]).toEqual(["sent", false, UNSURE]);
});

const WORDS = "Restock or cut the price?\nRestock";
it("draws an answer that waits from the board's list alone: on a page opened again, with its words and the rest of its time, and taken back with no write", async () => {
  const write = vi.fn(), at = await shown(ASKS, { held: [{ tab: "inbox", card: "a.md", words: WORDS, until: Date.now() + 4000 }], write });
  await at.say("context", undefined);
  expect([at.line.dataset["state"], at.line.textContent]).toEqual(["undo", "Answered Restock or cut the price? RestockUndo"]);
  await at.press("Undo");
  expect([at.line.dataset["state"], at.sent, write.mock.calls.filter(([file]) => file === "a.md")]).toEqual(["waits", [], []]);
});

it("keeps an answer whose time is up and that nobody took as answered, and says it is sent once the board lists it no more", async () => {
  const at = await shown(ASKS, { held: [{ tab: "inbox", card: "a.md", words: WORDS, until: Date.now() - 60_000 }] });
  await at.say("context", undefined);
  expect([at.line.dataset["state"], at.line.textContent!.includes("Undo"), at.line.querySelector(".m-choice")]).toEqual(["sent", false, null]);
  at.given.held = [];
  await at.say("context", undefined);
  expect(at.line.dataset["state"]).toBe("sent");
});

it("goes by its file again where cx has the answer and no mark comes, saying so of a question that was another by then", async () => {
  const at = await shown(ASKS, { send: async () => "sent", unsend: undefined });
  const later: [() => void, number][] = [], window = at.window as unknown as { setTimeout: (then: () => void, ms: number) => number };
  window.setTimeout = (then, ms) => later.push([then, ms]);
  [...at.line.querySelectorAll("button")].find((one) => one.textContent!.startsWith("Restock") && one.matches(".m-choice"))!.click();
  for (let n = 0; n < 40; n += 1) await Promise.resolve();
  expect(at.line.dataset["state"]).toBe("sent");
  at.files["a.md"] = ASKS.replaceAll("Restock or cut the price?", "Close the shop?");
  at.line.row = { ...at.row(), modified: 9000 };
  expect(at.line.dataset["state"]).toBe("sent");
  for (const [then, ms] of later) if (ms === 30_000) then();
  expect([at.line.dataset["state"], at.line.querySelector(".m-t")!.textContent, alert(at), at.sent.length]).toEqual(["waits", "Close the shop?", "The question has changed. Your answer to the earlier one was sent.", 1]);
});

it("prints a first question that says the title again once, and the person's own words above a report in two lines as text", async () => {
  const both = { form: FORM.form, questions: [FORM.questions[0]!, { words: "By sea?", options: [{ name: "Sea" }, { name: "Air" }] }] };
  const at = await shown(ASKS.replace(/questions: .*/, `questions: ${JSON.stringify(JSON.stringify(both))}`));
  expect(at.line.querySelector(".m-asked")!.textContent).toBe("1/2 ");
  expect(at.whole.querySelector(".kit-asked > .entry-title")!.classList.contains("t-hide")).toBe(true);
  const long = await shown(`---\ntitle: "Ads"\nasked: ${JSON.stringify(["## Look\n**all** of it"])}\n---\nDone.\n`), words = long.whole.querySelector<HTMLButtonElement>(".t-q-words")!;
  expect([words.textContent!.endsWith("Look all of it"), words.getAttribute("aria-expanded")]).toEqual([true, "false"]);
  words.click();
  expect(words.getAttribute("aria-expanded")).toBe("true");
});

const THREE = { form: FORM.form, questions: [{ words: "Which?", options: [{ name: "Blue" }, { name: "Green" }] }, { words: "How?", options: [{ name: "Sea" }, { name: "Air" }] }, { words: "Who?", options: [{ name: "Factory" }, { name: "Depot" }] }] };
const threeAsked = (form: unknown = THREE) => shown(`---\ntitle: "Three"\nasks: true\nquestions: ${JSON.stringify(JSON.stringify(form))}\n---\nWords.\n`);
type Three = Awaited<ReturnType<typeof threeAsked>>;
/** A choice, or a press, on the card beside the list. */
const beside = async (at: Three, words: string) => {
  const label = [...at.whole.querySelectorAll("label")].find((one) => one.textContent === words);
  if (label === undefined) [...at.whole.querySelectorAll("button")].find((one) => one.textContent === words)!.click();
  else { const input = label.querySelector("input")!; input.checked = true; input.dispatchEvent(new at.window.Event("change") as never); }
  await settle();
};
const steps = (at: Three) => [at.line.querySelector(".m-step")?.textContent?.trim(), at.whole.querySelector(".kit-pager > span")?.textContent?.replace(" of ", "/")];
const pressed = (at: Three) => [at.line.querySelector('.m-choice[aria-pressed="true"]')?.textContent, [...at.whole.querySelectorAll("label")].find((one) => one.querySelector("input")!.checked)?.textContent];
const three = (...answers: string[]) => THREE.questions.map((one, n) => `${one.words}\n${answers[n]}`).join("\n\n");

it("has one draft a card: the line and the card beside it stand at one question, and what was picked last is sent, on whichever side", async () => {
  const at = await threeAsked();
  await at.press("Green"); expect(steps(at)).toEqual(["2/3", "2/3"]);
  await beside(at, "Air"); expect(pressed(at)).toEqual(["Air", "Air"]);
  await at.press("Sea"); expect(steps(at)).toEqual(["3/3", "3/3"]);
  at.whole.querySelector<HTMLButtonElement>('[data-focus="previous"]')!.click(); at.whole.querySelector<HTMLButtonElement>('[data-focus="previous"]')!.click(); await settle();
  expect([steps(at), pressed(at)]).toEqual([["1/3", "1/3"], ["Green", "Green"]]);
  await beside(at, "Blue"); await beside(at, "Next question");
  await at.press("Air"); await at.press("Depot");
  expect(at.sent).toEqual([[three("Blue", "Air", "Depot"), { card: "a.md", hold: 10_000 }]]);
});

it("after Undo has the draft as it was sent on both sides, from its first question, and sends it as it was changed on either", async () => {
  const at = await threeAsked(), last = () => at.sent.at(-1);
  await at.press("Green"); await at.press("Air"); await at.press("Depot");
  expect(last()).toEqual([three("Green", "Air", "Depot"), { card: "a.md", hold: 10_000 }]);
  await wait(420); await at.press("Undo");
  expect([steps(at), pressed(at)]).toEqual([["1/3", "1/3"], ["Green", "Green"]]);
  await at.press("Blue"); await beside(at, "Next question"); await beside(at, "Submit");
  expect(last()).toEqual([three("Blue", "Air", "Depot"), { card: "a.md", hold: 10_000 }]);
  await wait(420); await at.press("Undo");
  await beside(at, "Green"); await beside(at, "Next question"); await at.press("Air"); await at.press("Depot");
  expect(last()).toEqual([three("Green", "Air", "Depot"), { card: "a.md", hold: 10_000 }]);
});

it("keeps the words under the other answer in the same draft, and takes a digit for a choice of the question that stands there", async () => {
  const at = await threeAsked();
  expect([at.whole.key("2"), at.whole.key("9")]).toEqual([true, false]); await settle();
  expect(steps(at)).toEqual(["2/3", "2/3"]);
  await at.press("Another");
  const field = () => at.line.querySelector<HTMLInputElement>(".m-own > input")!, own = () => at.whole.querySelector<HTMLInputElement>('[data-focus="own"]')!;
  const first = field(); first.focus();
  first.value = "Ask first"; first.dispatchEvent(new at.window.Event("input") as never); first.setSelectionRange(3, 3); await settle();
  await at.say("context", undefined);
  // The field somebody writes in is the same one still, with the caret where it was.
  expect([own().value, field() === first, at.window.document.activeElement === (first as unknown), first.selectionStart]).toEqual(["Ask first", true, true, 3]);
  own().value = "Ask them first"; own().dispatchEvent(new at.window.Event("input", { bubbles: true }) as never); (at.window.document.activeElement as unknown as HTMLElement | null)?.blur(); await settle();
  expect(field().value).toBe("Ask them first");
  await beside(at, "Next question"); await at.press("Factory");
  expect(at.sent).toEqual([[three("Green", "Ask them first", "Factory"), { card: "a.md", hold: 10_000 }]]);
});

it("has the ticks of a question that takes several in the same draft, pressed on either side, and sends them together", async () => {
  const at = await threeAsked({ ...THREE, questions: [{ ...THREE.questions[0]!, several: true }, ...THREE.questions.slice(1)] });
  const ticks = () => [[...at.line.querySelectorAll('.m-choice[aria-pressed="true"]')].map((one) => one.textContent), [...at.whole.querySelectorAll("label")].filter((one) => one.querySelector("input")!.checked).map((one) => one.textContent)];
  await at.press("Green"); expect(ticks()).toEqual([["Green"], ["Green"]]);
  const blue = [...at.whole.querySelectorAll("label")].find((one) => one.textContent === "Blue")!.querySelector("input")!;
  blue.dispatchEvent(new at.window.Event("change") as never); await settle();
  expect(ticks()).toEqual([["Blue", "Green"], ["Blue", "Green"]]);
  await at.press("Blue"); expect([ticks(), steps(at)]).toEqual([[["Green"], ["Green"]], ["1/3", "1/3"]]);
  await at.press("Blue"); await at.press("Next question"); expect(steps(at)).toEqual(["2/3", "2/3"]);
  await at.press("Sea"); await at.press("Depot");
  expect(at.sent).toEqual([[three("Blue, Green", "Sea", "Depot"), { card: "a.md", hold: 10_000 }]]);
});

it("leaves the keyboard on the line's side after every press there that goes on, so the next digit counts", async () => {
  const at = await threeAsked({ ...THREE, questions: [{ ...THREE.questions[0]!, several: true }, ...THREE.questions.slice(1)] }), doc = at.window.document;
  // The list takes no digit from a field: it answers the key only where the keyboard is on none.
  const digit = async (key: string) => { const on = doc.activeElement as unknown as HTMLElement | null; const free = on?.closest("input, textarea") === null && !at.whole.contains(on); if (free) at.whole.key(key); await settle(); return free; };
  await at.press("Green"); await at.press("Next question"); expect([steps(at), at.whole.contains(doc.activeElement as never)]).toEqual([["2/3", "2/3"], false]);
  await at.press("Another");
  const field = at.line.querySelector<HTMLInputElement>(".m-own > input")!; expect(doc.activeElement === (field as unknown)).toBe(true);
  field.value = "half"; field.dispatchEvent(new at.window.Event("input") as never);
  field.dispatchEvent(new at.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as never); await settle();
  expect(steps(at)).toEqual(["3/3", "3/3"]);
  expect(await digit("2")).toBe(true);
  expect(at.sent).toEqual([[three("Green", "half", "Depot"), { card: "a.md", hold: 10_000 }]]);
});

it("takes one digit after another, the keyboard on nothing between them", async () => {
  const at = await threeAsked(), doc = at.window.document;
  // As a browser has it: the page's body takes no focus, so what has the keyboard keeps it.
  Object.defineProperty(doc.body, "focus", { value: () => undefined });
  for (const key of ["2", "1", "2"]) { expect(at.whole.contains(doc.activeElement as never)).toBe(false); at.whole.key(key); await settle(); }
  expect(at.sent).toEqual([[three("Green", "Sea", "Depot"), { card: "a.md", hold: 10_000 }]]);
});

it("shows a table drawn or not yet, never its bars; where the board draws none, as written", async () => {
  const REPORT = "---\ntitle: Last week\nwritten: 2026-12-31T10:00:00Z\n---\n**What** sold.\n\n| Site | Units |\n|---|---|\n| US | 110 |\n\nMore tomorrow.\n";
  let drawn!: (html: string) => void, refuse!: (error: Error) => void;
  const at = await shown(REPORT, { markdown: () => new Promise((done) => { drawn = done; }) });
  expect(at.whole.textContent).toContain("What sold."); expect(at.whole.textContent).toContain("More tomorrow.");
  expect(at.whole.textContent).not.toContain("|");
  drawn("<p>What sold.</p><table><tr><td>US</td><td>110</td></tr></table>"); await settle();
  expect(at.whole.querySelector("table")?.textContent).toBe("US110");
  const plain = await shown(REPORT, { markdown: () => new Promise((_, no) => { refuse = no; }) });
  refuse(new Error("refused")); await settle();
  expect(plain.whole.textContent).toContain("| US | 110 |");
  // The line in the list takes the first paragraph, as plain words.
  const TABLE = "| Site | Units |\n|:--|--:|\n| US | 110 |\n", snip = async (body: string) => (await shown(`---\ntitle: T\nwritten: 2026-12-31T10:00:00Z\n---\n${body}`)).line.querySelector(".m-snip")?.textContent;
  for (const [body, words] of [
    [`## Week 1\n\n**What** sold, in\n[two](https://example.com) lines.\n\nMore tomorrow.\n`, "What sold, in two lines."],
    [`What sold:\n${TABLE}`, "What sold:"], [`What sold:\n\n${TABLE}`, "What sold:"], ["What sold:\nSite | Units\n--- | ---\nUS | 110\n", "What sold:"], [TABLE, ""],
    ["Two things:\n- one\n- two\n", "Two things:"], ["Two things:\n1. one\n", "Two things:"], ["Seen here ![a cup](cup.png) today.\n", "Seen here"], ["One.\n\n---\n\nTwo.\n", "One."], ["-5% this week, 3.5 a day.\n", "-5% this week, 3.5 a day."],
  ]) expect([body, await snip(body!)]).toEqual([body, words]);
});

it("shows a question's words once when it was answered in the chat", async () => {
  const at = await shown(`${ASKS.replace("\n---\n", '\ndone: answered\ndoneAt: 2026-12-31T11:00:00Z\nanswer: "Cut it, please"\n---\n').trimEnd()}\n\nWhite suits more rooms.\n`);
  expect(at.whole.textContent!.split("White suits more rooms.")).toHaveLength(2);
  expect(at.whole.textContent!.split("Cut it, please")).toHaveLength(2);
});

describe("put off", () => {
  const iso = (from: number) => { const one = new Date(); one.setDate(one.getDate() + from); return `${one.getFullYear()}-${String(one.getMonth() + 1).padStart(2, "0")}-${String(one.getDate()).padStart(2, "0")}`; };
  const menu = (at: Awaited<ReturnType<typeof shown>>) => at.window.document.querySelector(".m-menu") as unknown as HTMLElement | null;
  const choose = async (at: Awaited<ReturnType<typeof shown>>, words: string) => { [...menu(at)!.querySelectorAll("button")].find((one) => one.textContent!.startsWith(words))!.click(); await settle(); };
  const from = (at: Awaited<ReturnType<typeof shown>>, el = at.line) => (el.querySelector("[data-later]") as HTMLElement).click();

  it("writes the day into the card's head, tells cx nothing, and is taken back whole", async () => {
    const at = await shown(ASKS); from(at);
    expect([...menu(at)!.querySelectorAll("button > span:first-child")].map((one) => one.textContent)).toEqual(new Date(`${iso(1)}T00:00`).getDay() === 1 ? ["Tomorrow", "Pick a day", "Someday"] : ["Tomorrow", "Next Monday", "Pick a day", "Someday"]);
    await choose(at, "Tomorrow");
    expect([menu(at), at.sent, at.states.at(-1)]).toEqual([null, [], "undo"]);
    expect(at.head()).toContain(`later: ${iso(1)}`); expect(at.head()).not.toContain("done:");
    expect(at.line.textContent).toMatch(/^Put off Restock or cut the price\? .+Undo$/);
    expect(at.Card.props(at.row(), {})).toMatchObject({ later: iso(1), unread: false, done: false });
    expect(at.Card.headline([at.Card.props(at.row(), {})])).toBe("All caught up");
    await new Promise((done) => setTimeout(done, 420));
    await at.press("Undo");
    expect([at.head().includes("later:"), at.head().includes("group: Orders"), at.states.at(-1)]).toEqual([false, true, "waits"]);
  });

  it("is a card like any other from its day on, unread and as if written that day, also where somebody looked at it before", async () => {
    const old = (day: string) => `---\ntitle: "T"\nasks: true\nwritten: 2020-01-01T10:00:00Z\nlater: ${day}\n---\nWords.\n`;
    const at = await shown(old(iso(0)));
    expect(at.Card.props(at.row(), {})).toMatchObject({ later: null, unread: true, asks: true, written: new Date(`${iso(0)}T00:00`).getTime() });
    for (const day of [iso(1), "someday"]) {
      const off = await shown(old(day)); (off.whole as unknown as { seen(): void }).seen(); await settle();
      expect(off.files["inbox-opened.json"]).toBeUndefined();
      expect([off.line.querySelector(".m-unread"), off.line.querySelector(".m-choices")]).toEqual([null, null]);
      from(off); await choose(off, "Bring back now");
      expect([off.head().includes("later:"), off.head().includes("written: 2020-01-01T10:00:00Z"), off.line.querySelector(".m-choices") !== null]).toEqual([false, true, true]);
    }
    // The word in a card's text is no day.
    expect((await shown("---\ntitle: T\n---\nlater: 2099-01-01\n")).Card.props({ file: "a.md", modified: 1, text: "---\ntitle: T\n---\nlater: 2099-01-01\n" }, {})).toMatchObject({ later: null });
  });

  it("shows the day it comes back and not the day it is due, in a wide line and in a narrow one", async () => {
    for (const later of [iso(3), "someday"]) for (const tight of [false, true]) {
      const at = await shown(`---\ntitle: T\nasks: true\ndue: 2030-06-15\nlater: ${later}\n---\nWords.\n`); const given = at.row();
      // A list hands every field of the card's head.
      (at.line as unknown as { row: unknown }).row = { ...given, props: { ...given.props, due: "2030-06-15" } };
      at.line.toggleAttribute("tight", tight); at.line.setAttribute("show", "due"); await settle();
      const one = new Date(`${iso(3)}T00:00`);
      expect([at.line.querySelector(".m-due"), at.line.querySelector(".m-when")!.textContent]).toEqual([null, later === "someday" ? "" : expect.stringContaining(String(one.getDate()))]);
    }
  });

  it("offers a month from tomorrow on, by the arrow keys too, and shuts on Escape", async () => {
    const at = await shown(ASKS); (at.whole as unknown as { key(name: string): boolean }).key("h");
    expect(menu(at)).not.toBeNull();
    await choose(at, "Pick a day");
    const press = (key: string) => at.window.document.activeElement!.dispatchEvent(new at.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }) as never), on = () => at.window.document.activeElement!.textContent;
    expect(on()).toBe(String(Number(iso(1).slice(8))));
    press("ArrowRight"); expect(on()).toBe(String(Number(iso(2).slice(8))));
    press("Escape"); expect(menu(at)).toBeNull();
    from(at); await choose(at, "Pick a day"); (at.window.document.activeElement as unknown as HTMLElement).click(); await settle();
    expect(at.head()).toContain(`later: ${iso(1)}`);
  });
});

it("leaves the keys of a word still being composed in the line to the input method", async () => {
  const at = await shown('---\ntitle: "T"\nasks: true\n---\nWords.\n'), input = at.line.querySelector(".m-own > input") as HTMLInputElement;
  input.focus(); input.value = "ni"; input.dispatchEvent(new at.window.Event("input", { bubbles: true }) as never);
  const press = (key: string, more: object) => { const event = new at.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }); for (const [name, value] of Object.entries(more)) Object.defineProperty(event, name, { value }); input.dispatchEvent(event as never); };
  for (const more of [{ isComposing: true }, { keyCode: 229 }]) for (const key of ["Escape", "Enter"]) { press(key, more); await settle(); expect([at.window.document.activeElement === (input as unknown), at.states.at(-1) ?? "waits"]).toEqual([true, "waits"]); }
  press("Escape", {}); expect(at.window.document.activeElement === (input as unknown)).toBe(false);
});

it("keeps a multiplication in a line's words, and shows no line of indented code", async () => {
  const snip = async (body: string) => (await shown(`---\ntitle: T\nwritten: 2026-12-31T10:00:00Z\n---\n${body}`)).line.querySelector(".m-snip")?.textContent;
  expect([await snip("A box of 3 * 4 * 5, *small*.\n"), await snip("    const x = 1;\n")]).toEqual(["A box of 3 * 4 * 5, small.", ""]);
});
