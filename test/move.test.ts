import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The organisation's Inbox as one member's move saw it before another member's move landed there: a listing taken before the write.
const stale = vi.hoisted(() => ({ dir: undefined as string | undefined }));
vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  const readdir = ((path: string, ...rest: unknown[]) => (path === stale.dir ? [] : (fs.readdirSync as (...all: unknown[]) => unknown)(path, ...rest))) as typeof fs.readdirSync;
  return { ...fs, readdirSync: readdir, default: { ...fs, readdirSync: readdir } };
});
const { moveCard } = await import("../extensions/answer-card.js");

let cwd: string;
beforeEach(() => { cwd = mkdtempSync(join(tmpdir(), "move-")); });
afterEach(() => { stale.dir = undefined; rmSync(cwd, { recursive: true, force: true }); });

it("leaves both cards when two members move cards of one name at once: the name is taken at the write, not from a listing before it", () => {
  const org = join(cwd, "board", "acct-org");
  for (const person of ["acct-ann", "acct-bob"]) {
    mkdirSync(join(cwd, "board", person, "inbox"), { recursive: true });
    writeFileSync(join(cwd, "board", person, "inbox", "race.md"), `---\ntitle: "${person}'s"\n---\n`);
  }
  expect(moveCard(join(cwd, "board", "acct-ann"), org, "race.md")).toBe(join("inbox", "race.md"));
  // Bob's move lists the organisation's Inbox as it was before Ann's card landed.
  stale.dir = join(org, "inbox");
  expect(moveCard(join(cwd, "board", "acct-bob"), org, "race.md")).toBe(join("inbox", "race-2.md"));
  stale.dir = undefined;
  expect(readdirSync(join(org, "inbox")).sort()).toEqual(["race-2.md", "race.md"]);
  expect([readFileSync(join(org, "inbox", "race.md"), "utf8"), readFileSync(join(org, "inbox", "race-2.md"), "utf8")]).toEqual([
    "---\ntitle: \"acct-ann's\"\naddedBy: \"acct-ann\"\n---\n",
    "---\ntitle: \"acct-bob's\"\naddedBy: \"acct-bob\"\n---\n",
  ]);
});

it("reads a card's head as the Inbox page does, a byte-order mark before it, so a question keeps its keys after the move", () => {
  const person = join(cwd, "board", "acct-ann"), org = join(cwd, "board", "acct-org");
  mkdirSync(join(person, "inbox"), { recursive: true });
  const questions = JSON.stringify(JSON.stringify({ form: "comchatx.options/1", questions: [{ words: "Lower the bid?", options: [{ name: "Yes" }, { name: "No" }] }] }));
  writeFileSync(join(person, "inbox", "q.md"), `﻿---\r\ntitle: Lower the bid?\r\nasks: true\r\nquestions: ${questions}\r\n---  \r\nWords.\r\n`);
  moveCard(person, org, "q.md");
  expect(readFileSync(join(org, "inbox", "q.md"), "utf8")).toBe(`---\ntitle: Lower the bid?\nasks: true\nquestions: ${questions}\naddedBy: "acct-ann"\n---\nWords.\r\n`);
});
