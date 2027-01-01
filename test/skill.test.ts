import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { fromOf } from "../extensions/sources.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const skill = readFileSync(join(ROOT, "skills", "cx-board-tasks", "SKILL.md"), "utf8");

it("tells cx what a card is and where it stands, the keys the base reads for any board's card", () => {
  for (const said of ["the directory `inbox` under the board, which the seller sees named 收件箱 / Inbox", "A card is a Markdown file anywhere under `inbox/`", "`asks: true` makes the card one that asks", "`done: read`, `done: answered` or `done: dismissed`", "`doneAt`", "`answer`", "A card does not hold your turn."]) expect(skill, said).toContain(said);
});

it("tells cx how an answer comes back: the seller's words, then the line naming the card", () => {
  expect(skill).toContain('<board from="inbox" card="restock-blue-kettle.md"></board>');
  expect(skill).toContain("A message sent while you are working waits until your turn ends.");
});

it("gives the page's names as signed", () => {
  expect(skill).toContain("收件箱 / Inbox, 已处理 / Done, 完成 / Mark as done for the tick, 忽略 / Dismiss, 撤销 / Undo.");
});

it("says in the description, which cx holds at every turn, that each answer becomes a card by itself, what a card cx writes is, and that the chat shows the card, not its words", () => {
  const description = /^description: (.*)$/m.exec(skill)?.[1] ?? "";
  expect(description).toBe("The seller\'s Inbox on the board. Each answer you end a turn with becomes a card by itself; a proposal, a question, or something the seller wants kept is a card you write there. The chat shows a card by its title and where it stands, with no copy of its words. How a card is written is in this file, and nowhere else in your prompt.");
  // Nothing in it tells cx to write a card for a finding beside the answer's own.
  expect(description).not.toMatch(/finding|what you found|a change you made/);
  expect(description).not.toContain("Use when you leave the seller something to decide");
  // The Inbox leaves the card of each finished answer itself; the description no longer asks cx to.
  expect(description).not.toContain("your answer to what they asked");
});

it("says, as a fact, that the Inbox itself keeps each answer cx ends a turn with as a card", () => {
  expect(skill).toContain("and your turn does not wait on it. The Inbox itself keeps each answer you end a turn with as a card.\n");
});

it("says where the seller reads, that cx's steps are the chat's, and that a question can be a card the turn does not wait on", () => {
  expect(skill).toContain("The seller reads each card on its own, later, without the chat beside it");
  expect(skill).toContain("What you do on the way, your steps, is the chat's and not a card. A question for the seller can be a card: the seller answers it when they come to the Inbox, and your turn does not wait on it.");
  expect(skill).not.toContain("question box");
});

it("states facts and no procedure: no step tells cx when to write a card, and nothing of 0.2's places and Send to cx is left", () => {
  for (const gone of ["交给 cx", "Send to cx", "you should", "always ", "must ", "`choice` or an `input` entry"]) expect(skill, gone).not.toContain(gone);
});

it("says in what order the cards stand, as the page draws them, and gives no card a place of its own", () => {
  expect(skill).not.toContain("reply: true");
  // The arrangement it gives to begin from is the page's own, its names in Chinese.
  const given = JSON.parse(/```json\n(\{ "views"[\s\S]*?)```/.exec(skill)![1]!) as unknown, page = JSON.parse(/<script type="application\/json">([\s\S]*?)<\/script>/.exec(readFileSync(join(ROOT, "page", "list.html"), "utf8"))![1]!, (_key, value: unknown) => (typeof value === "object" && value !== null && "zh" in value ? value.zh : value)) as unknown;
  expect(given).toEqual(page);
  expect(skill).toContain("write `inbox/arrangement.json`");
  expect(skill).toContain("The seller may dismiss a card that asks, 忽略 / Dismiss.");
});

it("tells cx the Inbox draws a card's words as the chat draws its answers, and as plain paragraphs on a board that cannot", () => {
  expect(skill).toContain("The Inbox draws them as your answers in the chat are drawn: bold, lists, tables, code and links, any HTML in them shown as text, and no image; a link in a card opens its page in a new tab.");
  expect(skill).toContain("On a board that cannot draw them so, they stand as plain paragraphs, the marks of formatting printed as typed");
  expect(skill).toContain("It sells **6 a day** and 40 are left:\n\n- at $24.99");
});

it("tells cx that the Inbox asks for the board when a card that asks lands, and what bounds the ask", () => {
  expect(skill).toContain("When a new card that asks lands, the Inbox asks for the board to be shown: the column opens on the Inbox, waits while the seller is typing where it would cover the chat, and stays shut once the seller has closed what such an ask opened.");
});

it("points to the board's skill for a card's level, says a card without it is routine, and that the seller may change it and the Inbox writes it with the card's time", () => {
  expect(skill).toContain("`level` says how urgent the card is, as the `cx-board` skill says: the Inbox marks each card by it, a card without it is 常规 / Routine, and the seller may change it.");
  expect(skill).toContain("- `level`, where the seller changed it;\n- `written`, the time the card had before the Inbox first wrote it, so it keeps its place and its time;");
});

it("tells cx how a card asks with options, in the platform's forms, and how its answer is kept and comes back", () => {
  for (const said of ["`questions` makes the card one that asks with options", "`comchatx.options/1`", "`comchatx.confirm/1`", '"several": true', '"own": false', "跳过 / Skip; a card with every question skipped is dismissed and nothing comes to you.", "`answers`, on a card that asks with options", "未作答 / Not answered"]) expect(skill, said).toContain(said);
});

it("says the arrangement is kept in arrangement.json, the cards opened in inbox-opened.json and the sources' names in inbox-sources.json, none of them a card", () => {
  expect(skill).toContain("How the cards are arranged is kept in `inbox/arrangement.json`, yours to write; which cards the seller has opened in `inbox/inbox-opened.json`: a card you write again shows as unread again, and the name and mark of each plugin a card's `from` names in `inbox/inbox-sources.json`. None is a card; but for `arrangement.json`, leave them as they are.");
});

it("shows, as its first card that asks, one only words answer, and a yes or no as a confirm card whose title is not its question", () => {
  const cards = [...skill.matchAll(/```markdown\n([\s\S]*?)```/g)].map((one) => one[1]!);
  expect(cards.map((one) => /"form":"([^"]+)"/.exec(one)?.[1])).toEqual([undefined, "comchatx.options/1", "comchatx.confirm/1"]);
  expect(cards[0]).toContain("title: What did you pay for each blue kettle in the last order?\nasks: true\n---\n");
  expect(/^title: (.*)$/m.exec(cards[2]!)![1]).not.toBe(JSON.parse(/^questions: (.*)$/m.exec(cards[2]!)![1]!).title);
  expect(skill).toContain("Its title and its question, the form's `title`, are not the same sentence: the card drawn whole prints both.");
});

it("asks for one sentence where a card asks one question: its title is that question's words, as the example's are", () => {
  expect(skill).toContain("A card with one question asks it in one sentence: its `title` is that question's `words`, word for word");
  expect(skill).toContain('title: Which supplier for the blue kettle?\nasks: true\nquestions: {"form":"comchatx.options/1","questions":[{"words":"Which supplier for the blue kettle?",');
});

it("says what a card's `from` is, in the form the Inbox reads it, and that a card without it is cx's", () => {
  const line = /`(from: "[^"`]+")`/.exec(skill)?.[1];
  expect(line).toBe('from: "@comchatx/cx-featured-offer"');
  expect(fromOf(`---\n${line}\ntitle: A card\n---\nWords.\n`)).toBe("@comchatx/cx-featured-offer");
  expect(skill).toContain("the Inbox shows the card as that plugin's, with its name and mark. A card without it is yours.");
});

it("says how a file cx made opens from a card, and that a name in the title opens nothing", () => {
  expect(skill).toContain("Where the board draws them so, a file it lists in a tab opens at a press on its name in the card's words, written whole in inline code");
  expect(skill).toContain("The title is drawn as plain words, so a name there opens nothing.");
});

it("says that what cx asks is a card of the Inbox by itself and where cx's words stand, and does not tell cx to name a place", () => {
  expect(skill).toContain("A question asked with `ask_user_question`, `propose` or `suggest_plugins` goes to the Inbox by itself where it names no other `place`");
  expect(skill).toContain("stand on its card in the Inbox, under the question, and leave no second card");
  expect(skill).not.toContain("give its `place`");
});
