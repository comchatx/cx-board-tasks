import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { markAnswered } from "../extensions/answer-card.js";

const FORM = { form: "comchatx.options/1", questions: [{ words: "Restock?", options: [{ name: "Yes, now" }, { name: "Yes" }, { name: "Later" }] }, { words: "By what?", options: [{ name: "Sea" }, { name: "Air" }] }] };
const ONE = { form: FORM.form, questions: [FORM.questions[1]!] }, AT = Date.UTC(2026, 11, 31, 12);
const card = (form: unknown, more = "") => `---\ntitle: "T"\nasks: true\ngroup: Orders\n${form === undefined ? "" : `questions: ${JSON.stringify(form)}\n`}${more}---\nWords stay.\n`;
const mark = (file: string, tab = "inbox") => `\n\n<board from="${tab}" card="${file}"></board>`;
let root = "", me = "", org = "";
beforeEach(() => { root = mkdtempSync(join(tmpdir(), "mark-")); me = join(root, "u1"); org = join(root, "org"); for (const one of [me, org]) mkdirSync(join(one, "inbox"), { recursive: true }); });
afterEach(() => rmSync(root, { recursive: true, force: true }));
const put = (file: string, text: string, board = me) => writeFileSync(join(board, "inbox", file), text), read = (file: string, board = me) => readFileSync(join(board, "inbox", file), "utf8");

it("keeps an answer's words as they went, whatever a choice is called, and says nothing of what was picked", () => {
  const form = { form: "comchatx.options/1", questions: [{ words: "Restock?", options: [{ name: "Yes" }, { name: "Yes, now" }, { name: "" }] }, { words: "By what?", options: [{ name: "Sea" }] }] };
  for (const [at, words] of ["Restock?\nNot now, Yes\n\nBy what?\nNot answered", "Restock?\nYes, now\n\nBy what?\nSea"].entries()) {
    put(`w${at}.md`, `---\ntitle: "T"\nquestions: ${JSON.stringify(form)}\n---\nB\n`);
    markAnswered(`${words}${mark(`w${at}.md`)}`, me, undefined, AT);
    expect(read(`w${at}.md`)).toContain(`answer: ${JSON.stringify(words)}\n---`);
    expect(read(`w${at}.md`)).not.toContain("answers:");
  }
});

it("takes a card that asks with the word in quotes for one that asks, as the page does", () => {
  for (const [at, word] of ['"true"', "'true'"].entries()) {
    put(`q${at}.md`, `---\ntitle: "What next?"\nasks: ${word}\n---\nTell me.\n`);
    markAnswered(`Ship Friday${mark(`q${at}.md`)}`, me, undefined, AT);
    expect(read(`q${at}.md`)).toMatch(/\ndone: answered\ndoneAt: .*\nanswer: "Ship Friday"\n---\n/);
  }
  const no = '---\ntitle: "T"\nasks: "false"\n---\nB\n';
  put("no.md", no); markAnswered(`Ship Friday${mark("no.md")}`, me, undefined, AT);
  expect(read("no.md")).toBe(no);
});

it("marks the card an answer names, every other line and the words as they were", () => {
  put("a.md", card(ONE)); put("b.md", card(undefined, "written: 2026-12-30T00:00:00.000Z\n"));
  markAnswered(`By what?\nSea${mark("a.md")}`, me, undefined, AT);
  expect(read("a.md")).toMatch(/^---\ntitle: "T"\nasks: true\ngroup: Orders\nquestions: .*\nwritten: .*\ndone: answered\ndoneAt: 2026-12-31T12:00:00.000Z\nanswer: "By what\?\\nSea"\n---\nWords stay\.\n$/);
  markAnswered(`Do it${mark("b.md")}`, me, undefined, AT);
  expect(read("b.md")).toContain('written: 2026-12-30T00:00:00.000Z\ndone: answered\ndoneAt: 2026-12-31T12:00:00.000Z\nanswer: "Do it"\n---');
});

it("takes one answer from one message, by the tag at its end, and none from a sentence that only quotes one", () => {
  put("a.md", card(ONE)); put("b.md", card(undefined));
  markAnswered(`By what?\nAir${mark("a.md")}\n\nAnd look at this too`, me, undefined, AT);
  expect(read("a.md")).toBe(card(ONE));
  markAnswered(`Do it${mark("b.md")}`, me, undefined, AT);
  expect([read("a.md"), /^answer: (.*)$/m.exec(read("b.md"))?.[1]]).toEqual([card(ONE), '"Do it"']);
});

it("leaves a card alone that is done, whose question is another by now, that is no card, or that lies outside the Inbox", () => {
  const done = card(ONE, "done: dismissed\n"), other = card({ ...ONE, questions: [{ ...ONE.questions[0]!, words: "By whom?" }] });
  put("done.md", done); put("other.md", other); writeFileSync(join(me, "out.md"), card(undefined)); put("x.json", "{}");
  for (const file of ["done.md", "other.md", "../out.md", "x.json", "none.md"]) markAnswered(`By what?\nSea${mark(file)}`, me, undefined, AT);
  put("t.md", card(undefined)); markAnswered(`Do it${mark("t.md", "todo")}`, me, undefined, AT);
  expect([read("done.md"), read("other.md"), readFileSync(join(me, "out.md"), "utf8"), read("x.json"), read("t.md")]).toEqual([done, other, card(undefined), "{}", card(undefined)]);
});

it("marks a card of the organisation's board there, with who answered", () => {
  put("a.md", card(ONE), org); put("a.md", card(ONE));
  markAnswered(`By what?\nSea${mark("a.md", "@org/inbox")}`, me, org, AT);
  expect([/^by: (.*)$/m.exec(read("a.md", org))?.[1], read("a.md")]).toEqual(['"u1"', card(ONE)]);
});
