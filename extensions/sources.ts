import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The Inbox's file of what each source is drawn by, beside the cards: package name → its two names and its mark. */
export const SOURCES = "inbox-sources.json";
/** cx-schedule's package and the type pi records its scheduled run under (its `RUN_TYPE`), copied: the package does not depend on it. */
export const SCHEDULE = "@comchatx/cx-schedule";
export const RUN_TYPE = "cx-schedule.run";

type Source = { readonly name: string; readonly nameZh?: string; readonly mark?: unknown; readonly pi?: true };

/** The head of a card as the Inbox page reads it: one leading byte-order mark allowed, a closing fence with trailing blanks. */
const HEAD = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** The package a card's head names as where it came from; none where it names none, which is cx's own. */
export function fromOf(text: string): string | undefined {
  const head = HEAD.exec(text);
  const line = head === null ? undefined : /^from:[ \t]*(.*?)[ \t]*$/m.exec(head[1]!)?.[1];
  if (line === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === "string" && value !== "" ? value : undefined;
  } catch {
    return line.replace(/^(["'])(.*)\1$/, "$2") || undefined;
  }
}

/** The card's text with `from` first in its head; none where the head already has a `from` line. */
export function withFrom(text: string, from: string): string | undefined {
  const head = HEAD.exec(text);
  if (head !== null && /^from:/m.test(head[1]!)) return undefined;
  const body = text.replace(/^﻿/, "");
  return head === null ? `---\nfrom: ${JSON.stringify(from)}\n---\n${body}` : `---\nfrom: ${JSON.stringify(from)}\n${body.slice(body.indexOf("\n") + 1)}`;
}

/** The card's text with these lines last in its head and these words under what stands there; none where it has no head. */
export function withWords(text: string, lines: string, words: string): string | undefined {
  const found = HEAD.exec(text), head = found?.[1], under = found === null ? "" : [text.slice(found[0].length).replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd(), words].filter((one) => one !== "").join("\n\n");
  return head === undefined ? undefined : `---\n${head}\n${lines}---\n${under === "" ? "" : `\n${under}\n`}`;
}

/** A card that asks, with these lines last in its head; none where it asks nothing or its head says already whose words it came from. */
export const withAsked = (text: string, lines: string): string | undefined => { const head = HEAD.exec(text)?.[1]; return head === undefined || !/^(?:asks:[ \t]*true|questions:)/m.test(head) || /^(?:asked|about):/m.test(head) ? undefined : text.replace(head, () => `${head}\n${lines.trimEnd()}`); };

/** Writes a file whole or not at all. */
export function writeWhole(file: string, text: string): void {
  const part = `${file}.${process.pid}.part`;
  writeFileSync(part, text);
  renameSync(part, file);
}

/** Where pi's install puts every package, side by side (`<settings directory>/npm/node_modules/<name>`): the folder above this package's own. */
const OWN = resolve(fileURLToPath(import.meta.url), "../..");
const OWN_NAME = (JSON.parse(readFileSync(join(OWN, "package.json"), "utf8")) as { name: string }).name;
export const INSTALLED = resolve(OWN, ...OWN_NAME.split("/").map(() => ".."));

/** What a package is drawn by, from its own `package.json`: its `comchatx` names and mark, or its package name and pi's mark where it has no `comchatx` field. */
export function sourceOf(from: string, installed: string = INSTALLED): Source | undefined {
  let manifest: { name?: unknown; comchatx?: { name?: unknown; nameZh?: unknown; mark?: unknown } };
  try { manifest = JSON.parse(readFileSync(join(installed, from, "package.json"), "utf8")) as typeof manifest; } catch { return undefined; }
  if (manifest?.name !== from) return undefined;
  const own = manifest.comchatx;
  if (own === undefined || typeof own.name !== "string") return { name: from, pi: true };
  return { name: own.name, ...(typeof own.nameZh === "string" ? { nameZh: own.nameZh } : {}), ...(own.mark === undefined ? {} : { mark: own.mark }) };
}

/** Every card under a folder, anywhere below it, as the Inbox lists them. */
function cardsUnder(dir: string): string[] {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((one) => (one.isDirectory() ? cardsUnder(join(dir, one.name)) : /\.md$/i.test(one.name) ? [join(dir, one.name)] : []));
}

const keptIn = (file: string): Record<string, Source> => {
  try {
    const kept: unknown = JSON.parse(readFileSync(file, "utf8"));
    return kept !== null && typeof kept === "object" && !Array.isArray(kept) ? (kept as Record<string, Source>) : {};
  } catch {
    return {};
  }
};

/**
 * The Inbox's file of sources, on one board: each package a card names, as that package's own `package.json` says it where it is installed.
 * A plugin taken off the computer keeps the name and mark the file holds on the cards it left; one never held is not written, and the
 * page draws it by its package name. It writes only where something is new.
 */
export function writeSources(board: string, tab: string, installed: string = INSTALLED, also: readonly string[] = []): void {
  const dir = join(board, tab), file = join(dir, SOURCES);
  const kept = keptIn(file);
  const named = new Set(also);
  for (const card of cardsUnder(dir)) {
    try { const from = fromOf(readFileSync(card, "utf8")); if (from !== undefined) named.add(from); } catch { /* a card gone since the list */ }
  }
  // A plugin's name and mark are what the installed one says now; of one no longer installed, what is kept stands.
  const added = [...named].map((from) => [from, sourceOf(from, installed)] as const).filter((one): one is readonly [string, Source] => one[1] !== undefined && JSON.stringify(one[1]) !== JSON.stringify(kept[one[0]]));
  if (added.length === 0) return;
  try { writeWhole(file, `${JSON.stringify({ ...kept, ...Object.fromEntries(added) })}\n`); } catch { /* written at the next start */ }
}

/** A moved card's source carried to the board it went to: the entry the person's file holds, where the other's holds none. */
export function carrySource(person: string, organization: string, tab: string, from: string): void {
  const mine = keptIn(join(person, tab, SOURCES))[from], file = join(organization, tab, SOURCES), theirs = keptIn(file);
  if (mine === undefined || theirs[from] !== undefined) { writeSources(organization, tab); return; }
  try { writeWhole(file, `${JSON.stringify({ ...theirs, [from]: mine })}\n`); } catch { /* written at the next start */ }
}
