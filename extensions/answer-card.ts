import { linkSync, readdirSync, readFileSync, renameSync, writeFileSync, mkdirSync, statSync, unlinkSync, utimesSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { carrySource, fromOf, RUN_TYPE, SCHEDULE, withAsked, withFrom, withWords, writeSources, writeWhole } from "./sources.js";

/** The Inbox's tab on the person's board, declared in `package.json` (`comchatx.board`). */
export const TAB = "inbox";
/** The environment the computer hands each person's pi, naming that person's board. */
export const PERSON_FACTS = "CX_PERSON_FACTS";
/** pi-subagents' mark of the process that hosts helpers' sessions; pi-subagents itself registers nothing there. */
export const CHILD = "PI_SUBAGENT_CHILD";
/** The most bytes of a card's file name past its time, leaving room under a file system's 255 for its number, its ending and the part's. */
const SLUG_MAX = 64;
/** The most bytes the board reads of a file, the host's (`BOARD_READ_MAX_BYTES`), copied: an answer whose card is longer is read in the chat. */
export const BOARD_READ_MAX = 5 * 1024 * 1024;
const PERSON = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

type Part = { readonly id?: string; readonly type: string; readonly text?: string; readonly name?: string; readonly arguments?: unknown };
type Message = { readonly role: string; readonly content?: string | readonly Part[]; readonly stopReason?: string; readonly customType?: string; readonly toolName?: string; readonly toolCallId?: string; readonly provider?: string; readonly model?: string; readonly errorMessage?: string; readonly timestamp?: number; readonly details?: unknown };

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

/** Words with the blank lines before them and the blanks after them gone; the spaces before the first word stay, as a code line's indent. */
const unblank = (words: string): string => words.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();

const parts = (message: Message): readonly Part[] => (typeof message.content === "string" ? [{ type: "text", text: message.content }] : message.content ?? []);

/** The words of one message, as written. */
const wordsOf = (message: Message): string => unblank(parts(message).filter((one) => one.type === "text").map((one) => one.text ?? "").join(""));

/** The words of each reply a run finished, in order: more than one where a helper's end, or another message of the seller's, came in while cx wrote its answer. */
const finished = (messages: readonly Message[]): readonly string[] => messages.filter((one) => one.role === "assistant" && one.stopReason === "stop").map(wordsOf).filter((one) => one !== "");

/** The answer a run ends with, as cx wrote it: its finished replies, one under the other. None where its last reply did not finish, or no reply had words. */
export function answerOf(messages: readonly Message[]): string | undefined {
  const last = messages.findLast((one) => one.role === "assistant");
  if (last === undefined || last.stopReason !== "stop") return undefined;
  return finished(messages).join("\n\n") || undefined;
}

/** A skill's text as pi puts it in for `/skill:<name>`, with what was written after the command under it. */
const SKILL = /^<skill name="([^"]+)" [^>]*>\n[\s\S]*?\n<\/skill>(\n\n|$)/;
/**
 * The settle's messages with each of the seller's as they sent it: the words pi delivered, a skill's text given back as its command. A
 * prompt's text does not name its command: it is the one input that is no message as it stands, where one message alone is no input.
 */
export function asSent(messages: readonly Message[], inputs: readonly string[] = []): Message[] {
  const wrote = (one: Message): string => parts(one).filter((part) => part.type === "text").map((part) => part.text ?? "").join("").replace(SKILL, (_text, name: string, more: string) => `/skill:${name}${more && " "}`);
  const users = messages.filter((one) => one.role === "user").map(wrote), odd = users.filter((one) => !inputs.includes(one)), spare = inputs.filter((one) => !users.includes(one));
  return messages.map((one) => {
    if (one.role !== "user") return one;
    const words = wrote(one);
    return { ...one, content: odd.length === 1 && spare.length === 1 && words === odd[0] ? spare[0]! : words };
  });
}

/** Only a completion naming work started here can carry on an already answered request. */
function follows(request: readonly Message[], wake: Message): boolean {
  if (wake.customType === HELPER_END) {
    const [run] = runsOf([wake]);
    return run !== undefined && runsOf(request.filter((m) => m.role === "toolResult" && HELPER_TOOLS.has(m.toolName))).includes(run);
  }
  const headline = (wake.details as { headline?: unknown } | undefined)?.headline;
  const id = wake.customType === "background-job" && typeof headline === "string" ? /^(bg\d+) (?:exited|killed|failed)\b/.exec(headline)?.[1]
    : wake.customType === "cx-background.limit" ? /^Background job (bg\d+) /.exec(wordsOf(wake))?.[1] : undefined;
  return id !== undefined && request.some((m) => {
    if (m.role !== "toolResult") return false;
    const details = m.details as { id?: unknown; "comchatx.work"?: { running?: unknown } } | undefined;
    return (m.toolName === "bg_run" && details?.id === id) || (m.toolName === "bash" && details?.["comchatx.work"]?.running === id);
  });
}

/** A letter during a tool call does not end the question. A new wake after the answer does. */
export function requestsOf(messages: readonly Message[]): Message[][] {
  const out: Message[][] = [[]];
  let answered = false;
  for (const one of messages) {
    const request = out.at(-1)!;
    // A mixed batch of helper notices without a seller remains one independent report, not several inferred attributions.
    if (answered && (one.role === "user" || (one.role === "custom" &&
      (request.some((m) => m.role === "user") || scheduledRun(request) || one.customType === RUN_TYPE) && !follows(request, one)))) {
      out.push([]); answered = false;
    }
    answered ||= one.role === "assistant" && (one.stopReason === "stop" || one.stopReason === "aborted");
    out.at(-1)!.push(one);
  }
  return out;
}

/** Whether a run's last reply finished with no words. */
export function emptyAnswer(messages: readonly Message[]): boolean {
  const last = messages.findLast((one) => one.role === "assistant");
  return last?.stopReason === "stop" && parts(last).filter((one) => one.type === "text").every((one) => (one.text ?? "").trim() === "");
}

/** A comment or a known HTML tag in small letters, or code whole, whose tags are words; other words in angle brackets are the answer's own. */
const TAG = /(`+[^`]*`+)|<!--.*?-->|<\/?(?:p|br|hr|div|span|b|strong|i|em|u|sub|sup|ul|ol|li|h[1-6]|a|img|center|font|details|summary|table|thead|tbody|tr|th|td)(?:\s[^<>]*)?\/?>/g;
/**
 * A line's words as the Inbox draws a title, as plain text: its leading heading, quote and list marks, its emphasis and code marks
 * and a link's address dropped, a link kept as its words, and the HTML tags and comments outside code marks; a line of marks alone is empty.
 */
export function plain(line: string): string {
  const words = line
    .replace(TAG, (tag: string, code?: string) => code ?? (tag.startsWith("<br") ? " " : ""))
    .replace(/^[ \t]*(?:(?:#{1,6}|[-*+]|\d+[.)])[ \t]+|>[ \t]*)+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(`+)([^`]*)\1|\*\*|~~|`/g, "$2")
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?![\w*])/g, "$1$2")
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return /^[-*_=#>~\s]*$/.test(words) ? "" : words;
}

/**
 * The card's file: the first line of the answer that holds words is its title, whole, as plain words; where a table or code comes before
 * it, or it begins a numbered list, what the seller asked. The words under it are the answer as cx wrote it, after that line (`parted`). Its head names where it came from
 * where `from` is given, and nothing else of the package's own.
 */
export function cardOf(answer: string, from?: string, asked: Asked = NONE): { readonly title: string; readonly text: string } {
  const card = parted(answer, askedTitle(asked));
  const head = `${from === undefined ? "" : `from: ${JSON.stringify(from)}\n`}${askedHead(asked)}`;
  if (card === undefined) return { title: "", text: head === "" ? `${answer}\n` : `---\n${head}---\n${answer}\n` };
  const words = card.words;
  return { title: card.title, text: `---\n${head}title: ${JSON.stringify(card.title)}\n---\n${words === "" ? "" : `\n${words}\n`}` };
}

/** What the seller asked as a title: each message's words in a line, as a card with no answer is titled. */
const askedTitle = (asked: Asked): string => asked.shown.join(" ").replace(/\s+/g, " ").trim();

/** What the seller asked in a settle, a message at a time: as the chat shows it, and as it was sent, which 重试 sends again, `about` the one board page all of it was sent from, with the card it answered there, `again` the one card answered among it, which 重试 names. */
export type Asked = { readonly shown: readonly string[]; readonly sent: readonly string[]; readonly about?: { readonly tab: string; readonly card?: string }; readonly again?: Asked["about"] };
const NONE: Asked = { shown: [], sent: [] };
/** The card's head lines of what was asked: `sent` only where it is not what is shown, `about` where one page of the board sent it all. */
const askedHead = (asked: Asked): string =>
  asked.shown.length === 0 ? "" : `asked: ${JSON.stringify(asked.shown)}\n${JSON.stringify(asked.sent) === JSON.stringify(asked.shown) ? "" : `sent: ${JSON.stringify(asked.sent)}\n`}${asked.about === undefined ? "" : `about: ${JSON.stringify(asked.about)}\n`}`;

/** How a run ended with no answer, as the chat says it; the Inbox draws the chat's own line for it in the reader's language. */
export type Ended = "stopped" | "error" | "cut" | "tooLong" | "balance" | "balanceOff";

/** The platform's road for a model paid from the seller's balance: pi's provider of such a call. */
export const BALANCE_PROVIDER = "balance";
/** The platform proxy's own sentences for a call the balance cannot cover, which pi keeps in the error text; copied as the chat reads them. */
export const BALANCE_REFUSALS = [
  "in_flight_budget_exhausted: this call would exceed your balance given your calls still in flight",
  "weight_exceeds_budget: this call could cost more than your balance holds",
] as const;

/** The board marker a page's send puts after its words, the host's (`fromBoard`), copied: the chat does not show it, and the board's send puts it again. */
const BOARD_MARK = /\n*<board from="([^"\n]*)"(?: card="([^"\n]*)")?><\/board>\s*$/;
const unnamed = (name: string): string => name.replaceAll("&quot;", "\"").replaceAll("&amp;", "&");
/** The tab of the organisation's board in a marker, the host's. */
const ORGANIZATION_TAB = "@org/";
/** A quote's marker, the host's (`quote.ts`), copied: the chat draws a quote apart from the words. */
const QUOTE_MARK = /<quote\b[^>]*>([\s\S]*?)<\/quote>\s*/g;
/**
 * A file's line, the host's (`quote.ts`), copied: by its path under `/tenant/` as the chat sends it, by its bare name as it sent it before,
 * and the `@name` or `@"name"` that messages sent before those hold. No name holds a slash, so `@team/path` is the seller's words.
 */
const FILE_LINE = /^(?:<file name="(?:\/tenant\/)?(.+)"\/>|@(?:"(.+)"|([^\s/]+)))$/su;

/**
 * A message as the chat shows it: no board or quote marker, and each file its last lines name, after a blank line, by its name; a quote
 * alone, by its words. The files' lines go first, as in the chat: a quote's marker takes the blank line after it, and with it what holds
 * them apart from a command.
 */
export function shownOf(sent: string): string {
  const whole = sent.replace(BOARD_MARK, "").trimEnd(), last = whole.split(/\n\s*\n/).at(-1)!, lines = last.trim().split("\n");
  const files = lines.every((line) => FILE_LINE.test(line)) ? lines.map((line) => { const [, tagged, quoted, bare] = FILE_LINE.exec(line)!; return tagged ?? quoted ?? bare!; }) : [];
  const rest = files.length === 0 ? whole : whole.slice(0, -last.length);
  const words = [rest.replace(QUOTE_MARK, "").trim(), files.join("\n")].filter((one) => one !== "").join("\n\n");
  // A message that is a quote alone shows the quoted words.
  return words === "" ? [...rest.matchAll(QUOTE_MARK)].map((one) => one[1]!.trim()).join("\n\n") : words;
}

/** The questions a card's head holds, each in its own words: none where it asks in a field, or holds no form that reads. */
function questionsIn(head: string): readonly string[] {
  const line = /^questions:[ \t]*(.+)$/m.exec(head)?.[1];
  try {
    let form: unknown = JSON.parse(line ?? "null");
    if (typeof form === "string") form = JSON.parse(form);
    const { title, questions } = (form ?? {}) as { title?: unknown; questions?: readonly { words?: unknown }[] };
    return (questions?.map((one) => one.words) ?? [title]).filter((one) => typeof one === "string");
  } catch { return []; }
}

/**
 * Marks the card a message answers, as cx has the message: the one place that says "answered" of an answer given on the board's list. Three things
 * make it an answer: the board's own tag names the card, the card still asks, and the words hold each of its questions. The card keeps the words as
 * they went; what was picked is not read out of them.
 */
export function markAnswered(message: string, person: string | undefined, organization: string | undefined, at: number): void {
  const mark = BOARD_MARK.exec(message);
  if (mark?.[2] === undefined) return;
  const words = message.slice(0, mark.index).trim(), tab = unnamed(mark[1]!), card = unnamed(mark[2]);
  const shared = tab.startsWith(ORGANIZATION_TAB), board = shared ? organization : person;
  if (board === undefined || (shared ? tab.slice(ORGANIZATION_TAB.length) : tab) !== TAB || words === "") return;
  const dir = resolve(board, TAB), file = resolve(dir, card);
  if (!file.startsWith(dir + sep) || !/\.md$/i.test(file)) return;
  try {
    const text = readFileSync(file, "utf8"), [whole, opens, head, closes] = /^(\uFEFF?---\r?\n)([\s\S]*?)(\r?\n---[ \t]*(?:\r?\n|$))/.exec(text) ?? [];
    if (whole === undefined || head === undefined || !/^(?:asks:[ \t]*["']?true|questions:|kind:[ \t]*"?(?:proposal|choice|input)"?[ \t]*$)/m.test(head) || /^done:[ \t]*\S/m.test(head) || !questionsIn(head).every((one) => words.includes(`${one}\n`))) return;
    // The file's own time stops being the time cx wrote the card.
    const lines = [...(/^written:/m.test(head) ? [] : [`written: ${statSync(file).mtime.toISOString()}`]), "done: answered", `doneAt: ${new Date(at).toISOString()}`, `answer: ${JSON.stringify(words)}`, ...(shared && person !== undefined ? [`by: ${JSON.stringify(basename(resolve(person)))}`] : [])];
    writeWhole(file, `${opens}${head}\n${lines.join("\n")}${closes}${text.slice(whole.length)}`);
  } catch { /* moved or gone: the answer reaches cx all the same */ }
}

/** What the seller asked in a request, a message at a time, in the order cx had them. */
export function askedOf(messages: readonly Message[]): Asked {
  const whole = messages.filter((one) => one.role === "user").map((one) => parts(one).filter((part) => part.type === "text").map((part) => part.text ?? "").join(""));
  const said = whole.map((one) => one.replace(BOARD_MARK, "").trim());
  // A page is named where every message came from it. 重试 sends them as one, which names one card: with answers to two, none is named.
  const marks = whole.map((one) => { const [, tab, card] = BOARD_MARK.exec(one) ?? []; return tab === undefined ? undefined : { tab: unnamed(tab), ...(card === undefined ? {} : { card: unnamed(card) }) }; });
  const only = (some: typeof marks) => (some.every((one) => JSON.stringify(one) === JSON.stringify(some[0])) ? some[0] : undefined), about = only(marks), again = only(marks.filter((one) => one?.card !== undefined));
  const kept = said.map((sent) => ({ sent, shown: shownOf(sent) })).filter((one) => one.shown !== "");
  return { shown: kept.map((one) => one.shown), sent: kept.map((one) => one.sent), ...(about && { about }), ...(again && { again }) };
}

/** How a settled run ended, where it ended with no answer to leave: a Stop, a conversation too long for its model, an answer cut short or an error. */
export function endedOf(messages: readonly Message[], aborted: boolean, tooLong: boolean): Ended | undefined {
  if (aborted) return "stopped";
  if (tooLong) return "tooLong";
  const last = messages.findLast((one) => one.role === "assistant");
  if (last?.stopReason !== "error") return last?.stopReason === "length" ? "cut" : last?.stopReason === "aborted" ? "stopped" : undefined;
  // The platform's own refusal on the balance's road, by its code, as the chat tells it; a seller's own key gives the vendor's words, an error.
  const said = last.errorMessage ?? "";
  if (last.provider !== BALANCE_PROVIDER || said.includes("model_not_served")) return "error";
  return said.includes("balance_off") ? "balanceOff" : BALANCE_REFUSALS.some((one) => said.includes(one)) ? "balance" : "error";
}

/**
 * The card of a run that ended with no answer, or with an empty one: what the seller asked is its title, each message's words in a line,
 * and its head says how the run ended where the chat says so.
 */
export function endedCard(asked: Asked, ended?: Ended, model?: string): { readonly title: string; readonly text: string } {
  const [sent] = asked.sent;
  const fileOnly = asked.sent.length === 1 && sent !== undefined && !sent.includes("\n") && (FILE_LINE.test(sent) || /^\/[^\n]+\.\w+$/u.test(sent));
  const title = fileOnly ? basename(askedTitle(asked)) : askedTitle(asked);
  const how = ended === undefined ? "" : `ended: ${JSON.stringify(ended)}\n${ended === "tooLong" && model !== undefined ? `model: ${JSON.stringify(model)}\n` : ""}`;
  return { title, text: `---\n${askedHead(ended === undefined || asked.again === undefined ? asked : { ...asked, about: asked.again })}${how}title: ${JSON.stringify(title)}\n---\n` };
}

/** A code fence's opening or closing line, its marks and their count. */
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
/** A table's row: a line with a cell bar; the row under a table's head is its marks alone. */
const ROW = /^[ \t]*\|.*\|[ \t]*$/;
const UNDER_HEAD = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
/** A picture, which holds no words for a title, whatever its own text. */
const PICTURE = /!\[[^\]]*\]\([^)]*\)/g;
/**
 * Where a line holds something only the body can draw: a link, a picture, a bracket that may be a reference link, an address the board
 * makes a link of as it stands (a web address, an email, a bare domain), struck words, `_` emphasis, an escape, a character's code, or
 * inline code, which may name a file, by its title too: the board draws a file it lists as a press that opens it.
 */
const DRAWN = /[`[\]<\\@]|:\/\/|~~|(?:^|\W)_\S|&#?\w+;|[\p{L}\p{N}]\.(?:[a-z]{2}|xn--[a-z0-9-]+|biz|com|edu|gov|net|org|pro|web|xxx|aero|asia|coop|info|museum|name|shop|рф)(?![\p{L}\p{N}])/iu;
/**
 * Each line of an answer, by what it is: words, a line of a table or of code (fenced, or set in under a blank line), or none, which
 * holds no words for a title (a blank, a rule, a picture alone).
 */
function kinds(lines: readonly string[]): ("words" | "table" | "code" | "none")[] {
  const out: ("words" | "table" | "code" | "none")[] = [];
  let fence: string | undefined;
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    const mark = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      out.push("code");
      if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = undefined;
      continue;
    }
    if (mark !== undefined) { fence = mark; out.push("code"); continue; }
    const before = out.at(-1);
    if (/^(?: {4}|\t)/.test(line) && line.trim() !== "" && (before === undefined || before === "code" || lines[at - 1]!.trim() === "")) { out.push("code"); continue; }
    const head = line.includes("|") && UNDER_HEAD.test(lines[at + 1] ?? "") && (lines[at + 1] ?? "").includes("-");
    if (head || ROW.test(line) || (before === "table" && line.includes("|"))) { out.push("table"); continue; }
    out.push(plain(line.replace(PICTURE, "")) === "" ? "none" : "words");
  }
  return out;
}

/** A line of a numbered list, not one of a list inside another. */
const NUMBERED = /^ {0,3}\d{1,9}[.)][ \t]+\S/;
/**
 * The answer's title and the words under it. The first line that holds words is the title, whole; where a table or code comes before it, or it is
 * the first of a numbered list, whose title it is not, the title is what the seller asked (`asked`), and the answer stands whole under it. The words under a title begin after its line, and the line
 * stays with them where it holds what only the body can draw (`DRAWN`) or something without words stands above it. None where no line holds words.
 */
function parted(answer: string, asked = ""): { readonly title: string; readonly words: string } | undefined {
  const lines = answer.split(/\r?\n/), kind = kinds(lines), at = kind.indexOf("words");
  const opens = kind.find((one) => one !== "none");
  const listed = opens === "words" && NUMBERED.test(lines[at]!) && lines.some((one, n) => n > at && kind[n] === "words" && NUMBERED.test(one));
  if (opens !== undefined && (opens !== "words" || listed) && asked !== "") return { title: asked, words: unblank(answer) };
  if (at < 0) return undefined;
  const line = lines[at]!, stays = DRAWN.test(line) || lines.slice(0, at).some((one) => one.trim() !== "");
  return { title: plain(line), words: unblank(stays ? answer : lines.slice(at + 1).join("\n")) };
}

/** `YYYYMMDD-HHMMSS` in UTC, as the cx-board skill names a file's time. */
export const stamp = (at: number): string => new Date(at).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
/** A few lowercase words of the title, as the cx-board skill names a file's slug; `answer` where it has none in ASCII. */
export const slugOf = (title: string): string => (title.toLowerCase().match(/[a-z0-9]+/g) ?? []).slice(0, 4).join("-").slice(0, SLUG_MAX).replace(/-+$/, "") || "answer";
/** Whether a card holds its answer whole where the chat would draw it: within the board's read, and no picture the card has no way to hold. */
const holdsWhole = (text: string, last: Message): boolean => Buffer.byteLength(text) <= BOARD_READ_MAX && parts(last).every((one) => one.type !== "image");

/** A name for a new card in the folder, by its time and title, that no card there holds and none of `given` is. */
function freeName(dir: string, title: string, at: number, given: ReadonlySet<string> = new Set()): string {
  mkdirSync(dir, { recursive: true });
  const base = `${stamp(at)}-${slugOf(title)}`;
  const taken = new Set([...readdirSync(dir), ...given]);
  let name = `${base}.md`;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}.md`;
  return name;
}

/** Writes the card under the person's Inbox, by a name no other card holds, whole or not at all. */
export function writeCard(person: string, card: { readonly title: string; readonly text: string }, at: number): string {
  const dir = join(person, TAB);
  const name = freeName(dir, card.title, at);
  const file = join(dir, name);
  const part = join(dir, `.${name}.${process.pid}.part`);
  writeFileSync(part, card.text);
  // The page orders cards by their files' times, and a computer's clock may give two files written together the same one: the later card's is later,
  // by a whole millisecond at least, since a time set here may be kept a little under what was asked.
  const { mtimeMs } = statSync(part);
  if (mtimeMs > latest) latest = mtimeMs; else utimesSync(part, new Date(), new Date(latest = Math.ceil(latest) + 1));
  renameSync(part, file);
  return file;
}
/** The file time of the last card written here. */
let latest = 0;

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
      const moved = moveCard(person, organization, args.trim());
      const from = fromOf(readFileSync(join(organization, moved), "utf8"));
      if (from !== undefined) carrySource(person, organization, TAB, from);
    },
  });
}

/** Whether a run began from cx-schedule's scheduled run: its prompt is that package's message, which pi keeps among the run's own. */
export const scheduledRun = (messages: readonly Message[]): boolean => messages.some((one) => one.role === "custom" && one.customType === RUN_TYPE);

/** The cards each board's Inbox folder holds now, as files. */
export function cardsIn(boards: readonly string[]): Set<string> {
  const files = new Set<string>();
  for (const board of boards) {
    const dir = resolve(board, TAB);
    try { for (const name of readdirSync(dir)) if (/\.md$/i.test(name)) files.add(join(dir, name)); } catch { /* no Inbox folder yet */ }
  }
  return files;
}

/** The card a tool asked the seller on and the asking it holds, as its result says (`details: { ask, file }`), whatever package's tool it is. */
function askedOn(message: Message): { readonly ask: string; readonly file: string } | undefined {
  const details = message.role === "toolResult" ? message.details as { ask?: unknown; file?: unknown } | undefined : undefined;
  return typeof details?.ask === "string" && typeof details.file === "string" ? { ask: details.ask, file: details.file } : undefined;
}

/**
 * Puts the words a run ends with on the last card of the person's Inbox it asked the seller on, with what the seller had asked, and gives
 * that card: what cx says about a question stands under it, and no second card is left. They go under the words cx wrote beside
 * the call; where cx gave the call a `body` of its own, the card keeps that, and the words cx ends with, which mostly say it again, stay in
 * the chat. With no words at all it is the card as it stands, which is then the run's one card. None where nothing was asked since the last message cx was given, as a message queued
 * meanwhile has an answer of its own, and none where the file holds another asking by now.
 */
function wordsOnAsking(messages: readonly Message[], person: string, asked: Asked): { readonly file: string; readonly text: string } | undefined {
  const from = messages.findLastIndex((one) => one.role === "user") + 1, since = messages.slice(from);
  const at = since.findLastIndex((one) => askedOn(one)?.file.startsWith(join(person, TAB) + sep));
  if (at < 0) return undefined;
  const on = askedOn(since[at]!)!;
  const own = since.flatMap(parts).some((one) => one.type === "toolCall" && one.id === since[at]!.toolCallId && typeof (one.arguments as { body?: unknown } | undefined)?.body === "string");
  // A body replaces only the question's own reply, even if empty. Earlier answers and later helper news stay.
  const reply = own ? messages.findIndex((one, i) => i > from + at && one.role === "assistant" && one.stopReason === "stop") : -1;
  const words = finished(messages.filter((_, i) => i !== reply)).join("\n\n");
  try {
    // A question alone, with no word of cx's, has only the page it came from noted; with none it stands as it is.
    const held = readFileSync(on.file, "utf8"), text = words === "" && !own && asked.about === undefined ? held : withWords(held, askedHead(asked), words);
    if (text === undefined || (JSON.parse(/^questions: (.*)$/m.exec(held)![1]!) as { ask?: unknown }).ask !== on.ask) return undefined;
    if (text !== held) writeWhole(on.file, text);
    return { file: on.file, text };
  } catch { return undefined; /* moved or gone since */ }
}

/** An answer's card as it was left, and what it was made of. */
type Left = { readonly file: string; readonly text: string; readonly answer: string; readonly asked: Asked; readonly from?: string | undefined };
/** cx Helpers' own: the message a helper's end reaches cx by, and cx's tools that give a helper work. Each names the helper's run in `details.run`. */
const HELPER_END = "subagent-notify", HELPER_TOOLS: ReadonlySet<string | undefined> = new Set(["helper_start", "helper_message"]);
const runsOf = (messages: readonly Message[]): string[] => messages.map((one) => (one.details as { run?: unknown } | undefined)?.run).filter((one) => typeof one === "string");
/** cx's own words, its tools' results, and the instructions pi puts before a conversation's first prompt or where its tools change. */
const NOT_WAKING: ReadonlySet<string> = new Set(["assistant", "toolResult", "system"]);
/** What set cx to work, whatever its kind: the seller's words, a helper's end or question, any plugin's message. */
const wokeBy = (messages: readonly Message[]): Message[] => messages.filter((one) => !NOT_WAKING.has(one.role));

/**
 * Puts what cx says of a helper's end on the card of the request that started the helper, above the words there: the result is the card's title. None where the card is
 * no longer as it was left, as one the seller has put away is not, or would be longer than the board reads: the words are then a card of their own.
 */
function onFirst(first: Left, more: string): Left | undefined {
  const answer = `${more}\n\n---\n\n${first.answer}`, { text } = cardOf(answer, first.from, first.asked);
  try {
    if (readFileSync(first.file, "utf8") !== first.text || Buffer.byteLength(text) > BOARD_READ_MAX) return undefined;
    writeWhole(first.file, text);
    return { ...first, text, answer };
  } catch { return undefined; /* moved or gone since */ }
}

/** The paths a run's `write` and `edit` calls name, or a tool that asks the seller, and whether it ran a shell. */
function toolsWrote(messages: readonly Message[], cwd: string): { readonly named: Set<string>; readonly shell: boolean } {
  const named = new Set<string>();
  let shell = false;
  for (const message of messages) {
    const asking = askedOn(message);
    if (asking !== undefined) named.add(asking.file);
    if (message.role !== "assistant") continue;
    for (const one of parts(message)) {
      if (one.type !== "toolCall") continue;
      if (one.name === "bash") shell = true;
      const path = (one.name === "write" || one.name === "edit") && typeof one.arguments === "object" && one.arguments !== null ? (one.arguments as Record<string, unknown>)["path"] : undefined;
      if (typeof path === "string") named.add(resolve(cwd, path));
    }
  }
  return { named, shell };
}

/**
 * The cards a run wrote: those in an Inbox folder now that were not there when the run began, where the run wrote them by `write` naming
 * their path or ran a shell at all. A card that stood before the run is not the run's, whatever the run did to it.
 */
export function cardsWritten(messages: readonly Message[], cwd: string, before: ReadonlySet<string>, now: ReadonlySet<string>): string[] {
  const { named, shell } = toolsWrote(messages, cwd);
  return [...now].filter((file) => !before.has(file) && (shell || named.has(file)));
}

/**
 * When a run of cx's own conversation has settled, its finished answer is left in the Inbox as a card that tells. A run that began from a
 * scheduled run says so on its cards: the one it leaves, and each card new in an Inbox since the run began that the run wrote
 * (`cardsWritten`), where cx's words gave none. A card that stood before the run keeps its source, read or edited in it. The board's file of sources is then
 * brought up to the cards, so a source whose first card a helper wrote in the run is drawn by its name.
 */
export function answerCards(pi: ExtensionAPI, options: { readonly now?: () => number } = {}): void {
  if (process.env[CHILD] === "1") return;
  const now = options.now ?? Date.now;
  let run: Message[] = [];
  /** The card of the request that gave each helper's run its work, by the run; none where cx had more before it than that request, where a later request gave the run work too, or where the run is over. */
  const worksFor = new Map<string, Left | undefined>();
  /** The Inbox's cards when the settle began, taken at its first low-level run. */
  let before: Set<string> | undefined;
  /** What the seller sent in the settle, as pi's `input` event gives it, before a skill is put in. */
  let inputs: string[] = [];
  const boards = (cwd: string): string[] => [personDir(cwd), organizationDir()].filter((one): one is string => one !== undefined);
  pi.on("input", (event) => { inputs.push(event.text); });
  // This is when cx has a message: one that waits in pi's queue may yet be taken out of it.
  pi.on("message_start", (event, ctx) => { const one = event.message as Message; if (one.role === "user") markAnswered(parts(one).map((part) => part.text ?? "").join(""), personDir(ctx.cwd), organizationDir(), now()); });
  pi.on("agent_start", (_event, ctx) => { before ??= cardsIn(boards(ctx.cwd)); });
  /** pi's own word in the run that it gave up on a conversation too long for its model. */
  let tooLong = false;
  // Use the same quiet end as Helpers. Keep thinking, usage and every ordinary mention of the word.
  pi.on("message_end", ({ message }) => {
    if (message.role !== "assistant" || message.stopReason !== "stop" || wordsOf(message).trim() !== "NO_REPLY") return;
    return { message: { ...message, content: message.content.filter((part) => part.type !== "text") } };
  });
  pi.on("agent_end", (event) => { run.push(...(event.messages as readonly Message[])); });
  pi.on("session_compact_failed", (event) => { if (event.reason === "overflow" && !event.aborted) tooLong = true; });
  pi.on("agent_settled", (event, ctx) => {
    const requests = requestsOf(asSent(run, inputs)), began = before, long = tooLong;
    run = [];
    before = undefined;
    inputs = [];
    tooLong = false;
    const person = personDir(ctx.cwd);
    if (person === undefined) return;
    // Attribute tool files before writing any answer cards. A shell cannot claim another request's question or named file.
    if (began !== undefined && requests.some(scheduledRun)) {
      const now = cardsIn(boards(ctx.cwd));
      const scheduleOnly = (r: readonly Message[]) => scheduledRun(r) && !r.some(m => m.role === "user");
      const others = toolsWrote(requests.filter(r => !scheduleOnly(r)).flat(), ctx.cwd);
      for (const one of requests.filter(scheduleOnly)) {
        const { named } = toolsWrote(one, ctx.cwd);
        for (const file of cardsWritten(one, ctx.cwd, began, now)) {
          if (others.named.has(file) || (others.shell && !named.has(file))) continue;
          try { const text = withFrom(readFileSync(file, "utf8"), SCHEDULE); if (text !== undefined) writeWhole(file, text); } catch { /* moved or gone since */ }
        }
      }
    }
    for (const [n, one] of requests.entries()) settled(one, n === requests.length - 1 && event.aborted, n === requests.length - 1 && long, began, person, ctx);
    writeSources(person, TAB);
  });
  /** One request's cards: what the seller asked, and what cx finished on it. */
  const settled = (messages: readonly Message[], aborted: boolean, long: boolean, began: ReadonlySet<string> | undefined, person: string, ctx: ExtensionContext): void => {
    const asked = askedOf(messages);
    const ended = endedOf(messages, aborted, long);
    if (ended !== undefined && ended !== "stopped" && asked.shown.length > 0) {
      const last = messages.findLast((one) => one.role === "assistant");
      const model = last?.model === undefined ? undefined : ctx.modelRegistry.find(last.provider ?? "", last.model)?.name || last.model;
      writeCard(person, endedCard(asked, ended, model), now());
    }
    const woke = wokeBy(messages), ends = woke.filter((one) => one.customType === HELPER_END);
    const helped = messages.filter((one) => one.role === "toolResult" && HELPER_TOOLS.has(one.toolName)), sellerWrote = asked.shown.length > 0;
    /** Keeps the runs this settle gave work, for its card where the seller's words alone woke cx; of a run that ended, only that it was. */
    const keep = (card?: Left): void => {
      const request = sellerWrote && woke.every((one) => one.role === "user") ? card : undefined;
      for (const one of new Set(runsOf(helped))) if (sellerWrote || !worksFor.has(one)) worksFor.set(one, worksFor.has(one) ? undefined : request);
      for (const one of runsOf(ends)) worksFor.set(one, undefined);
    };
    if (ended === "stopped") { keep(); return; }
    const from = !sellerWrote && scheduledRun(messages) ? SCHEDULE : undefined;
    const answer = answerOf(messages);
    const onAsking = answer !== undefined || emptyAnswer(messages) ? wordsOnAsking(messages, person, asked) : undefined;
    // An answer with no words leaves the question's card, as the chat leaves the question with nothing under it.
    if (answer === undefined && onAsking === undefined && asked.shown.length > 0 && emptyAnswer(messages)) writeCard(person, endedCard(asked), now());
    let card: Left | undefined;
    if (answer !== undefined) {
      const left = (): Left => { const { title, text } = cardOf(answer, from, asked); return { file: writeCard(person, { title, text }, now()), text, answer, asked, from }; };
      // The one narrow case: a helper's end is all that woke cx, and cx gave no helper work. Anything else is a card of its own.
      const [over] = woke.length === 1 && helped.length === 0 ? runsOf(ends) : [];
      const first = over === undefined ? undefined : worksFor.get(over), added = onAsking === undefined && first !== undefined ? onFirst(first, answer) : undefined;
      card = added ?? (onAsking === undefined ? left() : undefined);
      const { file, text } = onAsking ?? card!;
      // The answer's own entry names its card, so the chat can stand the card in the answer's place: only where the card holds it whole, and no reply more, which the chat shows above it.
      const last = messages.findLast((one) => one.role === "assistant")!;
      const entry = ctx.sessionManager.getBranch().findLast((one) => one.type === "message" && one.message.role === "assistant" && (one.message as Message).timestamp === last.timestamp);
      if (answer === wordsOf(last) && (onAsking === undefined || text.includes(answer)) && holdsWhole(text, last) && entry !== undefined) pi.setLabel(entry.id, `card:${TAB}/${relative(join(person, TAB), file)}`);
      if (added !== undefined) for (const [one, on] of worksFor) if (on === first) worksFor.set(one, added);
    }
    keep(card);
    // A card that asks and that cx wrote itself, by its path, names the page as one a tool asked on does. One of a helper's, new in the same time, is not named by cx's calls.
    const { named } = toolsWrote(messages, ctx.cwd), own = asked.about === undefined ? [] : [...cardsIn([person])].filter((file) => began?.has(file) === false && named.has(file));
    for (const file of own) try { const text = withAsked(readFileSync(file, "utf8"), askedHead(asked)); if (text !== undefined) writeWhole(file, text); } catch { /* moved or gone since */ }
  };
}

/** The tools that ask the seller on a card and take its `place`, cx-ask-user-question's. */
export const ASKING: readonly string[] = ["ask_user_question", "propose", "suggest_plugins"];

/**
 * Where cx asks the seller without a `place`, the card's place is a new file of the person's Inbox; a `place` cx gives stays. pi prepares
 * all the calls of one reply before any writes its card, so a name given to one is kept from the next. An asking on a card of the Inbox
 * without a `body` takes the words cx wrote beside the call.
 */
export function placeAskings(pi: ExtensionAPI, options: { readonly now?: () => number } = {}): void {
  if (process.env[CHILD] === "1") return;
  const given = new Set<string>();
  pi.on("tool_call", (event, ctx) => {
    if (!ASKING.includes(event.toolName)) return;
    const input = event.input as { body?: string; place?: { readonly file: string }; title?: string; questions?: readonly { readonly question: string }[] };
    const person = personDir(ctx.cwd);
    if (person === undefined) return;
    const dir = join(person, TAB);
    if (input.place === undefined) {
      const name = freeName(dir, input.title ?? input.questions?.[0]?.question ?? "", (options.now ?? Date.now)(), given);
      given.add(name);
      input.place = { file: join(dir, name) };
    }
    const reply = ctx.sessionManager.getBranch().findLast((one) => one.type === "message" && one.message.role === "assistant");
    const beside = reply?.type === "message" ? wordsOf(reply.message as Message) : "";
    if (beside !== "" && resolve(ctx.cwd, input.place.file).startsWith(dir + sep)) input.body ??= beside;
  });
}

/** At each session start the file of sources on the person's board, and the organisation's, is brought up to the cards each holds. */
export function sourcesAtStart(pi: ExtensionAPI): void {
  if (process.env[CHILD] === "1") return;
  pi.on("session_start", (_event, ctx) => {
    for (const board of [personDir(ctx.cwd), organizationDir()]) if (board !== undefined) writeSources(board, TAB);
  });
}

export default function (pi: ExtensionAPI): void {
  answerCards(pi);
  placeAskings(pi);
  sourcesAtStart(pi);
  moveCommand(pi);
}
