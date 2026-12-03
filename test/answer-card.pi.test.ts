import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { createAgentSession, DefaultResourceLoader, type ExtensionAPI, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it } from "vitest";
import { answerCards } from "../extensions/answer-card.js";

// pi itself, in-process, on a scripted model: no vendor is called. Its own events drive the extension, a settle at a time.
let cwd: string;
let inbox: string;
let faux: ReturnType<typeof fauxProvider>;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "answer-card-pi-"));
  inbox = join(cwd, "board", "acct-1", "待办");
  mkdirSync(join(cwd, "board", "acct-1"), { recursive: true });
  faux = fauxProvider();
});
afterEach(() => { rmSync(cwd, { recursive: true, force: true }); });

async function session() {
  const agentDir = join(cwd, ".agent");
  const resourceLoader = new DefaultResourceLoader({ cwd, agentDir, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true, extensionFactories: [(pi: ExtensionAPI) => answerCards(pi)] } as never);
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
