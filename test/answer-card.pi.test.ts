import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { createAgentSession, DefaultResourceLoader, type ExtensionAPI, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it } from "vitest";
import { answerCards, ASKING, CHILD, moveCommand, PERSON_FACTS, placeAskings } from "../extensions/answer-card.js";

type Entry = { readonly id: string; readonly type: string; readonly targetId?: string; readonly label?: string; readonly message?: { readonly role: string; readonly stopReason?: string } };
/** The session's labels, each as the role and the end of the entry it names, and its words. */
const labelled = (entries: readonly Entry[]) => entries.filter((one) => one.type === "label").map((one) => {
  const target = entries.find((other) => other.id === one.targetId);
  return [`${target?.message?.role} ${target?.message?.stopReason}`, one.label];
});

// pi itself, in-process, on a scripted model: no vendor is called. Its own events drive the extension, a settle at a time.
let cwd: string;
let inbox: string;
let faux: ReturnType<typeof fauxProvider>;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "answer-card-pi-"));
  inbox = join(cwd, "board", "acct-1", "inbox");
  mkdirSync(join(cwd, "board", "acct-1"), { recursive: true });
  faux = fauxProvider();
});
afterEach(() => { rmSync(cwd, { recursive: true, force: true }); });

/** A tool that asks the seller on a card of its own, as cx-ask-user-question's do; `gone` takes the card away again before cx speaks, and `other` leaves another asking at its name. */
const ASKED = '---\ntitle: "How should it ship?"\nasks: true\nquestions: {"form":"comchatx.options/1","ask":"a1"}\n---\n';
const ANOTHER = ASKED.replace("a1", "another").replace(/\n$/, "\n\nNew body.\n");
const asker = (pi: ExtensionAPI): void => pi.registerTool({
  name: "ask", label: "Ask", description: "Asks", parameters: { type: "object", properties: { file: { type: "string" }, body: { type: "string" }, gone: { type: "boolean" }, other: { type: "boolean" } }, required: ["file"] } as never,
  async execute(_call, params) {
    const { file, body, gone, other } = params as { file: string; body?: string; gone?: boolean; other?: boolean };
    mkdirSync(join(file, ".."), { recursive: true });
    if (gone !== true) writeFileSync(file, `${other === true ? ANOTHER : ASKED}${body === undefined ? "" : `\n${body}\n`}`);
    return { content: [{ type: "text", text: "Asked." }], details: { ask: "a1", file } };
  },
});
async function session(more: readonly ((pi: ExtensionAPI) => void)[] = [], tools: readonly string[] = [], compaction: Record<string, unknown> = { enabled: false }, skills = false) {
  const agentDir = join(cwd, ".agent");
  const resourceLoader = new DefaultResourceLoader({ cwd, agentDir, noExtensions: true, noSkills: !skills, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [(pi: ExtensionAPI) => { answerCards(pi); moveCommand(pi); asker(pi); }, ...more] } as never);
  await resourceLoader.reload();
  const modelRuntime = await ModelRuntime.create({ authPath: join(agentDir, "auth.json"), modelsPath: join(agentDir, "models.json") });
  modelRuntime.registerNativeProvider(faux.provider);
  await modelRuntime.setRuntimeApiKey(faux.getModel().provider, "stand-in");
  const { session } = await createAgentSession({ cwd, agentDir, model: faux.getModel(), modelRuntime, resourceLoader, tools: ["bash", "read", "edit", "write", "ask", ...tools], sessionManager: SessionManager.inMemory(cwd), settingsManager: SettingsManager.inMemory({ compaction, retry: { enabled: false } }) } as never);
  return session;
}
const cards = (): readonly string[] => { try { return readdirSync(inbox).map((name) => readFileSync(join(inbox, name), "utf8")).sort(); } catch { return []; } };

it("leaves one card for each answer cx finishes in its own conversation, beside a card cx wrote itself", async () => {
  const pi = await session();
  try {
    faux.setResponses([fauxAssistantMessage([fauxText("Hello.")])]);
    await pi.prompt("hi");
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("bash", { command: "echo 40" })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText("## Blue kettle\n\n40 are left.")]),
    ]);
    await pi.prompt("how many?");
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("bash", { command: `mkdir -p '${inbox}' && printf -- '---\\ntitle: Mine\\n---\\n' > '${join(inbox, "mine.md")}'` })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText("It is in your Inbox.")]),
    ]);
    await pi.prompt("put it on a card");
    expect(cards()).toEqual(["---\nasked: [\"hi\"]\ntitle: \"Hello.\"\n---\n", "---\nasked: [\"how many?\"]\ntitle: \"Blue kettle\"\n---\n\n40 are left.\n", "---\ntitle: Mine\n---\n", "---\nasked: [\"put it on a card\"]\ntitle: \"It is in your Inbox.\"\n---\n"].sort());
  } finally {
    pi.dispose();
  }
});

it("runs `move <file>` on pi as a command of the package's, with no turn and no model, moving the card to the organisation's Inbox", async () => {
  const org = join(cwd, "board", "acct-org");
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, "20261207-091500-blue kettle.md"), "---\ntitle: \"Blue kettle\"\n---\n");
  process.env[PERSON_FACTS] = `The person in this session asks to be called "Ann". Their board directory is ${join(cwd, "board", "acct-1")}/.\nThey are a member of an organization, whose board every member sees and changes alike; its directory is ${org}/.`;
  const pi = await session();
  try {
    expect(pi.extensionRunner.getCommand("move")?.description).toBe("Moves a card of your Inbox to your organisation's Inbox.");
    await pi.prompt("/move 20261207-091500-blue kettle.md");
    expect(cards()).toEqual([]);
    expect(readFileSync(join(org, "inbox", "20261207-091500-blue kettle.md"), "utf8")).toBe("---\ntitle: \"Blue kettle\"\naddedBy: \"acct-1\"\n---\n");
    expect(faux.state.callCount).toBe(0);
  } finally {
    pi.dispose();
    delete process.env[PERSON_FACTS];
  }
});

it("on pi, a run that began from a scheduled run says so on the card it leaves and on the card cx wrote in it, and a run of the seller's says nothing", async () => {
  const pi = await session();
  try {
    const written = join(inbox, "20261216-080000-restock.md");
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("write", { path: written, content: "---\ntitle: \"Restock\"\n---\n\nOrder 40.\n" })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText("It is in your Inbox.")]),
    ]);
    await pi.sendCustomMessage({ customType: "cx-schedule.run", content: "Check the stock.", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    expect(readFileSync(written, "utf8")).toBe("---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"Restock\"\n---\n\nOrder 40.\n");
    faux.setResponses([fauxAssistantMessage([fauxText("## Stock\n\n40 are left.")])]);
    await pi.sendCustomMessage({ customType: "cx-schedule.run", content: "Count the stock.", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    faux.setResponses([fauxAssistantMessage([fauxText("Hello.")])]);
    await pi.prompt("hi");
    expect(cards()).toEqual(["---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"Restock\"\n---\n\nOrder 40.\n", "---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"It is in your Inbox.\"\n---\n", "---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"Stock\"\n---\n\n40 are left.\n", "---\nasked: [\"hi\"]\ntitle: \"Hello.\"\n---\n"].sort());
  } finally {
    pi.dispose();
  }
});

it("on pi, a scheduled run that reads a card of cx's, or edits it, leaves it cx's; a card the run writes is the scheduled run's", async () => {
  const old = join(inbox, "20261215-090000-note.md"), card = "---\ntitle: \"Note\"\n---\n\nWords.\n";
  mkdirSync(inbox, { recursive: true });
  writeFileSync(old, card);
  const pi = await session();
  try {
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("read", { path: old })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText("## Stock\n\n40 are left.")]),
    ]);
    await pi.sendCustomMessage({ customType: "cx-schedule.run", content: "Check the stock.", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    expect(readFileSync(old, "utf8")).toBe(card);
    const fresh = join(inbox, "20261216-080000-restock.md");
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("edit", { path: old, edits: [{ oldText: "Words.", newText: "More words." }] })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxToolCall("write", { path: fresh, content: "---\ntitle: \"Restock\"\n---\n" })], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText("Done.")]),
    ]);
    await pi.sendCustomMessage({ customType: "cx-schedule.run", content: "Tidy.", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    expect([readFileSync(old, "utf8"), readFileSync(fresh, "utf8")]).toEqual(["---\ntitle: \"Note\"\n---\n\nMore words.\n", "---\nfrom: \"@comchatx/cx-schedule\"\ntitle: \"Restock\"\n---\n"]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a card moved to the organisation's Inbox keeps where it came from, and the organisation's file of sources gets its entry", async () => {
  const org = join(cwd, "board", "acct-org");
  const guard = "@comchatx/cx-featured-offer", entry = { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: { on: "glass", draw: [{ d: "M2 2h4", width: 1.9 }] } };
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, "20261216-091500-buybox-atvpdkikx0der-b000000001.md"), `---\nfrom: "${guard}"\ntitle: "Buy Box lost"\nlevel: 3\n---\n`);
  writeFileSync(join(inbox, "inbox-sources.json"), `${JSON.stringify({ [guard]: entry })}\n`);
  process.env[PERSON_FACTS] = `The person in this session asks to be called "Ann". Their board directory is ${join(cwd, "board", "acct-1")}/.\nThey are a member of an organization, whose board every member sees and changes alike; its directory is ${org}/.`;
  const pi = await session();
  try {
    await pi.prompt("/move 20261216-091500-buybox-atvpdkikx0der-b000000001.md");
    expect(readFileSync(join(org, "inbox", "20261216-091500-buybox-atvpdkikx0der-b000000001.md"), "utf8")).toBe(`---\nfrom: "${guard}"\ntitle: "Buy Box lost"\nlevel: 3\naddedBy: "acct-1"\n---\n`);
    expect(JSON.parse(readFileSync(join(org, "inbox", "inbox-sources.json"), "utf8"))).toEqual({ [guard]: entry });
  } finally {
    pi.dispose();
    delete process.env[PERSON_FACTS];
  }
});

it("on pi, labels the answer's own entry with its card's path, and no entry where a run left no answer; the model reads no label", async () => {
  const pi = await session();
  try {
    faux.setResponses([fauxAssistantMessage([fauxText("Hello.")])]);
    await pi.prompt("hi");
    faux.setResponses([fauxAssistantMessage([fauxText("Half")], { stopReason: "error", errorMessage: "boom" } as never)]);
    await pi.prompt("how many?").catch(() => undefined);
    let sent = "";
    faux.setResponses([(context) => { sent = JSON.stringify(context); return fauxAssistantMessage([fauxText("40.")]); }]);
    await pi.prompt("again");
    const names = readdirSync(inbox).sort();
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual([["assistant stop", `card:inbox/${names.find((one) => one.endsWith("-hello.md"))}`], ["assistant stop", `card:inbox/${names.find((one) => one.endsWith("-40.md"))}`]]);
    expect(cards()).toContain("---\nasked: [\"how many?\"]\nended: \"error\"\ntitle: \"how many?\"\n---\n");
    expect([sent.includes("Hello."), sent.includes("card:")]).toEqual([true, false]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a quiet end is empty in the saved chat, but a seller's question still has its empty-answer card", async () => {
  const pi = await session();
  try {
    const quiet = () => fauxAssistantMessage([fauxText(" NO_"), fauxText("REPLY\n")]);
    faux.setResponses([quiet(), quiet(), fauxAssistantMessage([fauxText("Use NO_REPLY here.")])]);
    await pi.sendCustomMessage({ customType: "notice", content: "Status?", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    expect(cards()).toEqual([]);
    await pi.prompt("Any news?");
    expect(cards()).toEqual(['---\nasked: ["Any news?"]\ntitle: "Any news?"\n---\n']);
    const replies = pi.sessionManager.getBranch().flatMap(e => e.type === "message" && e.message.role === "assistant" ? [e.message.content] : []);
    expect(replies).toEqual([[], []]);
    await pi.prompt("Which word?");
    expect(cards().some(c => c.includes("Use NO_REPLY here."))).toBe(true);
  } finally { pi.dispose(); }
});

it("on pi, a run the seller stops leaves no card", async () => {
  const pi = await session();
  try {
    faux.setResponses([fauxAssistantMessage([fauxToolCall("bash", { command: "sleep 5" })], { stopReason: "toolUse" })]);
    const running = pi.prompt("count the red kettles").catch(() => undefined);
    await new Promise((settled) => setTimeout(settled, 300));
    await pi.abort();
    await running;
    await pi.waitForIdle();
    expect(cards()).toEqual([]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual([]);
  } finally {
    pi.dispose();
  }
});

const SENT = "£20\n\n<board from=\"inbox\" card=\"floor.md\"></board>";
it("on pi, stopping a run from a board answer leaves no extra card", async () => {
  const pi = await session();
  try {
    faux.setResponses([fauxAssistantMessage([fauxToolCall("bash", { command: "sleep 5" })], { stopReason: "toolUse" })]);
    const running = pi.prompt(SENT).catch(() => undefined);
    await new Promise((settled) => setTimeout(settled, 300));
    await pi.abort();
    await running;
    await pi.waitForIdle();
    expect(cards()).toEqual([]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual([]);
  } finally {
    pi.dispose();
  }
});

it("on pi, the answer's card stands beside a card cx only read and beside one it wrote by a shell from inside the board", async () => {
  mkdirSync(inbox, { recursive: true });
  writeFileSync(join(inbox, "old.md"), "---\ntitle: Old\n---\n");
  const pi = await session();
  try {
    faux.setResponses([fauxAssistantMessage([fauxToolCall("read", { path: join(inbox, "old.md") })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("First answer.")])]);
    await pi.prompt("look");
    faux.setResponses([fauxAssistantMessage([fauxToolCall("bash", { command: "cd board/acct-1 && echo manual > inbox/own.md" })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("It is on a card.")])]);
    await pi.prompt("card it");
    expect(cards()).toEqual(["---\nasked: [\"look\"]\ntitle: \"First answer.\"\n---\n", "---\ntitle: Old\n---\n", "manual\n", "---\nasked: [\"card it\"]\ntitle: \"It is on a card.\"\n---\n"].sort());
  } finally {
    pi.dispose();
  }
});

it("on pi, a message the seller queued while cx answered has a card of its own, and each answer's entry names its card", async () => {
  const pi = await session();
  try {
    faux.setResponses([
      () => { void pi.followUp("and the red one?"); return fauxAssistantMessage([fauxText("40 blue.")]); },
      fauxAssistantMessage([fauxText("12 red.")]),
    ]);
    await pi.prompt("how many blue?");
    await pi.waitForIdle();
    expect(cards()).toEqual(['---\nasked: ["and the red one?"]\ntitle: "12 red."\n---\n', '---\nasked: ["how many blue?"]\ntitle: "40 blue."\n---\n']);
    const names = labelled(pi.sessionManager.getEntries() as unknown as Entry[]);
    expect(names.map(([, label]) => readFileSync(join(inbox, String(label).slice("card:inbox/".length)), "utf8"))).toEqual([expect.stringContaining("40 blue."), expect.stringContaining("12 red.")]);
  } finally {
    pi.dispose();
  }
});

it("on pi, the newest answer stands on its own card after messages, notices and a compaction while cx was busy, and what cx answers together stays one card", async () => {
  let api!: ExtensionAPI;
  const pi = await session([(one) => { api = one; }], [], { enabled: true, reserveTokens: faux.getModel().contextWindow - 3_000, keepRecentTokens: 1 });
  let compacted = 0;
  pi.subscribe((event) => { if (event.type === "compaction_end" && event.result !== undefined) compacted += 1; });
  const notice = () => { api.sendMessage({ customType: "background-job", content: "A job ended.", display: true }, { triggerTurn: true, deliverAs: "steer" }); };
  try {
    let step = 0;
    faux.setResponses(Array.from({ length: 12 }, () => (context: unknown) => {
      if (JSON.stringify(context).includes("context summarization assistant")) return fauxAssistantMessage([fauxText("A summary.")]);
      step += 1;
      if (step === 1) { void pi.followUp("and the red one?"); return fauxAssistantMessage([fauxText("40 blue.")]); }
      if (step === 2) { notice(); void pi.steer("and the green one?"); return fauxAssistantMessage([fauxToolCall("bash", { command: "yes word | head -4000" })], { stopReason: "toolUse" }); }
      if (step === 3) return fauxAssistantMessage([fauxToolCall("bash", { command: "echo 7" })], { stopReason: "toolUse" });
      return fauxAssistantMessage([fauxText("12 red, 7 green.")]);
    }) as never);
    await pi.prompt("how many blue?");
    await pi.waitForIdle();
    expect(compacted).toBeGreaterThan(0);
    expect(cards()).toEqual(['---\nasked: ["and the red one?","and the green one?"]\ntitle: "12 red, 7 green."\n---\n', '---\nasked: ["how many blue?"]\ntitle: "40 blue."\n---\n']);
  } finally {
    pi.dispose();
  }
});

it("on pi, each queued message stands on the card of its own answer, in whatever order pi delivers them, a skill by its command", async () => {
  mkdirSync(join(cwd, ".agent/skills/demo"), { recursive: true });
  writeFileSync(join(cwd, ".agent/skills/demo/SKILL.md"), "---\nname: demo\ndescription: Demo\n---\nInstructions\n");
  const pi = await session([], [], { enabled: false }, true);
  try {
    faux.setResponses([
      () => { void pi.followUp("bravo"); void pi.followUp("/skill:demo delta"); void pi.steer("coal"); void pi.steer("/skill:demo echo"); return fauxAssistantMessage([fauxText("To alfa.")]); },
      ...["coal", "echo", "bravo", "delta"].map((one) => (context: { messages: readonly unknown[] }) => fauxAssistantMessage([fauxText(JSON.stringify(context.messages.at(-1)).includes(one) ? `To ${one}.` : "To another.")])),
    ] as never);
    await pi.prompt("alfa");
    await pi.waitForIdle();
    const card = (asked: string, answer: string) => `---\nasked: ["${asked}"]\ntitle: "To ${answer}."\n---\n`;
    const all = [card("alfa", "alfa"), card("bravo", "bravo"), card("coal", "coal"), card("/skill:demo delta", "delta"), card("/skill:demo echo", "echo")];
    expect(cards().toSorted()).toEqual(all.toSorted());
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[]).map(([, label]) => /title: "(.*)"/.exec(readFileSync(join(inbox, String(label).slice("card:inbox/".length)), "utf8"))![1])).toEqual(["To alfa.", "To coal.", "To echo.", "To bravo.", "To delta."]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a helper's end without a matching run does not take the seller's card", async () => {
  let api!: ExtensionAPI;
  const pi = await session([(one) => { api = one; }]);
  const ends = () => { api.sendMessage({ customType: "subagent-notify", content: "Ads helper ended.", display: true }, { triggerTurn: true, deliverAs: "steer" }); return fauxAssistantMessage([fauxText("40 blue.")]); };
  try {
    const one = join(inbox, "one.md");
    faux.setResponses([ends, fauxAssistantMessage([fauxText("The ads are read.")])]);
    await pi.prompt("how many blue?"); await pi.waitForIdle();
    expect(cards()).toEqual(['---\nasked: ["how many blue?"]\ntitle: "40 blue."\n---\n', '---\ntitle: "The ads are read."\n---\n']);
    rmSync(inbox, { recursive: true });
    faux.setResponses([ends, fauxAssistantMessage([])]);
    await pi.prompt("how many blue?"); await pi.waitForIdle();
    expect(cards()).toEqual(['---\nasked: ["how many blue?"]\ntitle: "40 blue."\n---\n']);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toHaveLength(3);
    rmSync(inbox, { recursive: true });
    faux.setResponses([ends, fauxAssistantMessage([fauxToolCall("ask", { file: one, body: "The ads cost more." })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("Your pick.")])]);
    await pi.prompt("how many blue?"); await pi.waitForIdle();
    expect(cards()).toHaveLength(3);
    expect(cards()).toContain('---\ntitle: "Your pick."\n---\n');
    expect(readFileSync(one, "utf8")).toMatch(/\n\nThe ads cost more\.\n$/);
  } finally {
    pi.dispose();
  }
});

/** cx's tools that give a helper work, as cx Helpers' answer: the result names the run, which the helper's question and its end name again. */
const helperTools = (pi: ExtensionAPI): void => { for (const name of ["helper_start", "helper_message", "other"]) pi.registerTool({
  name, label: name, description: name, parameters: { type: "object", properties: { run: { type: "string" } }, required: ["run"] } as never,
  async execute(_call, params) { return { content: [{ type: "text", text: "Done." }], details: { run: (params as { run: string }).run } }; },
}); };
const calls = (tool: string, words: string, ...runs: readonly string[]) => [fauxAssistantMessage(runs.map((run) => fauxToolCall(tool, { run })), { stopReason: "toolUse" }), fauxAssistantMessage([fauxText(words)])];
const gives = (words: string, ...runs: readonly string[]) => calls("helper_start", words, ...runs);
async function withHelpers() {
  let api!: ExtensionAPI;
  const pi = await session([(one) => { api = one; }, helperTools], ["helper_start", "helper_message", "other"]);
  const tells = (customType: string) => async (run: string, ...said: Parameters<typeof faux.setResponses>[0]) => {
    faux.setResponses(said);
    api.sendMessage({ customType, content: "Stock helper.", display: true, details: { run } }, { triggerTurn: true, deliverAs: "steer" });
    await new Promise((done) => setTimeout(done)); await pi.waitForIdle();
  };
  return { pi, tells, ends: tells("subagent-notify"), asks: tells("cx-helper-question") };
}
/** The card that opens on these words, by what the seller asked. */
const cardAsked = (asked: string): string | undefined => cards().find((one) => one.includes(`asked: ["${asked}"]`));

it("on pi, what cx says of a helper's end stands on the card of the request that started it, above the first words, for each of its helpers in turn, and each answer's entry names that card", async () => {
  const { pi, ends } = await withHelpers();
  try {
    faux.setResponses(gives("Two helpers are on it.", "r1", "r2"));
    await pi.prompt("stock and ads?");
    const [name] = readdirSync(inbox);
    await ends("r1", fauxAssistantMessage([fauxText("Stock: 40 left.")]));
    await ends("r2", fauxAssistantMessage([fauxText("Ads: £12 today.")]));
    expect(readdirSync(inbox)).toEqual([name]);
    expect(cards()).toEqual(['---\nasked: ["stock and ads?"]\ntitle: "Ads: £12 today."\n---\n\n---\n\nStock: 40 left.\n\n---\n\nTwo helpers are on it.\n']);
    // Each answer's entry names the one card.
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual(Array(3).fill(["assistant stop", `card:inbox/${name}`]));
  } finally {
    pi.dispose();
  }
});

it("on pi, what cx says of a helper's end is a card of its own where the first card is put away, moved or changed, where two requests' helpers ended, and where no card is known; what the seller wrote meanwhile has its own beside the first", async () => {
  const { pi, ends } = await withHelpers();
  const starts = async (...runs: readonly string[]) => { rmSync(inbox, { recursive: true, force: true }); for (const run of runs) { faux.setResponses(gives(`${run} is on it.`, run)); await pi.prompt(`look ${run}`); } };
  const result = '---\ntitle: "40 left."\n---\n', said = fauxAssistantMessage([fauxText("40 left.")]);
  try {
    await starts("a");
    const first = join(inbox, readdirSync(inbox)[0]!), done = readFileSync(first, "utf8").replace("---\n", "---\ndone: read\n");
    writeFileSync(first, done);
    await ends("a", said);
    expect(cards()).toEqual([done, result].sort());
    await starts("b");
    rmSync(join(inbox, readdirSync(inbox)[0]!));
    await ends("b", said);
    expect(cards()).toEqual([result]);
    await starts("c");
    const inTurn = ends("c", () => { void pi.prompt("and red?", { streamingBehavior: "steer" }); return said; }, fauxAssistantMessage([fauxText("12 red.")]));
    await inTurn;
    expect(cards()).toHaveLength(2);
    expect(cards()).toEqual(['---\nasked: ["and red?"]\ntitle: "12 red."\n---\n', '---\nasked: ["look c"]\ntitle: "40 left."\n---\n\n---\n\nc is on it.\n']);
    await starts("d", "e");
    await ends("d", () => { void ends("e", fauxAssistantMessage([fauxText("Both are done.")])); return said; });
    await pi.waitForIdle();
    expect(cards()).toHaveLength(3);
    await starts();
    await ends("unknown", said);
    expect(cards()).toEqual([result]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a helper keeps its request's card when cx answers its question, alone or as another request's helper ends", async () => {
  const { pi, ends, asks } = await withHelpers();
  const says = (words: string) => fauxAssistantMessage([fauxText(words)]);
  try {
    faux.setResponses(gives("On stock.", "stock")); await pi.prompt("stock?");
    faux.setResponses(gives("On ads.", "ads")); await pi.prompt("ads?");
    await asks("ads", ...calls("helper_message", "I told it: all campaigns.", "ads"));
    // The stock helper ends, and the ads helper's next question comes in as cx tells of it.
    await ends("stock", () => { void asks("ads", ...calls("helper_message", "Stock: 40 left. And I told it: this week.", "ads")); return says("Stock: 40 left."); });
    await pi.waitForIdle();
    expect(cardAsked("stock?")).toContain('title: "On stock."');
    await ends("ads", says("Ads: £12 today."));
    expect(cardAsked("ads?")).toBe('---\nasked: ["ads?"]\ntitle: "Ads: £12 today."\n---\n\n---\n\nOn ads.\n');
    expect(cardAsked("stock?")).not.toContain("Ads");
  } finally {
    pi.dispose();
  }
});

it("on pi, a helper that worked before takes a new request's card; one two requests gave work, or named by another tool, takes neither", async () => {
  const { pi, ends } = await withHelpers();
  const says = (words: string) => fauxAssistantMessage([fauxText(words)]);
  try {
    faux.setResponses(gives("On stock.", "r1")); await pi.prompt("stock?");
    await ends("r1", says("Stock: 40 left."));
    faux.setResponses(calls("helper_message", "It looks again.", "r2")); await pi.prompt("and now?");
    await ends("r2", says("Now 38 left."));
    expect(cardAsked("and now?")).toContain('title: "Now 38 left."');
    faux.setResponses(gives("On ads.", "r3")); await pi.prompt("ads?");
    faux.setResponses(gives("It takes that too.", "r3")); await pi.prompt("and bids?");
    await ends("r3", says("Ads and bids are fine."));
    expect(cardAsked("ads?")).toContain('title: "On ads."');
    expect(cardAsked("and bids?")).toContain('title: "It takes that too."');
    faux.setResponses(calls("other", "Not a helper.", "r4")); await pi.prompt("else?");
    await ends("r4", says("Something ended."));
    expect(cardAsked("else?")).toContain('title: "Not a helper."');
  } finally {
    pi.dispose();
  }
});

it("on pi, the words cx ends a run with stand on the card it asked with, with what the seller asked, and leave no second card; the answer's entry names that card", async () => {
  const pi = await session();
  const ask = (...files: readonly string[]) => fauxAssistantMessage(files.map((file) => fauxToolCall("ask", { file })), { stopReason: "toolUse" });
  const said = (asked: string, words: string): string => `${ASKED.slice(0, -4)}asked: ["${asked}"]\n---\n\n${words}\n`;
  const read = (file: string): string => readFileSync(file, "utf8");
  try {
    const one = join(inbox, "one.md"), two = join(inbox, "two.md"), three = join(inbox, "three.md");
    faux.setResponses([ask(one), fauxAssistantMessage([fauxText("## Sea or air\n\nSea saves **$400**.")])]);
    await pi.prompt("ship the lot");
    expect(cards()).toEqual([said("ship the lot", "## Sea or air\n\nSea saves **$400**.")]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual([["assistant stop", "card:inbox/one.md"]]);
    // Two asked at once: the words stand on the later, once.
    faux.setResponses([ask(two, three), fauxAssistantMessage([fauxText("Two things.")])]);
    await pi.prompt("and these");
    expect([read(two), read(three), cards().length]).toEqual([ASKED, said("and these", "Two things."), 3]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[]).at(-1)).toEqual(["assistant stop", "card:inbox/three.md"]);
    // The next run asked nothing: its words are a card of their own.
    faux.setResponses([fauxAssistantMessage([fauxText("Noted.")])]);
    await pi.prompt("thanks");
    expect([read(three), cards().length]).toEqual([said("and these", "Two things."), 4]);
    // A scheduled run's question says it is the scheduled run's, as every card of its does.
    const four = join(inbox, "four.md");
    faux.setResponses([ask(four), fauxAssistantMessage([fauxText("Low.")])]);
    await pi.sendCustomMessage({ customType: "cx-schedule.run", content: "Check the stock.", display: true }, { triggerTurn: true });
    await pi.waitForIdle();
    expect([read(four), cards().length]).toEqual([`---\nfrom: "@comchatx/cx-schedule"\n${ASKED.slice(4)}\nLow.\n`, 5]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[]).at(-1)).toEqual(["assistant stop", "card:inbox/four.md"]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a separate question during two letters cannot take the seller's answer or its label", async () => {
  let api!: ExtensionAPI;
  const pi = await session([(one) => { api = one; }]);
  const file = join(inbox, "one.md");
  try {
    const letter = () => {
      api.sendMessage({ customType: "office-mailbox-notification", content: "Letter", display: false }, { triggerTurn: true, deliverAs: "steer" });
      return fauxAssistantMessage([fauxToolCall("bash", { command: "echo ok" })], { stopReason: "toolUse" });
    };
    faux.setResponses([letter, letter, fauxAssistantMessage([fauxToolCall("ask", { file, body: "Choose a film." })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("Tracking works.")])]);
    await pi.prompt("How is tracking?", { source: "interactive" });
    await pi.waitForIdle();
    expect(cards()).toHaveLength(2);
    expect(readFileSync(file, "utf8")).toBe(`${ASKED}\nChoose a film.\n`);
    const answer = readdirSync(inbox).find((name) => name !== "one.md")!;
    expect(readFileSync(join(inbox, answer), "utf8")).toContain('asked: ["How is tracking?"]\ntitle: "Tracking works."');
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])).toEqual([["assistant stop", `card:inbox/${answer}`]]);
  } finally { pi.dispose(); }
});

it("on pi, the body cx asked with stays on the card alone, whether cx ends with words or with none", async () => {
  const pi = await session();
  const answering = (body: string, file: string) => fauxAssistantMessage([fauxToolCall("ask", { file, body })], { stopReason: "toolUse" });
  const body = (file: string): string => readFileSync(file, "utf8").split("\n---\n").slice(1).join("\n---\n");
  try {
    const one = join(inbox, "one.md"), two = join(inbox, "two.md");
    faux.setResponses([
      fauxAssistantMessage([fauxText("Let me look first."), fauxToolCall("bash", { command: "echo 3" })], { stopReason: "toolUse" }),
      answering("Three listings lost it:\n\n- `B0A`\n- `B0B`", one),
      fauxAssistantMessage([fauxText("All listed above.")]),
    ]);
    await pi.prompt("who lost the Buy Box?");
    expect([body(one), cards().length]).toEqual(["\nThree listings lost it:\n\n- `B0A`\n- `B0B`\n", 2]);
    expect(cards().some((card) => card.includes('title: "All listed above."'))).toBe(true);
    faux.setResponses([answering("Sea is cheaper.", two), fauxAssistantMessage([])]);
    await pi.prompt("sea or air?");
    expect([body(two), cards().length]).toEqual(["\nSea is cheaper.\n", 3]);
  } finally {
    pi.dispose();
  }
});

it("on pi, the words are a card of their own where the card asked with stands on another tab, or is gone", async () => {
  const pi = await session();
  try {
    const other = join(cwd, "board", "acct-1", "buybox", "a.md");
    faux.setResponses([fauxAssistantMessage([fauxToolCall("ask", { file: other })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("Elsewhere.")])]);
    await pi.prompt("one");
    faux.setResponses([fauxAssistantMessage([fauxToolCall("ask", { file: join(inbox, "x.md"), gone: true })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("Gone.")])]);
    await pi.prompt("two");
    expect(readFileSync(other, "utf8")).toBe(ASKED);
    expect(cards()).toEqual(['---\nasked: ["one"]\ntitle: "Elsewhere."\n---\n', '---\nasked: ["two"]\ntitle: "Gone."\n---\n']);
  } finally {
    pi.dispose();
  }
});

it("on pi, the answer to a message queued while cx asked is a card of its own, and what cx said of its question stands on the card asked with", async () => {
  const pi = await session();
  try {
    const one = join(inbox, "one.md");
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall("ask", { file: one })], { stopReason: "toolUse" }),
      () => { void pi.followUp("how many red?"); return fauxAssistantMessage([fauxText("Ship by sea.")]); },
      fauxAssistantMessage([fauxText("12 red.")]),
    ]);
    await pi.prompt("ship the lot");
    await pi.waitForIdle();
    const about = ASKED.replace(/---\n$/, 'asked: ["ship the lot"]\n---\n\nShip by sea.\n');
    expect(readFileSync(one, "utf8")).toBe(about);
    expect(cards()).toEqual(['---\nasked: ["how many red?"]\ntitle: "12 red."\n---\n', about]);
    expect(labelled(pi.sessionManager.getEntries() as unknown as Entry[])[0]).toEqual(["assistant stop", "card:inbox/one.md"]);
  } finally {
    pi.dispose();
  }
});

it("on pi, a file that holds another asking by the time cx speaks keeps its words, and cx's are a card of their own", async () => {
  const pi = await session();
  try {
    const one = join(inbox, "one.md");
    faux.setResponses([fauxAssistantMessage([fauxToolCall("ask", { file: one, other: true })], { stopReason: "toolUse" }), fauxAssistantMessage([fauxText("Ship by sea.")])]);
    await pi.prompt("ship the lot");
    expect(cards()).toEqual(['---\nasked: ["ship the lot"]\ntitle: "Ship by sea."\n---\n', ANOTHER]);
  } finally {
    pi.dispose();
  }
});

/** Question Cards' three tools by their names, as they take a `place`; an ask with none is asked in the chat. `heard` keeps the places given. With `old` they know no `body`, as before Question Cards 0.4.0. */
const questionCards = (heard: (string | undefined)[], old = false) => (pi: ExtensionAPI): void => {
  for (const name of ASKING) pi.registerTool({
    name, label: name, description: "Asks", parameters: { type: "object", properties: { title: { type: "string" }, questions: { type: "array" }, ...(old ? {} : { body: { type: "string" } }), place: { type: "object" } }, additionalProperties: false } as never,
    async execute(call, params): Promise<{ content: { type: "text"; text: string }[]; details: { ask: string; file?: string } }> {
      const { place, body, title, questions } = params as { place?: { file: string }; body?: string; title?: string; questions?: { question: string }[] };
      heard.push(place?.file);
      if (place === undefined) return { content: [{ type: "text", text: "Asked in the chat." }], details: { ask: call } };
      mkdirSync(join(place.file, ".."), { recursive: true });
      writeFileSync(place.file, `---\ntitle: ${JSON.stringify(title ?? questions![0]!.question)}\nasks: true\nquestions: {"form":"comchatx.options/1","ask":${JSON.stringify(call)}}\n---\n${old || body === undefined ? "" : `\n${body}\n`}`);
      return { content: [{ type: "text", text: `The card is at ${place.file}.` }], details: { ask: call, file: place.file } };
    },
  });
};
const AT = Date.UTC(2026, 11, 28, 1, 2, 3);
async function asking(calls: readonly { readonly name: string; readonly args: Record<string, unknown> }[], words = "I asked you.", inbox = true, said = "Which box?", beside = "", old = false): Promise<{ readonly heard: readonly (string | undefined)[]; readonly labels: readonly unknown[]; readonly entries: string }> {
  const heard: (string | undefined)[] = [];
  const pi = await session([...(inbox ? [(api: ExtensionAPI) => { placeAskings(api, { now: () => AT }); }] : []), questionCards(heard, old)], ASKING);
  try {
    faux.setResponses([
      fauxAssistantMessage([...(beside === "" ? [] : [fauxText(beside)]), ...calls.map((one) => fauxToolCall(one.name, one.args as never))], { stopReason: "toolUse" }),
      fauxAssistantMessage([fauxText(words)]),
    ]);
    await pi.prompt(said);
    return { heard, labels: labelled(pi.sessionManager.getEntries() as readonly Entry[]), entries: JSON.stringify(pi.sessionManager.getEntries()) };
  } finally { pi.dispose(); }
}

it.each([
  ["ask_user_question", { questions: [{ question: "Which box ships it?" }] }, "20261228-010203-which-box-ships-it.md"],
  ["propose", { title: "Order 40 more?" }, "20261228-010203-order-40-more.md"],
  ["suggest_plugins", { title: "装一个插件" }, "20261228-010203-answer.md"],
])("on pi, what cx asks with %s and no place is one card of the Inbox, cx's words on it, and the answer's entry names it", async (name, args, file) => {
  const { heard, labels } = await asking([{ name, args }]);
  expect(heard).toEqual([join(inbox, file)]);
  expect(cards()).toHaveLength(1);
  expect(cards()[0]).toContain("I asked you.");
  expect(labels).toEqual([["assistant stop", `card:inbox/${file}`]]);
});

it("on pi, two questions asked in one reply with the same name are two cards", async () => {
  const { heard } = await asking([{ name: "propose", args: { title: "补货吗？" } }, { name: "propose", args: { title: "涨价吗？" } }]);
  expect(heard).toEqual([join(inbox, "20261228-010203-answer.md"), join(inbox, "20261228-010203-answer-2.md")]);
  expect(cards().map((one) => /title: "(.*)"/.exec(one)![1]).sort()).toEqual(["涨价吗？", "补货吗？"].sort());
});

it("on pi, an asking on a card of the Inbox takes the words beside the call, where cx gave it no body of its own; one on another tab does not", async () => {
  const under = (file: string): string => readFileSync(file, "utf8").split("\n---\n")[1]!, at = (tab: string): string => join(cwd, "board", "acct-1", tab, "one.md");
  const ask = async (args: Record<string, unknown>): Promise<string> => { rmSync(inbox, { recursive: true, force: true }); return under((await asking([{ name: "propose", args: { title: "Go?", ...args } }], "Over to you.", true, "Which?", "Sea is [cheaper](https://a.example/?b=1).")).heard[0]!); };
  expect(await ask({})).toBe("\nSea is [cheaper](https://a.example/?b=1).\n\nOver to you.\n");
  expect(await ask({ place: { file: at("inbox") } })).toBe("\nSea is [cheaper](https://a.example/?b=1).\n\nOver to you.\n");
  expect(await ask({ body: "My own." })).toBe("\nMy own.\n");
  expect(await ask({ place: { file: at("offers") } })).toBe("");
  expect(await ask({ body: "    indented\n\nThen words." })).toBe("\n    indented\n\nThen words.\n");
});

it.each(["Tracking works.", ""])('on pi, a separate question keeps only its source card when the reply is "%s"', async (words) => {
  const { heard } = await asking([{ name: "propose", args: { title: "Go?", body: "Sea is cheaper." } }], words, true, 'Tracking?\n<board from="inbox" card="source.md"></board>');
  const question = readFileSync(heard[0]!, "utf8");
  expect(question).toContain('about: {"tab":"inbox","card":"source.md"}');
  expect(question).not.toMatch(/^(asked|sent|askedOn):/m);
  expect(cards()).toHaveLength(words ? 2 : 1);
  if (words) expect(cards().find((card) => card !== question)).toContain('asked: ["Tracking?"]');
});

it("on pi, the question keeps its own body and the answer carries the seller's words", async () => {
  const { heard, labels, entries } = await asking([{ name: "propose", args: { title: "Go?", body: "Sea is cheaper." } }], "Sea is cheaper. Your pick.", true, "Which?");
  expect(cards()).toHaveLength(2);
  expect(readFileSync(heard[0]!, "utf8")).not.toContain("asked:");
  expect(cards()).toContain('---\nasked: ["Which?"]\ntitle: "Sea is cheaper. Your pick."\n---\n');
  expect(labels).toHaveLength(1);
  expect(entries).toContain("Sea is cheaper. Your pick.");
});

it.each(JSON.parse(readFileSync(new URL("./said-twice.json", import.meta.url), "utf8")) as { said: string; asked: { body: string }; ends: string }[])("on pi, a real answer that says its question's body again leaves it once on the card: $said", async ({ said, asked, ends }) => {
  const { heard, labels } = await asking([{ name: "ask_user_question", args: asked }], ends, true, said);
  const question = readFileSync(heard[0]!, "utf8");
  expect(cards()).toHaveLength(2);
  expect(question.split("\n---\n").slice(1).join("\n---\n")).toBe(`\n${asked.body}\n`);
  for (const link of new Set(asked.body.match(/https:[^)]+/g))) expect(question.split(link)).toHaveLength(2);
  expect(cards().find((card) => card !== question)).toContain(`asked: ${JSON.stringify([said])}`);
  expect(labels).toHaveLength(1);
});

it.each(ASKING)("on pi, %s of a Question Cards that knows no `body` asks all the same; the words beside the call stay in the chat", async (name) => {
  const { heard, entries } = await asking([{ name, args: { title: "Go?", questions: [{ question: "Go?" }] } }], "Over to you.", true, "Which?", "Sea is cheaper.", true);
  expect(heard).toHaveLength(1);
  expect(cards()).toHaveLength(1);
  expect(cards()[0]).toMatch(/\nasks: true\n[^]*\n---\n\nOver to you\.\n$/);
  expect(entries).toContain("Sea is cheaper.");
  expect(entries).not.toContain('"isError":true');
});

it("on pi, a card keeps the words cx asked with where the seller writes on before cx ends its turn", async () => {
  const pi = await session();
  try {
    const one = join(inbox, "one.md");
    faux.setResponses([
      () => { void pi.steer("it is done"); return fauxAssistantMessage([fauxToolCall("ask", { file: one, body: "Sea is cheaper." })], { stopReason: "toolUse" }); },
      fauxAssistantMessage([fauxText("Good.")]),
    ]);
    await pi.prompt("ship the lot");
    await pi.waitForIdle();
    expect(readFileSync(one, "utf8")).toBe(`${ASKED}\nSea is cheaper.\n`);
    expect(cards()).toHaveLength(2);
  } finally {
    pi.dispose();
  }
});

it("on pi, a place cx gives itself stays", async () => {
  const file = join(cwd, "board", "acct-1", "offers", "one.md");
  expect((await asking([{ name: "propose", args: { title: "Go?", place: { file } } }])).heard).toEqual([file]);
});

it("on pi, an ask gets no place without the Inbox, in a helper, or where no person's board is", async () => {
  const one = [{ name: "propose", args: { title: "Go?" } }];
  expect((await asking(one, "Asked.", false)).heard).toEqual([undefined]);
  process.env[CHILD] = "1";
  try { expect((await asking(one)).heard).toEqual([undefined]); } finally { delete process.env[CHILD]; }
  rmSync(join(cwd, "board"), { recursive: true });
  expect((await asking(one)).heard).toEqual([undefined]);
});

it("on pi, a question cx asks and closes with no words is the one card, left as it was asked", async () => {
  const { heard, labels } = await asking([{ name: "propose", args: { title: "Ship?" } }], "");
  expect(cards()).toHaveLength(1);
  expect(readFileSync(heard[0]!, "utf8")).toBe('---\ntitle: "Ship?"\nasks: true\nquestions: {"form":"comchatx.options/1","ask":"'+/"ask":"([^"]+)"/.exec(cards()[0]!)![1]+'"}\n---\n');
  expect(labels).toEqual([]);
});

it("on pi, a run that asks nothing on a card of the Inbox and ends with no words leaves the seller's question as its card, as before", async () => {
  await asking([{ name: "propose", args: { title: "Ship?" } }], "", false);
  expect(cards()).toHaveLength(1);
  expect(cards()[0]).toContain("Which box?");
});

it("on pi, a silent ask from a page of the board leaves one card, with the page noted", async () => {
  await asking([{ name: "propose", args: { title: "Ship?" } }], "", true, 'Which box?\n\n<board from="offers"></board>');
  expect(cards()).toHaveLength(1);
  expect(cards()[0]).toContain('about: {"tab":"offers"}');
});

it("on pi, cx's words are a card of their own where a helper's end was not all that woke it, whatever the other message, or where it gave a helper work as it told of the end", async () => {
  const { pi, ends, asks, tells } = await withHelpers();
  const says = (words: string) => fauxAssistantMessage([fauxText(words)]);
  const ways: readonly (readonly [string, (name: string) => Promise<void>])[] = [
    ["a background job", (name) => ends(name, () => { void tells("background-job")("job", says("Both.")); return says("One."); })],
    ["a message of a kind not known here", (name) => ends(name, () => { void tells("some-plugin")("x", says("Both.")); return says("One."); })],
    ["the job first", (name) => tells("background-job")("job", () => { void ends(name, says("Both.")); return says("One."); })],
    ["the same helper's question", (name) => ends(name, () => { void asks(name, says("Both.")); return says("One."); })],
    ["words to another request's helper", (name) => ends(name, ...calls("helper_message", "Both.", "other"))],
    ["another helper started", (name) => ends(name, ...gives("Both.", `${name}-next`))],
  ];
  try {
    faux.setResponses(gives("On the other.", "other")); await pi.prompt("other?");
    for (const [n, [way, both]] of ways.entries()) {
      faux.setResponses(gives("On it.", `h${n}`)); await pi.prompt(`ask ${n}?`);
      const held = cards().length;
      await both(`h${n}`); await pi.waitForIdle();
      expect(cardAsked(`ask ${n}?`), way).toContain('title: "On it."');
      expect(cards(), way).toHaveLength(held + 1);
    }
    // The other request's helper was written to in between, and is still that request's.
    await ends("other", says("The other is done."));
    expect(cardAsked("other?")).toContain('title: "The other is done."');
  } finally {
    pi.dispose();
  }
});

it("on pi, a helper started where the seller's words were not all that woke cx, or a call that names no run, puts no result on a request's card", async () => {
  const { pi, ends, tells } = await withHelpers();
  const says = (words: string) => fauxAssistantMessage([fauxText(words)]);
  try {
    faux.setResponses([() => { void tells("background-job")("job", ...gives("Started.", "mixed")); return says("One."); }]);
    await pi.prompt("mixed?"); await pi.waitForIdle();
    const held = cards().length;
    await ends("mixed", says("Result."));
    expect(cards()).toHaveLength(held + 1);
    faux.setResponses([fauxAssistantMessage([fauxToolCall("helper_start", { none: true })], { stopReason: "toolUse" }), says("It did not start.")]);
    await pi.prompt("none?");
    await tells("background-job")("job", says("The export is done."));
    expect(cardAsked("none?")).toContain('title: "It did not start."');
  } finally {
    pi.dispose();
  }
});
