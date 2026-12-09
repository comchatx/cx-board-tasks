import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { createAgentSession, DefaultResourceLoader, type ExtensionAPI, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it } from "vitest";
import { answerCards, moveCommand, PERSON_FACTS } from "../extensions/answer-card.js";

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

async function session() {
  const agentDir = join(cwd, ".agent");
  const resourceLoader = new DefaultResourceLoader({ cwd, agentDir, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [(pi: ExtensionAPI) => { answerCards(pi); moveCommand(pi); }] } as never);
  await resourceLoader.reload();
  const modelRuntime = await ModelRuntime.create({ authPath: join(agentDir, "auth.json"), modelsPath: join(agentDir, "models.json") });
  modelRuntime.registerNativeProvider(faux.provider);
  await modelRuntime.setRuntimeApiKey(faux.getModel().provider, "stand-in");
  const { session } = await createAgentSession({ cwd, agentDir, model: faux.getModel(), modelRuntime, resourceLoader, tools: ["bash"], sessionManager: SessionManager.inMemory(cwd), settingsManager: SettingsManager.inMemory({ compaction: { enabled: false }, retry: { enabled: false } }) } as never);
  return session;
}
const cards = (): readonly string[] => { try { return readdirSync(inbox).sort().map((name) => readFileSync(join(inbox, name), "utf8")); } catch { return []; } };

it("leaves one card for each answer cx finishes in its own conversation, none where cx carded it itself", async () => {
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
    expect(cards()).toEqual(["---\ntitle: \"Hello.\"\n---\n", "---\ntitle: \"Blue kettle\"\n---\n\n40 are left.\n", "---\ntitle: Mine\n---\n"].sort());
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
