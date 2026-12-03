import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { answerCards, answerOf, cardOf, CHILD, PERSON_FACTS, slugOf, stamp } from "../extensions/answer-card.js";

type Handler = (event: Record<string, unknown>, ctx: { readonly cwd: string }) => void;

const AT = Date.UTC(2026, 11, 3, 9, 5, 7);
let cwd: string;
let person: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "answer-card-"));
  person = join(cwd, "board", "acct-1");
  mkdirSync(person, { recursive: true });
  delete process.env[CHILD];
  delete process.env[PERSON_FACTS];
});
afterEach(() => { rmSync(cwd, { recursive: true, force: true }); delete process.env[CHILD]; });

const user = (text: string) => ({ role: "user", content: text });
const said = (text: string, stopReason = "stop") => ({ role: "assistant", stopReason, content: [{ type: "text", text }] });
const called = (name: string, args: Record<string, unknown>) => ({ role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", id: "c1", name, arguments: args }] });
const result = (name: string) => ({ role: "toolResult", toolName: name, toolCallId: "c1", content: [{ type: "text", text: "ok" }] });

/** The extension on a stand-in of pi's events: each run's `agent_end`, then one `agent_settled`. */
function settle(runs: readonly (readonly Record<string, unknown>[])[], aborted = false): readonly string[] {
  const on = new Map<string, Handler>();
  answerCards({ on: (name: string, handler: Handler) => { on.set(name, handler); } } as never, { now: () => AT });
  for (const messages of runs) on.get("agent_end")?.({ messages }, { cwd });
  on.get("agent_settled")?.({ aborted }, { cwd });
  let files: string[] = [];
  try { files = readdirSync(join(person, "待办")); } catch { /* no Inbox folder: no card */ }
  return files.map((name) => readFileSync(join(person, "待办", name), "utf8"));
}

it("leaves the run's finished answer as a card that tells, under the person's Inbox, named by the board's rule", () => {
  expect(settle([[user("How many are left?"), called("bash", { command: "ls" }), result("bash"), said("40 are left.\n\nAt 6 a day, about 7 days.")]])).toEqual([
    "---\ntitle: \"40 are left.\"\n---\n\nAt 6 a day, about 7 days.\n",
  ]);
  expect(readdirSync(join(person, "待办"))).toEqual(["20261203-090507-40-are-left.md"]);
});

it("takes the answer's own first heading as its title, the rest left as cx wrote it", () => {
  const answer = "Some lines first.\n\n## Blue kettle stock\n\n- 40 left";
  expect(settle([[user("?"), said(answer)]])).toEqual(["---\ntitle: \"Blue kettle stock\"\n---\n\nSome lines first.\n\n- 40 left\n"]);
  expect(cardOf(answer).title).toBe("Blue kettle stock");
});

it("leaves a one-line answer as a card of its title alone", () => {
  expect(settle([[user("thanks"), said("You're welcome.")]])).toEqual(["---\ntitle: \"You're welcome.\"\n---\n"]);
});

it("leaves one card for a settle of several runs, the last run's answer", () => {
  expect(settle([[user("a"), said("First answer.")], [user("b"), said("Second answer.")]])).toEqual(["---\ntitle: \"Second answer.\"\n---\n"]);
});

it("leaves no card for an aborted run", () => {
  expect(settle([[user("a"), said("Half an answer.")]], true)).toEqual([]);
});

it("leaves no card for a run that ended in an error or was cut at its length", () => {
  expect(settle([[user("a"), said("Partial.", "error")]])).toEqual([]);
  expect(settle([[user("a"), said("Partial.", "length")]])).toEqual([]);
});

it("leaves no card where the run ends with no text", () => {
  expect(settle([[user("a"), said("  \n ")]])).toEqual([]);
  expect(settle([[user("a"), { role: "assistant", stopReason: "stop", content: [{ type: "thinking", thinking: "x" }] }]])).toEqual([]);
});

it("leaves no card where cx wrote or changed a card itself in the run, by any tool", () => {
  for (const call of [
    called("write", { path: "/tenant/board/acct-1/待办/20261203-090000-stock.md", content: "x" }),
    called("edit", { path: "board/acct-1/待办/a.md", edits: [] }),
    called("bash", { command: "cat > /tenant/board/acct-1/待办/a.md <<'EOF'\nx\nEOF" }),
  ]) expect(settle([[user("a"), call, result("x"), said("Done; the card is in your Inbox.")]])).toEqual([]);
});

it("leaves no card where cx asked the seller through the question or proposal tool", () => {
  for (const name of ["ask_user_question", "propose"]) expect(settle([[user("a"), called(name, { title: "Go?" }), result(name), said("I asked you on a card.")]])).toEqual([]);
});

it("leaves no card in a helper's run, the process pi-subagents marks as a helpers' host", () => {
  process.env[CHILD] = "1";
  expect(settle([[user("task"), said("Found it.")]])).toEqual([]);
});

it("finds the board the computer names before the one under the working directory, and leaves none where there is no board", () => {
  const named = join(cwd, "elsewhere", "acct-2");
  mkdirSync(named, { recursive: true });
  process.env[PERSON_FACTS] = `Their board directory is ${named}/.`;
  settle([[user("a"), said("Named.")]]);
  expect(readdirSync(join(named, "待办"))).toHaveLength(1);
  delete process.env[PERSON_FACTS];
  rmSync(join(cwd, "board"), { recursive: true });
  expect(settle([[user("a"), said("Nowhere.")]])).toEqual([]);
});

it("gives a second card in the same second the next name", () => {
  settle([[user("a"), said("Same.")]]);
  settle([[user("a"), said("Same.")]]);
  expect(readdirSync(join(person, "待办")).sort()).toEqual(["20261203-090507-same-2.md", "20261203-090507-same.md"]);
});

it("names a file's time and slug as the cx-board skill says", () => {
  expect([stamp(AT), slugOf("Blue Kettle: stock for 7 more days"), slugOf("库存还够七天")]).toEqual(["20261203-090507", "blue-kettle-stock-for", "answer"]);
});

it("reads the answer from pi's own message shapes", () => {
  expect(answerOf([user("a"), said("Yes.")])).toBe("Yes.");
  expect(answerOf([user("a"), called("bash", { command: "ls" })])).toBeUndefined();
});

it("draws a title without the Markdown marks its first line carries", () => {
  expect(cardOf("**Stock is low** for the `blue kettle`.\n\nWords.")).toEqual({ title: "Stock is low for the blue kettle.", text: "---\ntitle: \"Stock is low for the blue kettle.\"\n---\n\nWords.\n" });
  expect(cardOf("- *First*, reorder from [Supplier A](https://example.com/a).").title).toBe("First, reorder from Supplier A.");
  expect(cardOf("> 1. ~~Old~~ __new__ price").title).toBe("Old new price");
  expect(cardOf("snake_case_name stays").title).toBe("snake_case_name stays");
});

it("takes the first heading's words as the title, its marks dropped, and leaves the words the Inbox would show", () => {
  expect(cardOf("Intro line.\n\n## **Blue kettle** stock\n\n- 40 left")).toEqual({ title: "Blue kettle stock", text: "---\ntitle: \"Blue kettle stock\"\n---\n\nIntro line.\n\n- 40 left\n" });
});

it("takes the next line with words where the first is only marks, and leaves no title where none has words", () => {
  expect(cardOf("---\n**Done.**\n\nThe rest.")).toEqual({ title: "Done.", text: "---\ntitle: \"Done.\"\n---\n\nThe rest.\n" });
  expect(cardOf("***\n---").title).toBe("");
});
