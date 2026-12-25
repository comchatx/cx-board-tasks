import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import { carrySource, fromOf, INSTALLED, SOURCES, sourceOf, withFrom, writeSources } from "../extensions/sources.js";

let root: string, installed: string, board: string, org: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "inbox-sources-"));
  installed = join(root, "npm", "node_modules");
  board = join(root, "board", "acct-1");
  org = join(root, "board", "acct-org");
  mkdirSync(join(board, "inbox"), { recursive: true });
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

const put = (path: string, text: string): void => { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, text); };
const GUARD = "@comchatx/cx-featured-offer", MARK = { on: "glass", draw: [{ d: "M2 2h4", width: 1.9 }] };
const install = (name: string, manifest: Record<string, unknown>): void => put(join(installed, name, "package.json"), JSON.stringify({ name, ...manifest }));
const kept = (dir: string): unknown => JSON.parse(readFileSync(join(dir, "inbox", SOURCES), "utf8"));

it("reads a card's source from its head alone, quoted or not; none is cx's", () => {
  expect(fromOf(`---\ntitle: "A"\nfrom: "${GUARD}"\n---\n`)).toBe(GUARD);
  expect(fromOf(`﻿---\r\nfrom: ${GUARD}\r\n---\r\n`)).toBe(GUARD);
  expect(fromOf("---\ntitle: \"A\"\n---\n\nfrom: \"@x/y\"\n")).toBeUndefined();
  expect(fromOf("from: \"@x/y\"\n")).toBeUndefined();
  expect(fromOf("---\nfrom: \"\"\n---\n")).toBeUndefined();
});

it("puts a source first in a head, gives a card with none a head, and leaves one that names a source", () => {
  expect(withFrom("---\ntitle: \"A\"\n---\nW\n", GUARD)).toBe(`---\nfrom: "${GUARD}"\ntitle: "A"\n---\nW\n`);
  expect(withFrom("W\n", GUARD)).toBe(`---\nfrom: "${GUARD}"\n---\nW\n`);
  expect(withFrom(`---\nfrom: "@x/y"\n---\n`, GUARD)).toBeUndefined();
});

it("finds every package beside this one, where pi's install puts them", () => {
  const own = resolve(fileURLToPath(new URL("..", import.meta.url)));
  expect(INSTALLED).toBe(resolve(own, "..", ".."));
});

it("reads a package's two names and mark from its own manifest; one with no comchatx field is drawn by its package name and pi's mark", () => {
  install(GUARD, { comchatx: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: MARK, about: "x" } });
  install("@example/plain", {});
  put(join(installed, "@example/other", "package.json"), JSON.stringify({ name: "@example/not-it" }));
  expect(sourceOf(GUARD, installed)).toEqual({ name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: MARK });
  expect(sourceOf("@example/plain", installed)).toEqual({ name: "@example/plain", pi: true });
  expect([sourceOf("@example/other", installed), sourceOf("@example/gone", installed)]).toEqual([undefined, undefined]);
});

it("adds each source a card names, anywhere under the Inbox, keeps every entry it holds, and writes nothing where it adds nothing", () => {
  install(GUARD, { comchatx: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: MARK } });
  put(join(board, "inbox", "a.md"), `---\nfrom: "${GUARD}"\n---\n`);
  put(join(board, "inbox", "done", "b.md"), "---\nfrom: \"@example/gone\"\n---\n");
  put(join(board, "inbox", "c.md"), "---\ntitle: \"cx's own\"\n---\n");
  put(join(board, "inbox", SOURCES), `${JSON.stringify({ "@example/taken-off": { name: "Taken Off", nameZh: "已移除的", pi: true } })}\n`);
  writeSources(board, "inbox", installed);
  expect(kept(board)).toEqual({ "@example/taken-off": { name: "Taken Off", nameZh: "已移除的", pi: true }, [GUARD]: { name: "Amazon Buy Box Guard", nameZh: "亚马逊 Buy Box 守护", mark: MARK } });
  const at = statSync(join(board, "inbox", SOURCES)).mtimeMs;
  install("@example/new", { comchatx: { name: "New" } });
  writeSources(board, "inbox", installed);
  expect(statSync(join(board, "inbox", SOURCES)).mtimeMs).toBe(at);
  expect(readdirSync(join(board, "inbox")).sort()).toEqual(["a.md", "c.md", "done", SOURCES]);
  writeSources(join(root, "board", "none"), "inbox", installed);
});

it("takes a plugin's name and mark as the installed one says them now, and keeps the last known of one taken off the computer", () => {
  put(join(board, "inbox", "a.md"), `---\nfrom: "${GUARD}"\ntitle: A\n---\n`);
  install(GUARD, { comchatx: { name: "Old name", mark: MARK } });
  writeSources(board, "inbox", installed);
  install(GUARD, { comchatx: { name: "New name", mark: MARK } });
  writeSources(board, "inbox", installed);
  expect(kept(board)).toMatchObject({ [GUARD]: { name: "New name" } });
  rmSync(join(installed, GUARD), { recursive: true });
  writeSources(board, "inbox", installed);
  expect(kept(board)).toMatchObject({ [GUARD]: { name: "New name" } });
});

it("carries a moved card's source to the organisation's file, keeping what the organisation's holds", () => {
  put(join(board, "inbox", SOURCES), `${JSON.stringify({ [GUARD]: { name: "Guard", pi: true } })}\n`);
  put(join(org, "inbox", SOURCES), `${JSON.stringify({ "@x/y": { name: "Y", pi: true } })}\n`);
  carrySource(board, org, "inbox", GUARD);
  expect(kept(org)).toEqual({ "@x/y": { name: "Y", pi: true }, [GUARD]: { name: "Guard", pi: true } });
  put(join(org, "inbox", SOURCES), `${JSON.stringify({ [GUARD]: { name: "Theirs", pi: true } })}\n`);
  carrySource(board, org, "inbox", GUARD);
  expect(kept(org)).toEqual({ [GUARD]: { name: "Theirs", pi: true } });
});
