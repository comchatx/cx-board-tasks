import { linkSync, readdirSync, readFileSync, renameSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** The Inbox's tab on the person's board, declared in `package.json` (`comchatx.board`). */
export const TAB = "inbox";
/** The environment the computer hands each person's pi, naming that person's board. */
export const PERSON_FACTS = "CX_PERSON_FACTS";
/** pi-subagents' mark of the process that hosts helpers' sessions; pi-subagents itself registers nothing there. */
export const CHILD = "PI_SUBAGENT_CHILD";
/** The question tools of cx-ask-user-question: a run that asked through them asked the seller itself. */
export const ASKING = new Set(["ask_user_question", "propose"]);
/** cx-subagents' tool, its `SUBAGENT_TOOL`, copied as ASKING's names are: the package does not depend on cx-subagents. */
export const HAND_OUT_TOOL = "subagent";
/** A tool call's arguments that name the Inbox's folder on a board, `board/<board id>/<tab>` as a path's parts, not the word alone. */
const NAMES_TAB = new RegExp(`(?:^|[^\\w-])board/[^/\\s"'\\\\]+/${TAB}(?=[/\\s"'\\\\]|$)`);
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

/** The organisation's board, for a member of one: the line of its own the computer adds after the person's (`CX_PERSON_FACTS`), else none. */
export function organizationDir(facts: string | undefined = process.env[PERSON_FACTS]): string | undefined {
  const named = facts === undefined ? undefined : /^They are a member of an organization\b.*\bits directory is (.+?)\/?\.\s*$/m.exec(facts)?.[1];
  return named === undefined || named.trim() === "" ? undefined : named.trim();
}

/** A `subagent` call that names an `action` manages a helper; one with none starts one. */
const startsNothing = (input: unknown): boolean => typeof input === "object" && input !== null && typeof (input as Record<string, unknown>)["action"] === "string";

const parts = (message: Message): readonly Part[] => (typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content ?? []);

/**
 * The answer a settled run ends with, as cx wrote it, or none: none where the run did not end on a finished reply, where it ended
 * with no text, where cx itself carded or asked in it (a tool call naming the Inbox's folder on a board, or one of the question tools), or
 * where it started a helper and replied in one paragraph on one line, which leaves nothing under the card's title: code cannot tell such
 * a reply from a holding line, and the helper's result wakes cx for a turn whose answer is the card.
 */
export function answerOf(messages: readonly Message[]): string | undefined {
  const last = messages.findLast((one) => one.role === "assistant");
  if (last === undefined || last.stopReason !== "stop") return undefined;
  const text = parts(last).filter((one) => one.type === "text").map((one) => one.text ?? "").join("").trim();
  if (text === "") return undefined;
  let handedOn = false;
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const one of parts(message)) {
      if (one.type !== "toolCall") continue;
      if (ASKING.has(one.name ?? "") || NAMES_TAB.test(JSON.stringify(one.arguments ?? {}))) return undefined;
      if (one.name === HAND_OUT_TOOL && !startsNothing(one.arguments)) handedOn = true;
    }
  }
  return handedOn && parted(text)?.words === "" ? undefined : text;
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
  const card = parted(answer);
  if (card === undefined) return { title: "", text: `${answer}\n` };
  return { title: card.title, text: `---\ntitle: ${JSON.stringify(card.title)}\n---\n${card.words === "" ? "" : `\n${card.words}\n`}` };
}

/** The answer's title and the words under it, as `cardOf` writes them; none where no line has words. */
function parted(answer: string): { readonly title: string; readonly words: string } | undefined {
  const lines = answer.split(/\r?\n/);
  const heading = lines.findIndex((one) => /^[ \t]*#{1,6}[ \t]+/.test(one) && plain(one) !== "");
  const at = heading >= 0 ? heading : lines.findIndex((one) => plain(one) !== "");
  if (at < 0) return undefined;
  const title = plain(lines[at]!);
  const rest = heading >= 0 ? [...lines.slice(0, at), ...lines.slice(lines[at - 1]?.trim() === "" && lines[at + 1]?.trim() === "" ? at + 2 : at + 1)] : lines.slice(at + 1);
  const words = rest.join("\n").trim();
  return { title, words };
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

/** The card's text with `addedBy` set to who moved it, and no `written`: on the organisation's board its time is when it came. */
export function addedBy(text: string, person: string): string {
  // The head as the Inbox page reads it: one leading byte-order mark allowed, a closing fence with trailing blanks.
  const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const lines = head === null ? [] : head[1]!.split(/\r?\n/).filter((line) => !/^(addedBy|written):/.test(line));
  const rest = head === null ? text.replace(/^\uFEFF/, "") : text.slice(head[0].length);
  return `---\n${[...lines, `addedBy: ${JSON.stringify(person)}`].join("\n")}\n---\n${rest}`;
}

/**
 * Moves a card of the person's Inbox to the organisation's, whole or not at all. The card is written beside the organisation's Inbox,
 * then linked in under its own name, a link that fails where the name is taken, so the next number is tried at the moment of the write;
 * the person's card is removed only once its copy stands. `file` is its path in the Inbox's tab, as the page lists it; that it stays in
 * the tab is checked on the path's text.
 */
export function moveCard(person: string, organization: string, file: string): string {
  const mine = resolve(person, TAB);
  const from = resolve(mine, file);
  if (!/\.md$/i.test(from) || !from.startsWith(mine + sep)) throw new Error(`Not a card of the Inbox: ${file}`);
  const text = addedBy(readFileSync(from, "utf8"), basename(resolve(person)));
  const dir = join(organization, TAB);
  mkdirSync(dir, { recursive: true });
  const base = basename(from).replace(/\.md$/i, "");
  const part = join(dir, `.${base}.${process.pid}.${Date.now()}.part`);
  writeFileSync(part, text);
  try {
    for (let n = 1; ; n++) {
      const name = n === 1 ? `${base}.md` : `${base}-${n}.md`;
      try {
        linkSync(part, join(dir, name));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
        throw error;
      }
      unlinkSync(from);
      return relative(organization, join(dir, name));
    }
  } finally {
    unlinkSync(part);
  }
}

/** `move <file>`, which the Inbox's move key calls on the presser's own pi: the card goes to the organisation's Inbox. */
export function moveCommand(pi: ExtensionAPI): void {
  pi.registerCommand("move", {
    description: "Moves a card of your Inbox to your organisation's Inbox.",
    handler: async (args, ctx) => {
      const person = personDir(ctx.cwd), organization = organizationDir();
      if (person === undefined || organization === undefined) throw new Error("This session has no organisation's board.");
      moveCard(person, organization, args.trim());
    },
  });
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
  moveCommand(pi);
}
