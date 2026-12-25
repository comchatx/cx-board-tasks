import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DefaultResourceLoader, SettingsManager } from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it } from "vitest";
import { filled, PAGES } from "../scripts/fill-card.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { pi: unknown; files: unknown; comchatx: { parts: Record<string, string>; skills: Record<string, unknown>; prompts: Record<string, { zh: string }> } };
const scratches: string[] = [];
afterEach(() => { for (const scratch of scratches.splice(0)) rmSync(scratch, { recursive: true, force: true }); });

const walk = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(join(directory, entry.name)) : [join(directory, entry.name)]));

it("the pinned pi lists the package's skills and templates and loads its extension as its manifest names them, with nothing it could not read", async () => {
  const home = mkdtempSync(join(tmpdir(), "pi-package-"));
  scratches.push(home);
  const agentDir = join(home, "agent");
  const cwd = join(home, "project");
  for (const directory of [agentDir, cwd]) mkdirSync(directory);
  writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ defaultProjectTrust: "always", packages: [ROOT] }));
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager: SettingsManager.create(cwd, agentDir) });
  await loader.reload();
  const { skills, diagnostics } = loader.getSkills();
  expect(diagnostics).toEqual([]);
  expect(manifest.pi).toEqual({ skills: ["./skills"], extensions: ["./extensions/answer-card.ts"], prompts: ["./prompts"] });
  // The extension that leaves each finished answer's card loads from the installed package, with nothing it could not read.
  const { extensions, errors } = loader.getExtensions();
  expect([extensions.map((one) => relative(ROOT, one.path)), errors]).toEqual([["extensions/answer-card.ts"], []]);
  // The Plugins page names a package's skills from its `comchatx` field alone.
  expect(skills.map((skill) => skill.name).sort()).toEqual(Object.keys(manifest.comchatx.skills).sort());
  for (const skill of skills) expect(skill.description.trim(), skill.name).not.toBe("");
  // The description as pi holds it at every turn: its last sentence names the file that says how a card is written.
  expect(skills[0]!.description.endsWith(" with no copy of its words. How a card is written is in this file, and nowhere else in your prompt.")).toBe(true);
  // Try it puts a template's description in the box, in Chinese from the `comchatx` field: it is the template's own sentence, which `/<name>` sends.
  const { prompts, diagnostics: unread } = loader.getPrompts();
  expect(unread).toEqual([]);
  expect(prompts.map((prompt) => prompt.name).sort()).toEqual(Object.keys(manifest.comchatx.prompts).sort());
  for (const prompt of prompts) {
    expect(prompt.content.trim(), prompt.name).toBe(`${prompt.description} $@`);
    expect(manifest.comchatx.prompts[prompt.name]?.zh, prompt.name).toMatch(/[一-鿿]/);
  }
});

it("ships its skills, its extension, its page, its templates, its README in English and in Chinese and its license, and nothing else", () => {
  // npm 12 keys its answer by the package's name; earlier ones answer a list.
  const answer = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: ROOT, encoding: "utf8" })) as { files: { path: string }[] }[] | Record<string, { files: { path: string }[] }>;
  const packed = Array.isArray(answer) ? answer : Object.values(answer);
  const shipped = [...walk(join(ROOT, "skills")), ...walk(join(ROOT, "extensions")), ...walk(join(ROOT, "page")), ...walk(join(ROOT, "prompts"))].map((path) => relative(ROOT, path));
  expect(packed[0]!.files.map((file) => file.path).sort()).toEqual(["LICENSE", "README.md", "README.zh-CN.md", "package.json", ...shipped].sort());
  expect(manifest.files).toEqual(["skills", "extensions", "page", "prompts", "README.zh-CN.md"]);
});

it("names cx-board in builds as required, with the signed sentence why, so the Plugins page installs the board with the Inbox", () => {
  expect((manifest.comchatx as Record<string, unknown>)["builds"]).toEqual([{ on: "@comchatx/cx-board", need: "required", why: { en: "Shows your Inbox beside the chat.", zh: "用于在对话旁显示收件箱。" } }]);
});

it("the card's name, its lines and the skill's row are the ones signed on 2026-11-11", () => {
  const read = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { description: unknown; comchatx: { name?: unknown; about?: unknown; skills: Record<string, { zh: unknown; en: unknown }> } };
  expect([read.comchatx.name, read.description, read.comchatx.about, read.comchatx.skills["cx-board-tasks"]!.zh, read.comchatx.skills["cx-board-tasks"]!.en]).toEqual(["Board Inbox", "Puts what cx found and what needs your answer in your Inbox.", "cx 的发现和要你决定的事放进收件箱，在那里直接回答。", "告诉 cx 收件箱写什么、你的回答如何传回。", "Tells cx what goes in your Inbox and how your answers come back."]);
  expect((read.comchatx as Record<string, unknown>)["nameZh"]).toBe("看板收件箱");
});

it("declares its page for the module's tab, inbox, named 收件箱 / Inbox, a file it ships", () => {
  const board = (manifest.comchatx as Record<string, unknown>)["board"] as { tab: string; page: string; name: unknown };
  expect(board).toEqual({ tab: "inbox", page: "page/inbox.html", name: { zh: "收件箱", en: "Inbox" }, commands: ["move"] });
  // The address part of the tab, read from the manifest: lowercase letters, digits and hyphens alone, in no interface language.
  expect(board.tab).toMatch(/^[a-z0-9-]+$/);
  expect(readFileSync(join(ROOT, board.page), "utf8")).toContain("window.cxBoard");
});

it("opens each README with its signed first paragraph", () => {
  expect(readFileSync(join(ROOT, "README.md"), "utf8").split("\n")[0]).toBe("What cx found or changed waits in your Inbox on the board for you to mark as done, beside proposals and questions to answer. Each answer goes to cx as you send it.");
  expect(readFileSync(join(ROOT, "README.zh-CN.md"), "utf8").split("\n")[0]).toBe("cx 查到的发现、做过的修改放在看板的「收件箱」里，看过点「完成」；要你同意、选择或填写的也在这里，直接回答，cx 接着做。");
});

it("the Inbox's page and the part other pages place take page/card.js and page/card.css in whole at their marked regions, the one copy of a card", () => {
  const read = (file: string): string => readFileSync(join(ROOT, "page", file), "utf8");
  for (const [page, held] of Object.entries(PAGES)) for (const file of ["card.css", "card.js"]) expect(filled(read(page), file, held(file, read(file))) === read(page), `${page}, ${file}: run node scripts/fill-card.mjs`).toBe(true);
  expect(manifest.comchatx.parts).toEqual({ "cx-board-tasks-card": "page/inbox-card.js" });
});

it("holds in page/card.js every word the card says", () => {
  const card = readFileSync(join(ROOT, "page", "card.js"), "utf8"), words = card.slice(card.indexOf("  const W = {"), card.indexOf("\n  };", card.indexOf("  const W = {")));
  const said = [...new Set([...card.matchAll(/(?<![\w$.])W\.(\w+)/g)].map((one) => one[1]!))];
  expect(said.filter((name) => !new RegExp(`(?<![\\w.])${name}:`).test(words))).toEqual([]);
});
