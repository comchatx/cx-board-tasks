import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cardFile, SAID } from "./said.js";
import { addedBy, answerCards, answerOf, askedOf, cardOf, CHILD, moveCard, organizationDir, PERSON_FACTS, personDir, slugOf, stamp, TAB } from "../extensions/answer-card.js";

type Handler = (event: Record<string, unknown>, ctx: Record<string, unknown>) => void;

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
const scheduled = (text: string) => ({ role: "custom", customType: "cx-schedule.run", content: text, display: true });
const result = (name: string) => ({ role: "toolResult", toolName: name, toolCallId: "c1", content: [{ type: "text", text: "ok" }] });

/** The labels the extension put on entries, as pi's `setLabel` took them, at the last settle. */
let labels: [string, string | undefined][] = [];
/**
 * The extension on a stand-in of pi's events: each run's `agent_end`, then one `agent_settled`. The session's last entry is the last
 * run's last message, as pi records it; `overflow` is pi's word that it gave up on a conversation too long for its model.
 */
function settle(runs: readonly (readonly Record<string, unknown>[])[], aborted = false, during: () => void = () => {}, overflow = false, leafMessage?: Record<string, unknown>, inputs: readonly string[] = []): readonly string[] {
  const on = new Map<string, Handler>();
  labels = [];
  const last = leafMessage ?? runs.at(-1)?.at(-1);
  const ctx = {
    cwd,
    sessionManager: {
      getBranch: () => last === undefined ? [] : [{ type: "message", id: "leaf-1", message: last }],
    },
    modelRegistry: { find: (provider: string, id: string) => provider === "platform" && id === "big-1" ? { name: "Big One" } : undefined },
  };
  answerCards({ on: (name: string, handler: Handler) => { on.set(name, handler); }, setLabel: (id: string, label: string | undefined) => { labels.push([id, label]); } } as never, { now: () => AT });
  for (const text of inputs) on.get("input")?.({ type: "input", text, source: "rpc" }, ctx);
  on.get("agent_start")?.({}, ctx);
  // What the run's tools did, between its start and its end.
  during();
  for (const messages of runs) on.get("agent_end")?.({ messages }, ctx);
  if (overflow) on.get("session_compact_failed")?.({ reason: "overflow", aborted: false, errorMessage: "Context overflow recovery failed" }, ctx);
  on.get("agent_settled")?.({ aborted }, ctx);
  let files: string[] = [];
  try { files = readdirSync(join(person, "inbox")); } catch { /* no Inbox folder: no card */ }
  return files.map((name) => readFileSync(join(person, "inbox", name), "utf8"));
}

it("leaves the run's finished answer as a card that tells, under the person's Inbox, named by the board's rule", () => {
  expect(settle([[user("How many are left?"), called("bash", { command: "ls" }), result("bash"), said("40 are left.\n\nAt 6 a day, about 7 days.")]])).toEqual([
    "---\nasked: [\"How many are left?\"]\ntitle: \"40 are left.\"\n---\n\nAt 6 a day, about 7 days.\n",
  ]);
  expect(readdirSync(join(person, "inbox"))).toEqual(["20261203-090507-40-are-left.md"]);
});

it("takes the answer's first line as its title, a heading further down left where cx wrote it", () => {
  const answer = "Some lines first.\n\n## Blue kettle stock\n\n- 40 left";
  expect(settle([[user("?"), said(answer)]])).toEqual(["---\nasked: [\"?\"]\ntitle: \"Some lines first.\"\n---\n\n## Blue kettle stock\n\n- 40 left\n"]);
  expect(cardOf(answer).title).toBe("Some lines first.");
});

it("leaves a one-line answer as a card of its title alone", () => {
  expect(settle([[user("thanks"), said("You're welcome.")]])).toEqual(["---\nasked: [\"thanks\"]\ntitle: \"You're welcome.\"\n---\n"]);
});

it("leaves a card for each request of a settle, a message the seller wrote after an answer being a request of its own", () => {
  expect(settle([[user("a"), said("First answer.")], [user("b"), user("c"), said("Second answer.")]]).toSorted()).toEqual(["---\nasked: [\"a\"]\ntitle: \"First answer.\"\n---\n", "---\nasked: [\"b\",\"c\"]\ntitle: \"Second answer.\"\n---\n"]);
});

it("bounds only a card's file name, by bytes, with room for its number and ending; a long word stays whole in the title", () => {
  const long = "A".repeat(300);
  expect(settle([[user("?"), said(long)]])).toEqual([`---\nasked: ["?"]\ntitle: "${long}"\n---\n`]);
  expect(readdirSync(join(person, TAB))).toEqual([`20261203-090507-${"a".repeat(64)}.md`]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user(long), said("Half", "error")]])).toEqual([`---\nasked: ["${long}"]\nended: "error"\ntitle: "${long}"\n---\n`]);
});

it("keeps the answer as it was under a title that does not say its words as they draw: a link's address, emphasis in a name, a picture", () => {
  for (const answer of ["Download [report](reports/final.csv)", "Saved to __init__.py", "![chart](chart.png) Sales", "![](image.png)\nActual title"]) {
    rmSync(join(person, TAB), { recursive: true, force: true });
    expect(settle([[user("?"), said(answer)]])[0], answer).toMatch(new RegExp(`\\n---\\n\\n${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n$`));
  }
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("?"), said("Stock is low\n\n40 left.")]])).toEqual(["---\nasked: [\"?\"]\ntitle: \"Stock is low\"\n---\n\n40 left.\n"]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("?"), said("**Stock is low**\n\n40 left.")]])).toEqual(["---\nasked: [\"?\"]\ntitle: \"Stock is low\"\n---\n\n40 left.\n"]);
});

it("keeps the indent of a code line under the title, taking only whole blank lines from the body's start", () => {
  expect(settle([[user("Show the literal Markdown reference syntax"), said("Example:\n\n    [report]: reports/final.csv")]])).toEqual([
    "---\nasked: [\"Show the literal Markdown reference syntax\"]\ntitle: \"Example:\"\n---\n\n    [report]: reports/final.csv\n",
  ]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("?"), said("\n\n    indented first\n")]])).toEqual(["---\nasked: [\"?\"]\ntitle: \"?\"\n---\n\n    indented first\n"]);
});

it("labels no answer the board cannot read whole, nor one with a picture the card cannot hold; the card is left all the same", () => {
  const big = `Big\n\n${"x".repeat(5 * 1024 * 1024)}`;
  expect(settle([[user("?"), said(big)]])).toHaveLength(1);
  expect(labels).toEqual([]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("?"), { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "See the chart." }, { type: "image", data: "AA==", mimeType: "image/png" }] }]])).toHaveLength(1);
  expect(labels).toEqual([]);
});

it("labels no entry but the answer's own", () => {
  settle([[user("?"), { ...said("40."), timestamp: 1 }]], false, () => {}, false, { ...said("Another."), timestamp: 2 });
  expect(labels).toEqual([]);
});

it("keeps what the seller asked as the chat shows it, and what was sent where that differs: no board or quote marker, no skill's text, a file by its name", () => {
  const quoted = '<quote board="acct-1" card="inbox/a.md" from="Ads">Spend up</quote>\n\nWhy?\n\n@"sales 1.csv"\n@b.csv';
  const alone = '<quote entry="e1" at="2026-12-17T01:00:00Z">ACOS rose to 23%</quote>';
  const fromPage = 'Count them\n\n<board from="inbox" card="inbox/a.md"></board>';
  expect(settle([[user(quoted), user(fromPage), said("40.")]])).toEqual([
    `---\nasked: ${JSON.stringify(["Why?\n\nsales 1.csv\nb.csv", "Count them"])}\nsent: ${JSON.stringify([quoted, "Count them"])}\ntitle: "40."\n---\n`,
  ]);
  rmSync(join(person, TAB), { recursive: true });
  // A quote alone shows its words, and 重试 sends it as it went.
  expect(settle([[user(alone), said("", "error")]])).toEqual([`---\nasked: ["ACOS rose to 23%"]\nsent: ${JSON.stringify([alone])}\nended: "error"\ntitle: "ACOS rose to 23%"\n---\n`]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("<skill name=\"demo\" location=\"/s/demo/SKILL.md\">\nInstructions\n</skill>\n\nplease"), said("Done.")]], false, () => {}, false, undefined, ["/skill:demo please"])).toEqual([
    "---\nasked: [\"/skill:demo please\"]\ntitle: \"Done.\"\n---\n",
  ]);
  rmSync(join(person, TAB), { recursive: true });
  // A prompt's text is known by its command where one alone was sent; of two, each stands as pi delivered it, for nothing says which is which.
  expect(settle([[user("Write a brief on mugs."), user("And trays."), said("Done.")]], false, () => {}, false, undefined, ["And trays.", "/brief mugs"])[0]).toContain('asked: ["/brief mugs","And trays."]');
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("Write a brief on mugs."), user("Write a brief on trays."), said("Done.")]], false, () => {}, false, undefined, ["/brief trays", "/brief mugs"])[0]).toContain('asked: ["Write a brief on mugs.","Write a brief on trays."]');
});
it("names the one page of the board the words came from, on an answer, on a run that ended with none and on the question cx asks; the page's mark stays out of the words", () => {
  const page = (words: string, tab = "buy-box", card?: string) => user(`${words}\n\n<board from="${tab}"${card === undefined ? "" : ` card="${card}"`}></board>`), of = (text: string): string | undefined => /^about: (.*)$/m.exec(text)?.[1];
  const HERE = '{"tab":"buy-box"}';
  const CARD = '{"tab":"inbox","card":"a.md"}', yes = page("Yes", "inbox", "a.md");
  // Words from two places name none; a run that stopped keeps the one card 重试 names.
  for (const [asked, about, stopped] of [[[page("Guard it")], HERE, HERE], [[page("Guard it"), page("and the mug")], HERE, HERE], [[yes], CARD, CARD], [[page("Guard it"), yes], undefined, CARD], [[yes, user("and the mug")], undefined, CARD],
    [[page("Guard it"), user("and the mug")], undefined, undefined], [[page("Guard it"), page("Read", "helpers")], undefined, undefined], [[yes, page("No", "inbox", "b.md")], undefined, undefined], [[user("Guard it")], undefined, undefined]] as const) {
    for (const [end, named] of [[said("Done."), about], [said("", "error"), stopped]] as const) {
      const [text] = settle([[...asked, end]]);
      expect([of(text!), text!.includes("<board")]).toEqual([named, false]);
      rmSync(join(person, TAB), { recursive: true });
    }
  }
  // The question's own card, with and without a word of cx's beside it.
  const file = join(person, TAB, "20261225-120000-floor.md"), held = '---\ntitle: "How low?"\nasks: true\nquestions: {"form":"comchatx.options/1","ask":"a1","questions":[]}\n---\n';
  const asking = { role: "toolResult", content: [{ type: "text", text: "Asked." }], details: { ask: "a1", file } } as unknown as ReturnType<typeof user>;
  for (const words of ["Tell me the floor.", ""]) {
    mkdirSync(join(person, TAB), { recursive: true });
    writeFileSync(file, held);
    settle([[page("Guard it"), asking, said(words)]]);
    const text = readFileSync(file, "utf8");
    expect([of(text), text.startsWith(held.slice(0, -5)), text.split("\n---\n")[1]!.trim()]).toEqual([HERE, true, words]);
    rmSync(join(person, TAB), { recursive: true });
  }
});
it("names the page on a card that asks which cx wrote itself, its own lines as they were; on none that tells, stood before, or that a helper wrote meanwhile, and on none in a run from two places", () => {
  const page = (words: string, tab = "buy-box", card?: string) => user(`${words}\n\n<board from="${tab}"${card === undefined ? "" : ` card="${card}"`}></board>`), inbox = join(person, TAB);
  const field = "---\ntitle: 底价？\nasks: true\n---\n\n写一个数。\n", options = '---\ntitle: "多久查一次？"\nquestions: {"form":"comchatx.confirm/1","title":"每小时？"}\n---\n', tells = "---\ntitle: 设好了\n---\n";
  const wrote = (...names: string[]) => names.flatMap((name) => [called("write", { path: join(inbox, name), content: "" }), result("write")]);
  const ran = (from: ReturnType<typeof user>[], files: Record<string, string>, by: string[]): Record<string, string> => {
    settle([[...from, ...wrote(...by), called("bash", { command: "ls" }), result("bash"), said("看卡片。")]], false, () => { for (const [name, text] of Object.entries(files)) writeFileSync(join(inbox, name), text); });
    return Object.fromEntries([...Object.keys(files), "old.md"].map((name) => [name, readFileSync(join(inbox, name), "utf8")]));
  };
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, "old.md"), field);
  const mark = (about: string, words: string) => `\nasked: [${JSON.stringify(words)}]\nabout: ${about}\n---\n`, put = (text: string, lines: string) => text.replace("\n---\n", () => lines);
  expect(ran([page("Guard it")], { "floor.md": field, "often.md": options, "done.md": tells, "helper.md": field }, ["floor.md", "often.md", "done.md", "old.md"])).toEqual({
    "floor.md": put(field, mark('{"tab":"buy-box"}', "Guard it")), "often.md": put(options, mark('{"tab":"buy-box"}', "Guard it")), "done.md": tells, "helper.md": field, "old.md": field });
  // The next question, on the answer to the first.
  expect(ran([page("20", "inbox", "floor.md")], { "next.md": field }, ["next.md"])["next.md"]).toBe(put(field, mark('{"tab":"inbox","card":"floor.md"}', "20")));
  expect(ran([page("Guard it"), user("and the mug")], { "two.md": field }, ["two.md"])["two.md"]).toBe(field);
});
it("names a file by its name, in the line the chat sends now and in the one it sent before, and keeps the message as it was sent", () => {
  for (const [sent, shown] of [
    ['Read this.\n\n<file name="guard-walk.mjs"/>', "Read this.\n\nguard-walk.mjs"], ['Read this.\n\n@guard-walk.mjs', "Read this.\n\nguard-walk.mjs"],
    ['Compare these.\n\n<file name="a.csv"/>\n<file name="b.csv"/>', "Compare these.\n\na.csv\nb.csv"], ['Compare these.\n\n<file name="a.csv"/>\n@b.csv', "Compare these.\n\na.csv\nb.csv"],
    ['Read this.\n\n<file name="Q3 plan (2).pdf"/>', "Read this.\n\nQ3 plan (2).pdf"], ['Read this.\n\n@"Q3 plan (2).pdf"', "Read this.\n\nQ3 plan (2).pdf"],
    ['<file name="a "b" <c>.csv"/>', 'a "b" <c>.csv'],
    ['Read this.\n\n<file name="/tenant/七月 销量.csv"/>', "Read this.\n\n七月 销量.csv"], ['<file name="/tenant/a "b" <c>.csv"/>', 'a "b" <c>.csv'],
    ['Compare these.\n\n<file name="/tenant/a.csv"/>\n<file name="b.csv"/>\n@c.csv', "Compare these.\n\na.csv\nb.csv\nc.csv"],
    ['/skill:keepa <quote entry="e" at="1">Contact us\n\n@shop</quote>\n\n<file name="/tenant/a.csv"/>', "/skill:keepa\n\na.csv"],
    ['<quote entry="e" at="1">Low stock.</quote>\n\n<file name="/tenant/a.csv"/>', "a.csv"],
    ...["@shop", '@"my shop"', '<file name="a.csv"/>', '<file name="/tenant/a.csv"/>'].map((end) => [`<quote entry="e" at="1">Contact us\n\n${end}</quote>`, `Contact us\n\n${end}`] as const),
  ] as const) {
    // A run with no answer: the question is the title too, and 重试 sends it with its file.
    expect(settle([[user(sent), said("", "error")]]), sent).toEqual([`---\nasked: ${JSON.stringify([shown])}\nsent: ${JSON.stringify([sent])}\nended: "error"\ntitle: ${JSON.stringify(shown.replace(/\s+/g, " "))}\n---\n`]);
    rmSync(join(person, TAB), { recursive: true });
  }
  // Words that name the line, and are none, stay as they are.
  for (const words of ['What does <file name="a.csv"/> mean?', "Who is this?\n\n@team/path"]) {
    expect(settle([[user(words), said("A file.")]]), words).toEqual([`---\nasked: ${JSON.stringify([words])}\ntitle: "A file."\n---\n`]);
    rmSync(join(person, TAB), { recursive: true });
  }
});
it("a plugin wake between a question tool and the reply does not create a second card", () => {
  const file = join(person, TAB, "choice.md"), text = '---\ntitle: "How low?"\nasks: true\nquestions: {"form":"comchatx.options/1","ask":"a1","questions":[]}\n---\n';
  const letter = { role: "custom", customType: "notice", content: "A notification" };
  const question = { role: "toolResult", toolCallId: "q", details: { ask: "a1", file } };
  const cards = settle([[user("Which?"), question, letter, said("Pick the floor.")]], false, () => {
    mkdirSync(join(person, TAB), { recursive: true }); writeFileSync(file, text);
  });
  expect(cards).toHaveLength(1);
  expect(cards[0]).toContain("Pick the floor.");
});

it.each([
  ["helper_start", { run: "h1" }, "subagent-notify", { run: "h1" }],
  ["bg_run", { id: "bg2" }, "background-job", { headline: "bg2 exited 0 · 1s" }],
  ["bash", { "comchatx.work": { running: "bg2" } }, "background-job", { headline: "bg2 exited 0 · 1s" }],
] as const)("keeps an identified completion of %s with its request", (toolName, details, customType, end) => {
  const start = { role: "toolResult", toolName, details }, done = { role: "custom", customType, details: end };
  const cards = settle([[user("Count"), start, said("Started."), done, said("Six.")]]);
  expect(cards).toHaveLength(1);
  expect(cards[0]).toContain("Six.");
});

const shellCall = { role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", name: "bash" }] };

it.each(["Price fell.", ""])("a scheduled shell cannot claim the seller's earlier card (%s)", (report) => {
  const cards = settle([[user("Spend?"), said("$312."), scheduled("Price?"), shellCall, said(report)]]);
  expect(cards.find(c => c.includes("$312."))).not.toMatch(/^from:/m);
});

it.each(["error", "length"] as const)("a queued notice does not end the question during a retry after %s", (reason) => {
  const cards = settle([[user("Spend?"), said("", reason), { role: "custom", customType: "notice" }, said("$312.")]]);
  expect(cards).toEqual(['---\nasked: ["Spend?"]\ntitle: "$312."\n---\n']);
});

it("a matched helper's question with its own body keeps the finished answer, even before a scheduled shell", () => {
  const file = join(person, TAB, "choice.md"), details = { run: "h1" };
  const cards = settle([[user("Count"), { role: "toolResult", toolName: "helper_start", details }, said("40 blue."),
    { role: "custom", customType: "subagent-notify", details },
    { role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", id: "q", arguments: { body: "Pick." } }] },
    { role: "toolResult", toolCallId: "q", details: { ask: "a1", file } }, said("Your pick."), scheduled("Price?"), shellCall, said("")]], false, () => {
      mkdirSync(join(person, TAB), { recursive: true }); writeFileSync(file, '---\ntitle: "How low?"\nquestions: {"ask":"a1"}\n---\n\nPick.\n');
    });
  expect(cards).toHaveLength(2);
  const answer = cards.find((card) => card.includes("40 blue."));
  expect(answer).toContain("Your pick.");
  expect(answer).toContain('asked: ["Count"]');
  expect(cards.join("\n")).not.toMatch(/^from:/m);
  expect(readFileSync(file, "utf8")).toBe('---\ntitle: "How low?"\nquestions: {"ask":"a1"}\n---\n\nPick.\n');
});

it.each(["Your pick.", ""])("keeps a matched helper result after a question with a body and reply '%s'", (reply) => {
  const file = join(person, TAB, "choice.md"), details = { run: "h1" };
  const cards = settle([[user("Check ads"), { role: "toolResult", toolName: "helper_start", details },
    { role: "assistant", stopReason: "toolUse", content: [{ type: "toolCall", id: "q", arguments: { body: "Pick." } }] },
    { role: "toolResult", toolCallId: "q", details: { ask: "a1", file } }, said(reply),
    { role: "custom", customType: "subagent-notify", details }, said("The ads are read: 12% ACOS.")]], false, () => {
      mkdirSync(join(person, TAB), { recursive: true }); writeFileSync(file, '---\ntitle: "How low?"\nquestions: {"ask":"a1"}\n---\n\nPick.\n');
    });
  expect(cards).toHaveLength(2);
  const answer = cards.find((card) => card.includes("The ads are read: 12% ACOS."));
  expect(answer).toContain('asked: ["Check ads"]');
  expect(answer?.includes("Your pick.")).toBe(Boolean(reply));
  expect(readFileSync(file, "utf8")).toBe('---\ntitle: "How low?"\nquestions: {"ask":"a1"}\n---\n\nPick.\n');
});

it("two scheduled shells agree on the source of a new file", () => {
  const cards = settle([[scheduled("First"), shellCall, said(""), scheduled("Second"), shellCall, said("")]], false, () => {
    mkdirSync(join(person, TAB), { recursive: true }); writeFileSync(join(person, TAB, "check.md"), '---\ntitle: "Check"\n---\n');
  });
  expect(cards[0]).toContain('from: "@comchatx/cx-schedule"');
});

it("keeps the seller's answer apart from a schedule and a command limit before settling", () => {
  const answer = "上周广告花了 $312。";
  const cards = settle([[user("上周广告花了多少？"), said(answer), scheduled("每小时看一次 Buy Box"), said("没有新的。"),
    { role: "custom", customType: "cx-background.limit", content: "a command reached its limit" }, said("没有新的。")]]);
  const own = cards.filter(text => text.includes(answer));
  expect(own).toHaveLength(1);
  expect(own[0]).not.toMatch(/没有新的。|^from:/m);
});

it.each(['<file name="/tenant/uploads/截图 2027-01-01.png"/>', '/var/folders/example/T/截图 2027-01-01.png'])("names just the file in the error title for %s", (message) => {
  const cards = settle([[user(message), said("", "error")]]);
  expect(cards).toHaveLength(1);
  expect(cards[0]).toContain('title: "截图 2027-01-01.png"\n');
});

it.each(['How many are left?', '<file name="/tenant/uploads/截图 2027-01-01.png"/>'])("leaves no card when the seller stops %s", (message) => {
  expect(settle([[user(message), said("Half an answer.", "aborted")]], true)).toEqual([]);
  expect(labels).toEqual([]);
});

it("leaves a card for a run that ended in an error or was cut at its length, saying which, and labels no entry", () => {
  expect(settle([[user("## Stock\n\nHow many?"), said("Partial.", "error")]])).toEqual(["---\nasked: [\"## Stock\\n\\nHow many?\"]\nended: \"error\"\ntitle: \"## Stock How many?\"\n---\n"]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("a"), said("Partial.", "length")]])).toEqual(["---\nasked: [\"a\"]\nended: \"cut\"\ntitle: \"a\"\n---\n"]);
  expect(labels).toEqual([]);
});

it("leaves a card for a conversation too long for its model, naming the model as pi names it", () => {
  const failed = { ...said("", "error"), provider: "platform", model: "big-1", errorMessage: "prompt is too long" };
  expect(settle([[user("Again?"), failed]], false, () => {}, true)).toEqual(["---\nasked: [\"Again?\"]\nended: \"tooLong\"\nmodel: \"Big One\"\ntitle: \"Again?\"\n---\n"]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("Again?"), { ...failed, model: "gone-1" }]], false, () => {}, true)).toEqual(["---\nasked: [\"Again?\"]\nended: \"tooLong\"\nmodel: \"gone-1\"\ntitle: \"Again?\"\n---\n"]);
});

it("tells the platform's own balance refusals on the balance's road by their codes, as the chat does; a model not served and a seller's own key are errors", () => {
  const failed = (errorMessage: string, provider = "balance") => ({ ...said("", "error"), provider, model: "m-1", errorMessage });
  const ended = (message: Record<string, unknown>): string | undefined => { rmSync(join(person, TAB), { recursive: true, force: true }); return /ended: "(\w+)"/.exec(settle([[user("Why?"), message]])[0] ?? "")?.[1]; };
  expect([
    ended(failed('403 {"error":{"code":"balance_off","message":"balance_off: the balance is off for anthropic"}}')),
    ended(failed("402 in_flight_budget_exhausted: this call would exceed your balance given your calls still in flight")),
    ended(failed("402 weight_exceeds_budget: this call could cost more than your balance holds")),
    ended(failed('403 {"error":{"code":"model_not_served"}} balance_off')),
    ended(failed("weight_exceeds_budget: this call could cost more than your balance holds", "openrouter")),
    ended(failed("boom")),
  ]).toEqual(["balanceOff", "balance", "balance", "error", "error", "error"]);
});

it("leaves no card for a run with nothing the seller said in it", () => {
  expect(settle([[scheduled("Check the stock."), said("Partial.", "error")]])).toEqual([]);
  expect(settle([[user("   "), said("Partial.", "error")]], true)).toEqual([]);
});

it("labels the answer's own entry with its card's path on the board, naming no package", () => {
  settle([[user("How many are left?"), said("40 are left.")]]);
  expect(labels).toEqual([["leaf-1", "card:inbox/20261203-090507-40-are-left.md"]]);
});

it("keeps both questions of a run where the seller sent a second while cx worked", () => {
  expect(settle([[user("How many are left?"), called("bash", { command: "ls" }), result("bash"), user("And the red one?"), said("40 and 12.")]])).toEqual(["---\nasked: [\"How many are left?\",\"And the red one?\"]\ntitle: \"40 and 12.\"\n---\n"]);
});

it("leaves a greeting's answer as a card with the greeting it answered, and labels it", () => {
  expect(settle([[user("hi"), said("Hello! What shall I look at?")]])).toEqual(["---\nasked: [\"hi\"]\ntitle: \"Hello! What shall I look at?\"\n---\n"]);
  expect(labels).toEqual([["leaf-1", "card:inbox/20261203-090507-hello-what-shall-i.md"]]);
});

it("labels nothing where the run left no answer", () => {
  settle([[user("a"), said("Partial.", "error")]]);
  expect(labels).toEqual([]);
});

it("leaves the question's card where the run ends with no text, with no line under it and no label", () => {
  expect(settle([[user("a"), said("  \n ")]])).toEqual(["---\nasked: [\"a\"]\ntitle: \"a\"\n---\n"]);
  expect(labels).toEqual([]);
  rmSync(join(person, TAB), { recursive: true });
  expect(settle([[user("Which one?"), user("the red"), { role: "assistant", stopReason: "stop", content: [{ type: "thinking", thinking: "x" }] }]])).toEqual(["---\nasked: [\"Which one?\",\"the red\"]\ntitle: \"Which one? the red\"\n---\n"]);
});

it("leaves the answer's card every time: beside a card cx wrote, by any tool, a question it asked on a card, or a helper it started", () => {
  const inbox = join(person, TAB);
  const start = called("subagent", { agent: "helper", task: "Restock plan\nWhich SKUs to send, how many, by when." });
  const cases: [Record<string, unknown>, string, () => void][] = [
    [called("write", { path: join(inbox, "stock.md"), content: "x" }), "Done; the card is in your Inbox.", () => writeFileSync(join(inbox, "stock.md"), "x")],
    [called("bash", { command: "cd board/acct-1 && echo manual > inbox/own.md" }), "It is on a card.", () => writeFileSync(join(inbox, "own.md"), "manual")],
    [called("read", { path: "board/acct-1/inbox/old.md" }), "First answer.", () => {}],
    [called("ask_user_question", { title: "Go?" }), "I asked you on a card.", () => {}],
    [called("propose", { title: "Go?" }), "", () => {}],
    [start, "我会让一个帮手去拉补货数据，结果会放到收件箱。", () => {}],
    [start, "", () => {}],
  ];
  for (const [call, reply, wrote] of cases) {
    rmSync(inbox, { recursive: true, force: true });
    mkdirSync(inbox, { recursive: true });
    expect(settle([[user("a"), call, result("x"), said(reply)]], false, wrote).filter((text) => text.includes("asked:")), `${JSON.stringify(call)} ${reply}`).toEqual([
      reply === "" ? "---\nasked: [\"a\"]\ntitle: \"a\"\n---\n" : `---\nasked: ["a"]\ntitle: ${JSON.stringify(reply)}\n---\n`,
    ]);
  }
});

it("leaves one card for the turn the helper's result wakes, as for any answer, asking nothing: pi-subagents wakes cx by a message of its own", () => {
  expect(settle([[{ role: "custom", customType: "subagent-result", content: "The helper finished.", display: true }, said("## Restock plan\n\nSend 120 of the blue kettle by 20 December.")]])).toEqual([
    "---\ntitle: \"Restock plan\"\n---\n\nSend 120 of the blue kettle by 20 December.\n",
  ]);
});

it("leaves no card for an empty answer where the seller said nothing", () => {
  expect(settle([[scheduled("Check the stock."), said("")]])).toEqual([]);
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
  expect(readdirSync(join(named, "inbox"))).toHaveLength(1);
  delete process.env[PERSON_FACTS];
  rmSync(join(cwd, "board"), { recursive: true });
  expect(settle([[user("a"), said("Nowhere.")]])).toEqual([]);
});

it("gives a second card in the same second the next name", () => {
  settle([[user("a"), said("Same.")]]);
  settle([[user("a"), said("Same.")]]);
  expect(readdirSync(join(person, "inbox")).sort()).toEqual(["20261203-090507-same-2.md", "20261203-090507-same.md"]);
});

it("names a file's time and slug as the cx-board skill says", () => {
  expect([stamp(AT), slugOf("Blue Kettle: stock for 7 more days"), slugOf("库存还够七天")]).toEqual(["20261203-090507", "blue-kettle-stock-for", "answer"]);
});

it("reads the answer from pi's own message shapes", () => {
  expect(answerOf([user("a"), said("Yes.")])).toBe("Yes.");
  expect(answerOf([user("a"), called("bash", { command: "ls" })])).toBeUndefined();
});

it("draws a title without the Markdown marks its first line carries", () => {
  expect(cardOf("**Stock is low** for the `blue kettle`.\n\nWords.")).toEqual({ title: "Stock is low for the blue kettle.", text: "---\ntitle: \"Stock is low for the blue kettle.\"\n---\n\n**Stock is low** for the `blue kettle`.\n\nWords.\n" });
  expect(cardOf("- *First*, reorder from [Supplier A](https://example.com/a).").title).toBe("First, reorder from Supplier A.");
  expect(cardOf("> 1. ~~Old~~ **new** price").title).toBe("Old new price");
  expect(cardOf("snake_case_name stays").title).toBe("snake_case_name stays");
});

it("takes the next line with words where the first is only marks, and leaves no title where none has words", () => {
  expect(cardOf("---\n**Done.**\n\nThe rest.")).toEqual({ title: "Done.", text: "---\ntitle: \"Done.\"\n---\n\n---\n**Done.**\n\nThe rest.\n" });
  expect(cardOf("***\n---").title).toBe("");
});

/** The card's title, and its words under the head as the file holds them. */
const titled = (answer: string): readonly [string, string] => { const card = cardOf(answer); return [card.title, card.text.replace(/^---\n[\s\S]*?\n---\n\n?/, "")]; };

it("takes the first line with words as the title, whole, be it a sentence, a heading or an item, and the words under it from after it", () => {
  expect(titled("这款水壶有货。还剩 40 件。\n\n下周补货。")).toEqual(["这款水壶有货。还剩 40 件。", "下周补货。\n"]);
  expect(titled("Two things. First, stock.\n\n## Blue kettle\n\n- 40 left")).toEqual(["Two things. First, stock.", "## Blue kettle\n\n- 40 left\n"]);
  expect(titled("## **Blue kettle** stock\n\n- 40 left")).toEqual(["Blue kettle stock", "- 40 left\n"]);
  expect(titled("- Reorder 40 now. The price holds.\n- Check the red kettle.")).toEqual(["Reorder 40 now. The price holds.", "- Check the red kettle.\n"]);
  expect(titled("Done. Next.")).toEqual(["Done. Next.", ""]);
  expect(titled(BUY_BOX)).toEqual([BUY_BOX.split("\n")[0], `${BUY_BOX.split("\n").slice(2).join("\n")}\n`]);
});

it("takes no HTML tag into the title, and a line of tags or a comment alone for no line with words; every word stays under it, and other words in angle brackets stay in the title", () => {
  const said = [
    ["</p>\n\n这款水壶有货。还剩 40 件。", "这款水壶有货。还剩 40 件。"], ["</p>这款水壶有货。还剩 40 件。", "这款水壶有货。还剩 40 件。"], ["<b>有货</b>。还剩 40 件。", "有货。还剩 40 件。"],
    ["<p align=\"center\">\n  <b>Stock</b>\n</p>\n\n40 left.", "Stock"], ["<br/>\nIn stock.", "In stock."], ["In stock<br>40 left", "In stock 40 left"], ["<details>\n<summary>Stock</summary>\n\n40 left.\n</details>", "Stock"],
    ["<!-- note -->\nIn stock.", "In stock."], ["</p>\n\n## Stock\n\n40 left.", "Stock"], ["## <b>Stock</b>\n\n40 left.", "Stock"], ["</p>", ""],
    ["把 <SKU> 换成你的货号。好了。", "把 <SKU> 换成你的货号。好了。"], ["Put <B> after <price>. Done.", "Put <B> after <price>. Done."], ["<5% of listings lost it. Fine.", "<5% of listings lost it. Fine."], ["Write `<br>` for a new line. Done.", "Write <br> for a new line. Done."],
  ] as const;
  for (const [answer, title] of said) expect([answer, cardOf(answer).title]).toEqual([answer, title]);
  for (const [answer, title] of said) if (title !== "") expect(titled(answer)[1], answer).toBe(`${answer}\n`);
});

// The facts line as the computer writes it for a member of an organisation: the person's own board, then the organisation's on a line of its own.
const factsOf = (tree: string): string => `The person in this session asks to be called "Ann". Their board directory is ${join(tree, "board", "acct-1")}/.\nThey are a member of an organization, whose board every member sees and changes alike; its directory is ${join(tree, "board", "acct-org")}/.`;

it("reads the organisation's board from its own line of the facts, the person's still from theirs, and none for a person on their own", () => {
  expect([personDir(cwd, factsOf("/t")), organizationDir(factsOf("/t"))]).toEqual(["/t/board/acct-1", "/t/board/acct-org"]);
  expect(organizationDir(`The person in this session has saved no name to be called by: address them without one, never by an id. Their board directory is /t/board/acct-1/.`)).toBeUndefined();
  expect(organizationDir(undefined)).toBeUndefined();
});

it("writes who moved a card into its head, its own time taken out so the card is dated when it came, and every other line as it was", () => {
  expect(addedBy("---\ntitle: \"A\"\nlevel: 3\nwritten: 2026-12-01T00:00:00.000Z\n---\n\nWords.\n", "acct-1")).toBe("---\ntitle: \"A\"\nlevel: 3\naddedBy: \"acct-1\"\n---\n\nWords.\n");
  expect(addedBy("---\ntitle: A\naddedBy: \"acct-2\"\n---\n", "acct-1")).toBe("---\ntitle: A\naddedBy: \"acct-1\"\n---\n");
  expect(addedBy("# A heading\n\nWords.", "acct-1")).toBe("---\naddedBy: \"acct-1\"\n---\n# A heading\n\nWords.");
});

it("moves a card from the person's Inbox to the organisation's, by another number where its name is taken there, and nothing out of the Inbox", () => {
  const org = join(cwd, "board", "acct-org");
  mkdirSync(join(person, "inbox", "notes"), { recursive: true });
  mkdirSync(join(org, "inbox"), { recursive: true });
  const card = "---\ntitle: \"Blue kettle\"\n---\n\n40 are left.\n";
  for (const [file, text] of [["inbox/a.md", card], ["inbox/notes/b.md", card], ["inbox/inbox.json", "{}"], ["secret.md", card]] as const) writeFileSync(join(person, file), text);
  writeFileSync(join(org, "inbox", "a.md"), "theirs");
  expect(moveCard(person, org, "a.md")).toBe(join("inbox", "a-2.md"));
  expect(moveCard(person, org, "notes/b.md")).toBe(join("inbox", "b.md"));
  expect(readFileSync(join(org, "inbox", "a-2.md"), "utf8")).toBe("---\ntitle: \"Blue kettle\"\naddedBy: \"acct-1\"\n---\n\n40 are left.\n");
  expect(readFileSync(join(org, "inbox", "a.md"), "utf8")).toBe("theirs");
  expect([readdirSync(join(person, "inbox")).sort(), readdirSync(join(person, "inbox", "notes"))]).toEqual([["inbox.json", "notes"], []]);
  for (const file of ["../secret.md", "inbox.json", "gone.md"]) expect(() => moveCard(person, org, file)).toThrow();
  expect(readFileSync(join(person, "secret.md"), "utf8")).toBe(card);
  expect(readdirSync(join(org, "inbox")).sort()).toEqual(["a-2.md", "a.md", "b.md"]);
});

it("a run that began from a scheduled run leaves its card saying cx-schedule; a run of the seller's says nothing", () => {
  expect(settle([[scheduled("Check the stock."), said("40 are left.")]])).toEqual(["---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"40 are left.\"\n---\n"]);
  rmSync(join(person, "inbox"), { recursive: true });
  expect(settle([[user("Check the stock."), said("40 are left.")]])).toEqual(["---\nasked: [\"Check the stock.\"]\ntitle: \"40 are left.\"\n---\n"]);
});

it("in a scheduled run, a card new in the Inbox that the run wrote, by write or by a shell, is given cx-schedule where it has no from; one that names its source, or that no tool of the run wrote, is left", () => {
  const inbox = join(person, "inbox");
  mkdirSync(inbox, { recursive: true });
  const byTool = join(inbox, "a.md"), named = join(inbox, "c.md"), other = join(inbox, "d.md");
  settle([[scheduled("Check."), called("write", { path: byTool, content: "" }), result("write"), called("write", { path: named, content: "" }), result("write"), said("Done.")]], false, () => {
    writeFileSync(byTool, "---\ntitle: \"A\"\n---\n\nWords.\n");
    writeFileSync(named, "---\nfrom: \"@comchatx/cx-featured-offer\"\ntitle: \"C\"\n---\n");
    writeFileSync(other, "---\ntitle: \"D\"\n---\n");
  });
  expect([readFileSync(byTool, "utf8"), readFileSync(named, "utf8"), readFileSync(other, "utf8")]).toEqual([
    "---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"A\"\n---\n\nWords.\n", "---\nfrom: \"@comchatx/cx-featured-offer\"\ntitle: \"C\"\n---\n", "---\ntitle: \"D\"\n---\n"]);
  // The run's answer leaves its card beside the ones cx wrote.
  expect(readdirSync(inbox).filter((name) => name.endsWith(".md")).sort()).toEqual(["20261203-090507-done.md", "a.md", "c.md", "d.md"]);
  const byShell = join(inbox, "b.md");
  settle([[scheduled("Check."), called("bash", { command: `cd '${person}' && printf x > inbox/b.md` }), result("bash"), said("Done.")]], false, () => { writeFileSync(byShell, "---\ntitle: \"B\"\n---\n"); });
  expect(readFileSync(byShell, "utf8")).toBe("---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"B\"\n---\n");
});

it("in a scheduled run, a card that stood before the run keeps its source, whether the run only read it or edited it", () => {
  const inbox = join(person, "inbox");
  mkdirSync(inbox, { recursive: true });
  const old = join(inbox, "old.md"), card = "---\ntitle: \"Old\"\n---\n\nWords.\n";
  writeFileSync(old, card);
  settle([[scheduled("Check."), called("read", { path: old }), result("read"), said("Done.")]]);
  expect(readFileSync(old, "utf8")).toBe(card);
  settle([[scheduled("Check."), called("edit", { path: old, edits: [{ oldText: "Words.", newText: "More words." }] }), result("edit"), called("write", { path: old, content: "" }), result("write"), said("Done.")]], false, () => {
    writeFileSync(old, "---\ntitle: \"Old\"\n---\n\nMore words.\n");
  });
  expect(readFileSync(old, "utf8")).toBe("---\ntitle: \"Old\"\n---\n\nMore words.\n");
});

it("names the source first in the card's head, and gives a source to an answer with no line of words", () => {
  expect(cardOf("## Stock\n\n40 left.", "@comchatx/cx-schedule").text).toBe("---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"Stock\"\n---\n\n40 left.\n");
  expect(cardOf("---", "@comchatx/cx-schedule").text).toBe("---\nfrom: \"@comchatx/cx-schedule\"\n---\n---\n");
  expect(cardOf("## Stock")).toEqual({ title: "Stock", text: "---\ntitle: \"Stock\"\n---\n" });
  expect(cardOf("Stock")).toEqual({ title: "Stock", text: "---\ntitle: \"Stock\"\n---\n" });
});

it("writes each answer's card as the Inbox's tests draw it: the first line as the title and the words after it, or what was asked over an answer that opens with code", () => {
  for (const one of SAID) expect(cardOf(one.answer, undefined, one.asked === undefined ? undefined : { shown: [one.asked], sent: [one.asked] }), one.answer).toEqual({ title: one.title, text: cardFile(one) });
});

// Walk 2407 on 0.10.1: a table's card was titled with its head row, and a short answer's card said its first sentence twice.
const TABLE = "| 站点 | 币种 |\n| --- | --- |\n| 美国 | 美元（USD） |\n| 加拿大 | 加元（CAD） |\n| 英国 | 英镑（GBP） |";
const ASKED_TABLE = "列一个三行两列的表：站点和币种，美国、加拿大、英国";
const BUY_BOX = "Buy Box 是亚马逊商品详情页上那个带「立即购买」和「加入购物车」按钮的区域，同一件商品有多个卖家在卖时，只有一个卖家能赢得它，顾客按下按钮买到的就是这个卖家的货。它决定了绝大多数订单归谁。\n\n亚马逊官方说明：\n\nhttps://sellercentral.amazon.com/help/hub/reference/external/G37911";

it("titles an answer that opens with a table or code by what the seller asked, and keeps the table or code whole under it, its head row too", () => {
  expect(settle([[user(ASKED_TABLE), said(TABLE)]])).toEqual([`---\nasked: ${JSON.stringify([ASKED_TABLE])}\ntitle: ${JSON.stringify(ASKED_TABLE)}\n---\n\n${TABLE}\n`]);
  for (const answer of ["站点 | 币种\n--- | ---\n美国 | USD", "```sh\nnpm ci\n```\n\nRun it once.", "    npm ci\n\nRun it once.", "~~~\nnpm ci\n~~~", `![](map.png)\n\n${TABLE}\n\nThree sites.`]) {
    rmSync(join(person, TAB), { recursive: true, force: true });
    expect(settle([[user("How?"), said(answer)]]), answer).toEqual([`---\nasked: ["How?"]\ntitle: "How?"\n---\n\n${answer}\n`]);
  }
  // A line with words before the table gives the title, as before; a heading in code is no heading.
  expect(cardOf(`Three sites.\n\n${TABLE}`).title).toBe("Three sites.");
  expect(cardOf("Run this.\n\n```sh\n# install\nnpm ci\n```").title).toBe("Run this.");
  // With nothing asked, as a scheduled run, the first line with words after it.
  expect(cardOf(`${TABLE}\n\nThree sites.`)).toEqual({ title: "Three sites.", text: `---\ntitle: "Three sites."\n---\n\n${TABLE}\n\nThree sites.\n` });
});

it("titles an answer that opens with a numbered list by what the seller asked, and keeps the list whole under it, its first point too", () => {
  for (const answer of ["1. **先写品牌。** 再写产品名。\n2. 数字用阿拉伯数字。", "1) One.\n\n   More of it.\n\n2) Two.", "\n1. One.\n1. Two.\n\nThat is all."]) {
    rmSync(join(person, TAB), { recursive: true, force: true });
    expect(settle([[user("How?"), said(answer)]]), answer).toEqual([`---\nasked: ["How?"]\ntitle: "How?"\n---\n\n${answer.trim()}\n`]);
  }
  // A line before the list gives the title, and so does one point alone, a list with no numbers, and a list where nothing was asked.
  expect(cardOf("Two steps.\n\n1. One.\n2. Two.", undefined, askedOf([user("How?")])).title).toBe("Two steps.");
  expect(cardOf("1. One alone.\n\nMore.", undefined, askedOf([user("How?")])).title).toBe("One alone.");
  expect(cardOf("- One.\n- Two.", undefined, askedOf([user("How?")])).title).toBe("One.");
  expect(cardOf("1. One.\n2. Two.").title).toBe("One.");
});

it("leaves the answer's own words under the title, to its end, as the chat asks before it stands the card in the answer's place", () => {
  for (const answer of [...SAID.map((one) => one.answer), BUY_BOX, TABLE, "- Reorder 40 now. The price holds.\n- Check the red kettle.", "1. Reorder 40 now. The price holds.\n2. Check.", "> Reorder now. The price holds.", "- Done.\n- Next.", "**库存不足。**这款水壶还剩 4 件。", "## Blue kettle\n\n40 left."]) {
    const words = titled(answer)[1].trimEnd();
    expect(answer.endsWith(words), answer).toBe(true);
  }
});

/** The body the card's file keeps, for answers it must keep whole: the title says less than the board draws of its first sentence. */
const bodies = (answers: readonly string[]): string[] => answers.map((answer) => titled(answer)[1]);
const whole = (answers: readonly string[]): string[] => answers.map((answer) => `${answer}\n`);

it("keeps the body whole where the title comes from struck words: what was struck out is only there", () => {
  const struck = ["~~$29.99~~ $19.99 today. Order now.", "~~Ship today.~~ Wait for stock.", "# ~~Old~~ New price\n\nOrder now."];
  expect(bodies(struck)).toEqual(whole(struck));
});

it("keeps the body whole where the title holds an address the board makes a link of as it stands: an email, a bare domain", () => {
  const linked = ["Contact sales@example.com. Ask for stock.", "See example.com now. It opens at nine.", "访问 www.example.com 查看。还剩 4 件。", "Get ftp://example.org/list now. Then sort it."];
  expect(bodies(linked)).toEqual(whole(linked));
});

it("keeps the colon a first line ends in, which the page leaves off as it draws: the chat stands the card in the answer's place by the title as written", () => {
  expect([titled("库存不足：\n- 水壶\n- 茶杯"), titled("Two are low:\n- Kettle")]).toEqual([["库存不足：", "- 水壶\n- 茶杯\n"], ["Two are low:", "- Kettle\n"]]);
});

it("keeps the body whole where the title names a file in inline code: the body draws it as a press that opens the file, the title as words", () => {
  const files = ["做好了，放在看板的新页签 **「报表」** 上：`20261224-014445-sales-merged.xlsx`\n\n里面两个工作表。", "Done: `报表/sales.xlsx`. Next.", "Done: `book.numbers2026`. Next.", "Done: `报表/七月销量`. Next."];
  expect(bodies(files)).toEqual(whole(files));
});

it("keeps the first line in the words where it holds any inline code, a file named by its title among it, and the code's own text in the title", () => {
  expect(titled("Saved. Open `报告`")).toEqual(["Saved. Open 报告", "Saved. Open `报告`\n"]);
  expect(titled("- `报告`")).toEqual(["报告", "- `报告`\n"]);
  expect(titled("SKU `AB__123` is **in stock**.")).toEqual(["SKU AB__123 is in stock.", "SKU `AB__123` is **in stock**.\n"]);
  expect(titled("The report is saved.")).toEqual(["The report is saved.", ""]);
  expect(titled("SKU AB__123 is in stock.")).toEqual(["SKU AB__123 is in stock.", ""]);
});
