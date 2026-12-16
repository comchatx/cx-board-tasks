// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A press is said when its write has answered, a write that fails is said on its card, and the cards are drawn as their reads answer.
beforeEach(() => { document.documentElement.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 400, bottom: 800, width: 400, height: 800, toJSON: () => ({}) }) as DOMRect; });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); vi.restoreAllMocks(); });

const ROOT = process.cwd();
const PAGE = readFileSync(join(ROOT, "page", "inbox.html"), "utf8");
const KIT = readFileSync(join(ROOT, "node_modules", "@comchatx", "cx-board", "kit", "kit.js"), "utf8");
const SCRIPT = /<script>([\s\S]*)<\/script>/.exec(PAGE)![1]!;
const BODY = /<body[^>]*>([\s\S]*?)<script>/.exec(PAGE)![1]!;

type Held = { readonly file: string; readonly answer: (ok: boolean) => void };

/**
 * The board over files kept here. A verb named in `slow` answers only when the test lets it go (`let`), each ask held in `out`; a file
 * named in `never` is never answered; `refused` holds the files whose writes end `board_unreadable`.
 */
function open(files: Record<string, string>, locale = "en") {
  let clock = 1_000;
  const held = new Map(Object.entries(files).map(([file, text]) => [file, { text, modified: clock++ }]));
  const slow = new Set<string>(), never = new Set<string>(), refused = new Set<string>(), failing = new Set<string>();
  const out: Record<string, Held[]> = { read: [], write: [] };
  const asked: [string, string?][] = [];
  const counts: number[] = [];
  const hearing: ((value?: unknown) => void)[] = [];
  const answer = <T,>(verb: string, file: string, act: () => T): Promise<T> => {
    asked.push([verb, file]);
    if (never.has(file) && verb === "read") return new Promise<T>(() => {});
    return new Promise<T>((done, fail) => {
      const go = (ok: boolean): void => { if (!ok) { fail(new Error("board_unreadable")); return; } try { done(act()); } catch (error) { fail(error); } };
      if (slow.has(verb)) out[verb]!.push({ file, answer: go });
      else queueMicrotask(() => go(!(verb === "write" && refused.has(file)) && !(verb === "read" && failing.has(file))));
    });
  };
  const board = {
    context: { theme: "light", locale, width: 400, quote: false },
    on: (name: string, listener: (value?: unknown) => void) => { if (name === "files") hearing.push(listener); },
    open: vi.fn(async () => undefined),
    list: vi.fn(async () => { asked.push(["list"]); return [...held].map(([file, one]) => ({ file, modified: one.modified, size: one.text.length })); }),
    read: vi.fn((file: string) => answer("read", file, () => { const one = held.get(file); if (one === undefined) throw new Error("no_file"); return one.text; })),
    write: vi.fn((file: string, text: string) => answer("write", file, () => { const modified = clock++; held.set(file, { text, modified }); return { modified, size: text.length }; })),
    send: vi.fn(async () => "sent"), draft: vi.fn(), show: vi.fn(async () => undefined),
    count: vi.fn(async (n: number) => { counts.push(n); return undefined; }),
    box: vi.fn(() => document.createElement("div")),
  };
  document.documentElement.dataset["locale"] = locale;
  document.body.className = "kit";
  document.body.innerHTML = BODY;
  Object.defineProperty(window, "cxBoard", { configurable: true, value: board });
  new Function(KIT)();
  new Function(SCRIPT)();
  const tell = (files?: { file: string; modified: number }[]): void => { for (const one of hearing) one(files === undefined ? undefined : { files }); };
  const release = (verb: string, ok = true): void => { const all = out[verb]!.splice(0); for (const one of all) one.answer(ok); };
  return { board, held, slow, never, refused, failing, out, asked, counts, tell, release };
}

const settle = async (): Promise<void> => { for (let n = 0; n < 20; n += 1) await new Promise((done) => setTimeout(done, 0)); };
const titles = (): string[] => [...document.querySelectorAll(".t-card .entry-title")].map((one) => one.textContent ?? "");
const cardOf = (file: string): HTMLElement | null => document.querySelector<HTMLElement>(`.t-card[data-file="${file}"]`);
const heard = (): string | null => document.querySelector(".unseen[role=status]")!.textContent;
const markOf = (file: string): HTMLButtonElement => cardOf(file)!.querySelector<HTMLButtonElement>(".t-mark:not(.t-copy)")!;
const failOn = (file: string): string | null => cardOf(file)?.querySelector("[role=alert]")?.textContent ?? null;
const TELL = (title: string, level = 1): string => `---\ntitle: ${title}\nlevel: ${String(level)}\n---\nWords.\n`;
const ASK = (title: string): string => `---\ntitle: ${title}\nasks: true\n---\nWords?\n`;

it("keeps a card whose 完成 could not be written in its place, says on it that it did not go through until the next press on it", async () => {
  const made = open({ "a.md": TELL("Storage fees rose"), "b.md": TELL("Ads spend up") });
  await settle();
  made.refused.add("a.md");
  markOf("a.md").click();
  await settle();
  expect([titles(), failOn("a.md")]).toEqual([["Ads spend up", "Storage fees rose"], "That did not go through. Try again."]);
  made.refused.delete("a.md");
  markOf("a.md").click();
  await settle();
  expect([titles(), failOn("a.md"), made.held.get("a.md")!.text.includes("\ndone: read\n")]).toEqual([["Ads spend up"], null, true]);
});

it("keeps a card whose 忽略 could not be written, with the failure said on it and no line to take back a dismissal that was not kept", async () => {
  const made = open({ "b.md": ASK("Restock the blue kettle?") }, "zh");
  await settle();
  made.refused.add("b.md");
  markOf("b.md").click();
  await settle();
  expect([titles(), failOn("b.md"), document.querySelector(".t-gone")]).toEqual([["Restock the blue kettle?"], "没有成功，请重试。", null]);
});

it("draws the cards as their reads answer, says the count once when every read has answered, and holds no card for one read that does not answer", async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < 51; n += 1) files[`c${String(n).padStart(2, "0")}.md`] = TELL(`Card ${String(n).padStart(2, "0")}`);
  const made = open(files);
  made.slow.add("read");
  await settle();
  // The page's own files and the first cards answer; the rest stay out.
  for (let round = 0; round < 3; round += 1) { const now = made.out["read"]!.splice(0, made.out["read"]!.length); for (const one of now) one.answer(true); await settle(); if (document.querySelectorAll(".t-card").length > 0) break; }
  const early = document.querySelectorAll(".t-card").length;
  expect([early > 0 && early < 51, made.counts]).toEqual([true, []]);
  made.never.add("c25.md");
  made.slow.delete("read");
  for (const one of made.out["read"]!.splice(0)) if (one.file !== "c25.md") one.answer(true);
  await settle();
  expect([document.querySelectorAll(".t-card").length, made.counts]).toEqual([50, []]);
});

it("says the count once, true, when every read has answered, one that failed left for the next look, which reads it again", async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < 51; n += 1) files[`c${String(n).padStart(2, "0")}.md`] = TELL(`Card ${String(n).padStart(2, "0")}`);
  const made = open(files);
  made.failing.add("c25.md");
  await settle();
  expect([document.querySelectorAll(".t-card").length, made.counts]).toEqual([50, [50]]);
  made.failing.delete("c25.md");
  made.tell();
  await settle();
  expect([document.querySelectorAll(".t-card").length, made.counts.at(-1)]).toEqual([51, 51]);
});

for (const kind of ["touch", "pen", "mouse"] as const) it(`puts no card read later above a drawn one while a ${kind} is on the list, nor within half a second of its lift, and draws it in its place once the list is still`, async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < 40; n += 1) files[`c${String(n).padStart(2, "0")}.md`] = TELL(`Card ${String(n).padStart(2, "0")}`, n === 2 ? 3 : 1);
  const made = open(files);
  made.slow.add("read");
  await settle();
  // The newest are read first: the page's files and c39 down to c24, the first wave.
  for (let round = 0; round < 3 && document.querySelectorAll(".t-card").length === 0; round += 1) { for (const one of made.out["read"]!.splice(0)) one.answer(true); await settle(); }
  const under = document.querySelector<HTMLElement>(".t-card")!, name = under.querySelector(".entry-title")!.textContent!;
  if (kind === "mouse") under.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }));
  else under.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: kind }));
  made.slow.delete("read");
  made.release("read");
  await settle();
  const placedWhile = titles().indexOf("Card 02");
  expect([placedWhile === -1 || placedWhile > titles().indexOf(name), titles()[0]]).toEqual([true, name]);
  if (kind === "mouse") document.getElementById("page")!.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
  else {
    window.dispatchEvent(new PointerEvent("pointerup", { pointerType: kind }));
    await new Promise((done) => setTimeout(done, 300));
    expect(titles()[0]).toBe(name);
    await new Promise((done) => setTimeout(done, 300));
  }
  await settle();
  expect(titles()[0]).toBe("Card 02");
});

it("draws the card that waited half a second after a finger's lift by the page's own timer, on a computer whose clock runs slow", async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < 40; n += 1) files[`c${String(n).padStart(2, "0")}.md`] = TELL(`Card ${String(n).padStart(2, "0")}`, n === 2 ? 3 : 1);
  const made = open(files);
  made.slow.add("read");
  await settle();
  for (let round = 0; round < 3 && document.querySelectorAll(".t-card").length === 0; round += 1) { for (const one of made.out["read"]!.splice(0)) one.answer(true); await settle(); }
  const under = document.querySelector<HTMLElement>(".t-card")!;
  under.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
  made.slow.delete("read");
  made.release("read");
  await settle();
  // From the lift on, the computer's clock reads half the time that passes.
  const real = Date.now.bind(Date), from = real();
  vi.spyOn(Date, "now").mockImplementation(() => from + (real() - from) / 2);
  window.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch" }));
  await new Promise((done) => setTimeout(done, 600));
  await settle();
  expect(titles()[0]).toBe("Card 02");
});

it("hears its own writes named back to it without reading the tab again", async () => {
  const made = open({ "a.md": TELL("Storage fees rose"), "b.md": TELL("Ads spend up") });
  await settle();
  markOf("a.md").click();
  await settle();
  const before = made.asked.length;
  made.tell([{ file: "a.md", modified: made.held.get("a.md")!.modified }]);
  await settle();
  expect(made.asked.slice(before)).toEqual([]);
});

it("keeps a card pressed 完成 in its row, its mark busy and nothing said, until its write has answered; then it leaves and is said", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const made = open({ "a.md": TELL("Storage fees rose"), "b.md": TELL("Ads spend up") });
  await vi.advanceTimersByTimeAsync(50);
  made.slow.add("write");
  markOf("a.md").click();
  await vi.advanceTimersByTimeAsync(100);
  expect([titles(), cardOf("a.md")?.getAttribute("aria-busy") ?? null, heard()]).toEqual([["Ads spend up", "Storage fees rose"], null, ""]);
  await vi.advanceTimersByTimeAsync(400);
  expect([titles(), cardOf("a.md")!.getAttribute("aria-busy"), markOf("a.md").classList.contains("t-going"), heard()]).toEqual([["Ads spend up", "Storage fees rose"], "true", true, ""]);
  made.release("write");
  await vi.advanceTimersByTimeAsync(50);
  expect([titles(), heard()]).toEqual([["Ads spend up"], "Marked as done"]);
});

it("asks the board about fifty times at most for twenty presses of 完成, the board saying something changed every second press", async () => {
  const files: Record<string, string> = {};
  for (let n = 0; n < 51; n += 1) files[`c${String(n).padStart(2, "0")}.md`] = TELL(`Card ${String(n).padStart(2, "0")}`);
  const made = open(files);
  await settle();
  const before = made.asked.length;
  for (let n = 0; n < 20; n += 1) {
    markOf(`c${String(50 - n).padStart(2, "0")}.md`).click();
    await settle();
    if (n % 2 === 1) { made.tell(); await settle(); }
  }
  const asks = made.asked.slice(before);
  expect([document.querySelectorAll(".t-card").length, asks.length <= 50]).toEqual([31, true]);
});

it("keeps a dismissed card's line and its 撤销 when taking it back is refused, says so on the line, and takes it back at the next press", async () => {
  const made = open({ "b.md": ASK("Restock the blue kettle?") });
  await settle();
  markOf("b.md").click();
  await settle();
  made.refused.add("b.md");
  document.querySelector<HTMLButtonElement>(".t-gone button")!.click();
  await settle();
  const line = document.querySelector<HTMLElement>("[data-for='b.md']");
  expect([titles(), line?.querySelector(".t-gone button")?.hasAttribute("disabled"), line?.querySelector("[role=alert]")?.textContent ?? null]).toEqual([[], false, "That did not go through. Try again."]);
  made.refused.delete("b.md");
  document.querySelector<HTMLButtonElement>(".t-gone button")!.click();
  await settle();
  expect([titles(), document.querySelector(".t-gone"), made.held.get("b.md")!.text.includes("\ndone: ")]).toEqual([["Restock the blue kettle?"], null, false]);
});

for (const how of ["dismiss", "tick"] as const) it(`draws a card answered or finished elsewhere as its file has it at a ${how}: nothing said done, no 撤销, nothing written`, async () => {
  const text = how === "dismiss" ? ASK("Restock the blue kettle?") : TELL("Storage fees rose");
  const made = open({ "b.md": text });
  await settle();
  // Another tab answers or finishes the card before this page hears of it.
  const other = text.replace("---\n", `---\ndone: ${how === "dismiss" ? "answered" : "read"}\ndoneAt: 2026-12-16T09:40:00.000Z\n${how === "dismiss" ? 'answer: "From second tab"\n' : ""}`);
  made.held.set("b.md", { text: other, modified: 9_000 });
  const writes = made.asked.filter(([verb]) => verb === "write").length;
  markOf("b.md").click();
  await settle();
  expect([titles(), heard(), document.querySelector(".t-gone"), made.asked.filter(([verb]) => verb === "write").length - writes, made.held.get("b.md")!.text]).toEqual([[], "", null, 0, other]);
});

it("takes back at 撤销 only a dismissal its fresh read still finds, and draws any other mark as its file has it", async () => {
  const made = open({ "b.md": ASK("Restock the blue kettle?") });
  await settle();
  markOf("b.md").click();
  await settle();
  // Another tab took it back and answered it meanwhile.
  const other = `---\ntitle: Restock the blue kettle?\nasks: true\ndone: answered\ndoneAt: 2026-12-16T09:41:00.000Z\nanswer: "From second tab"\n---\nWords?\n`;
  made.held.set("b.md", { text: other, modified: 9_100 });
  // The dismissal's own word is said 50 ms after its write: it is let land, and the line cleared, so only what 撤销 says is read.
  await new Promise((done) => setTimeout(done, 60));
  expect(heard()).toBe("Dismissed");
  document.querySelector(".unseen[role=status]")!.textContent = "";
  document.querySelector<HTMLButtonElement>(".t-gone button")!.click();
  await settle();
  await new Promise((done) => setTimeout(done, 60));
  expect([titles(), document.querySelector(".t-gone"), heard(), made.held.get("b.md")!.text]).toEqual([[], null, "", other]);
});
