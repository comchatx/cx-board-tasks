import { readdirSync, renameSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** The Inbox's tab on the person's board, declared in `package.json` (`comchatx.board`). */
export const TAB = "待办";
/** The environment the computer hands each person's pi, naming that person's board. */
export const PERSON_FACTS = "CX_PERSON_FACTS";
/** pi-subagents' mark of the process that hosts helpers' sessions; pi-subagents itself registers nothing there. */
export const CHILD = "PI_SUBAGENT_CHILD";
/** The question tools of cx-ask-user-question: a run that asked through them asked the seller itself. */
export const ASKING = new Set(["ask_user_question", "propose"]);
const PERSON = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

type Part = { readonly type: string; readonly text?: string; readonly name?: string; readonly arguments?: unknown };
type Message = { readonly role: string; readonly content?: string | readonly Part[]; readonly stopReason?: string };

/** The person's board: the one the computer names (`CX_PERSON_FACTS`), else the one person's directory under `board/`, else none. */
export function personDir(cwd: string, facts: string | undefined = process.env[PERSON_FACTS]): string | undefined {
  const named = facts === undefined ? undefined : /Their board directory is (.+?)\/?\.\s*$/m.exec(facts)?.[1];
  if (named !== undefined && named.trim() !== "") return named.trim();
  let people: string[];
  try {
    people = readdirSync(join(cwd, "board"), { withFileTypes: true }).filter((one) => one.isDirectory()).map((one) => one.name);
  } catch {
    return undefined;
  }
  return people.length === 1 && PERSON.test(people[0]!) ? join(cwd, "board", people[0]!) : undefined;
}

const parts = (message: Message): readonly Part[] => (typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content ?? []);

/**
 * The answer a settled run ends with, as cx wrote it, or none: none where the run did not end on a finished reply, where it ended
 * with no text, or where cx itself carded or asked in it (a tool call naming the Inbox's folder, or one of the question tools).
 */
export function answerOf(messages: readonly Message[]): string | undefined {
  const last = messages.findLast((one) => one.role === "assistant");
  if (last === undefined || last.stopReason !== "stop") return undefined;
  const text = parts(last).filter((one) => one.type === "text").map((one) => one.text ?? "").join("").trim();
  if (text === "") return undefined;
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const one of parts(message)) {
      if (one.type !== "toolCall") continue;
      if (ASKING.has(one.name ?? "") || JSON.stringify(one.arguments ?? {}).includes(TAB)) return undefined;
    }
  }
  return text;
}

/**
 * A line's words as the Inbox draws a title, as plain text: its leading heading, quote and list marks, its emphasis and code marks
 * and a link's address dropped, a link kept as its words; a line of marks alone is empty.
 */
export function plain(line: string): string {
  const words = line
    .replace(/^[ \t]*(?:(?:#{1,6}|[-*+]|\d+[.)])[ \t]+|>[ \t]*)+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|~~|`/g, "")
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?![\w*])/g, "$1$2")
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return /^[-*_=#>~\s]*$/.test(words) ? "" : words;
}

/**
 * The card's file: the answer's first heading is its title, else its first line with words, each as plain words; the rest is its
 * words as cx wrote them, the heading's line taken out as the Inbox takes it out. Nothing of the package's own is said.
 */
export function cardOf(answer: string): { readonly title: string; readonly text: string } {
  const lines = answer.split(/\r?\n/);
  const heading = lines.findIndex((one) => /^[ \t]*#{1,6}[ \t]+/.test(one) && plain(one) !== "");
  const at = heading >= 0 ? heading : lines.findIndex((one) => plain(one) !== "");
  if (at < 0) return { title: "", text: `${answer}\n` };
  const title = plain(lines[at]!);
  const rest = heading >= 0 ? [...lines.slice(0, at), ...lines.slice(lines[at - 1]?.trim() === "" && lines[at + 1]?.trim() === "" ? at + 2 : at + 1)] : lines.slice(at + 1);
  const words = rest.join("\n").trim();
  return { title, text: `---\ntitle: ${JSON.stringify(title)}\n---\n${words === "" ? "" : `\n${words}\n`}` };
}

/** `YYYYMMDD-HHMMSS` in UTC, as the cx-board skill names a file's time. */
export const stamp = (at: number): string => new Date(at).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
/** A few lowercase words of the title, as the cx-board skill names a file's slug; `answer` where it has none in ASCII. */
export const slugOf = (title: string): string => (title.toLowerCase().match(/[a-z0-9]+/g) ?? []).slice(0, 4).join("-") || "answer";

/** Writes the card under the person's Inbox, by a name no other card holds, whole or not at all. */
export function writeCard(person: string, answer: string, at: number): string {
  const card = cardOf(answer);
  const dir = join(person, TAB);
  mkdirSync(dir, { recursive: true });
  const base = `${stamp(at)}-${slugOf(card.title)}`;
  const taken = new Set(readdirSync(dir));
  let name = `${base}.md`;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}.md`;
  const file = join(dir, name);
  const part = join(dir, `.${name}.${process.pid}.part`);
  writeFileSync(part, card.text);
  renameSync(part, file);
  return file;
}

/** When a run of cx's own conversation has settled, its finished answer is left in the Inbox as a card that tells. */
export function answerCards(pi: ExtensionAPI, options: { readonly now?: () => number } = {}): void {
  if (process.env[CHILD] === "1") return;
  const now = options.now ?? Date.now;
  let run: Message[] = [];
  pi.on("agent_end", (event) => { run.push(...(event.messages as readonly Message[])); });
  pi.on("agent_settled", (event, ctx) => {
    const messages = run;
    run = [];
    if (event.aborted) return;
    const answer = answerOf(messages);
    const person = answer === undefined ? undefined : personDir(ctx.cwd);
    if (answer !== undefined && person !== undefined) writeCard(person, answer, now());
  });
}

export default function (pi: ExtensionAPI): void {
  answerCards(pi);
}
