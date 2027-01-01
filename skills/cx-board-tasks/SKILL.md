---
name: cx-board-tasks
description: The seller's Inbox on the board. Each answer you end a turn with becomes a card by itself; a proposal, a question, or something the seller wants kept is a card you write there. The chat shows a card by its title and where it stands, with no copy of its words. How a card is written is in this file, and nowhere else in your prompt.
---

The Inbox is a tab of the board the `cx-board` skill describes: the directory `inbox` under the board, which the seller sees named 收件箱 / Inbox.

## Where the seller reads

The seller reads each card on its own, later, without the chat beside it, so a card holds all they need of it. In the chat they see the card's row, its title and where it stands, and press it to read the card. What you do on the way, your steps, is the chat's and not a card. A question for the seller can be a card: the seller answers it when they come to the Inbox, and your turn does not wait on it. The Inbox itself keeps each answer you end a turn with as a card.

A question asked with `ask_user_question`, `propose` or `suggest_plugins` goes to the Inbox by itself where it names no other `place`: its `body`, or without one the words you end that turn with, stand on its card in the Inbox, under the question, and leave no second card. The three tools are the plugin Question Cards'; where it is not installed, none is there, and a question is a card you write.

## A card

A card is a Markdown file anywhere under `inbox/`, named as the `cx-board` skill says. It opens with front matter, then your words for the seller. The Inbox draws them as your answers in the chat are drawn: bold, lists, tables, code and links, any HTML in them shown as text, and no image; a link in a card opens its page in a new tab. Where the board draws them so, a file it lists in a tab opens at a press on its name in the card's words, written whole in inline code, as `报表/七月销量.xlsx`; the seller downloads it on the tab it opens. The title is drawn as plain words, so a name there opens nothing. On a board that cannot draw them so, they stand as plain paragraphs, the marks of formatting printed as typed:

```markdown
---
title: What did you pay for each blue kettle in the last order?
asks: true
---

The margin stands on that number, and **no file here holds it**:

- the order of 500 units has no invoice in the folder
- the sheet of costs stops a month before it
```

- `title` is the one line the seller reads first. Without it, the card's first heading is its title.
- `asks: true` makes the card one that asks: the seller answers it in a field on the card, in their own words. A card without it tells, and the seller ticks it 完成 / Mark as done.
- The seller may dismiss a card that asks, 忽略 / Dismiss.
- `level` says how urgent the card is, as the `cx-board` skill says: the Inbox marks each card by it, a card without it is 常规 / Routine, and the seller may change it.
- `from` names the plugin that wrote the card, by its package name, as `from: "@comchatx/cx-featured-offer"`: the Inbox shows the card as that plugin's, with its name and mark. A card without it is yours.
- `group` names what the card belongs to, in one or two words: 分栏 / Columns can group by it.
- `later` is the seller's: the day they put the card off to, as `later: 2027-01-04`, or `later: someday`. Until that day the Inbox keeps the card apart, under 已延后 / Put off, neither unread nor counted; on that day it stands with the others again, unread. Write it only when the seller asks for it. A group of your own takes these cards by `"later"`.
- `questions` makes the card one that asks with options, in place of a field: one line of JSON in the form the platform's option card takes, `comchatx.options/1`, one question or several, or `comchatx.confirm/1` for a yes or a no. Under 已处理 / Done an answered card shows its title and, opened, its words, its questions and the seller's answers.

```markdown
---
title: Which supplier for the blue kettle?
asks: true
questions: {"form":"comchatx.options/1","questions":[{"words":"Which supplier for the blue kettle?","options":[{"name":"Yiwu A","line":"$3.10 a unit, 12 days"},{"name":"Ningbo B","line":"$3.40 a unit, 6 days"}]}]}
---

Both can ship 500 by the end of the month.
```

- A card with one question asks it in one sentence: its `title` is that question's `words`, word for word, since the chat's row shows the title and the card on the board the words.
- Each question has `words` and `options`, each option a `name` and, where it helps, a `line` under it. An answer names the options by their names, so the names in one question differ. `"several": true` lets the seller pick more than one; `"own": false` takes away the last row, where the seller writes their own answer. With several questions the seller may skip one, 跳过 / Skip; a card with every question skipped is dismissed and nothing comes to you.
- A `comchatx.confirm/1` card has a `title`, the thing proposed, and may have a `message`, what will happen; the seller answers 是 / Yes or 否 / No. Its title and its question, the form's `title`, are not the same sentence: the card drawn whole prints both.

```markdown
---
title: The blue kettle's price
asks: true
questions: {"form":"comchatx.confirm/1","title":"Lower the price of the blue kettle to $24.99?"}
---

It sells **6 a day** and 40 are left:

- at $24.99, about 7 days of stock
- at $26.99, about 9 days
```

- The Inbox lists the cards in groups, with one open beside them: 未读 / Unread, then 看过没回答 / Read, not answered, then 已读 / Read, the newest first in each, and 已处理 / Done folded away. The seller reads each card on its own, and can turn to the same cards in columns, by `group` or else by the plugin they are from, or one at a time.
- When the seller wants them otherwise, by project, by date, urgent ones first, as a table, write `inbox/arrangement.json`, as the board's skill (`cx-board`) says under “Lists the user arranges by a sentence”, in the seller's language. Beside every key of a card's head, its fields are `title`, `asks`, `level` (1 to 3), `due` (a day, as `due: 2027-01-03` in the head), `written`, `unread`, `done`, `how` (`answered`, `read`, `dismissed`), `doneAt` and `source`, the plugin the card is from. As it stands with no file:

```json
{ "views": [ { "name": "列表", "open": "unread && asks", "groups": [
  { "name": "未读", "filters": "!done && unread", "sort": [{ "property": "written", "direction": "DESC" }] },
  { "name": "看过没回答", "filters": "!done && asks", "brief": true, "sort": [{ "property": "written", "direction": "DESC" }] },
  { "name": "已读", "filters": "!done", "sort": [{ "property": "written", "direction": "DESC" }] },
  { "name": "已处理", "filters": "done && doneAt >= today() - '7d'", "folded": true, "sort": [{ "property": "doneAt", "direction": "DESC" }] }
] },
{ "name": "分栏", "type": "columns", "groups": [
  { "groupBy": { "property": ["group", "source"] }, "filters": "!done", "sort": [{ "property": "asks", "direction": "DESC" }, { "property": "written", "direction": "DESC" }] },
  { "name": "已处理", "filters": "done && doneAt >= today() - '7d'", "folded": true, "sort": [{ "property": "doneAt", "direction": "DESC" }] }
] },
{ "name": "逐条", "type": "one", "groups": [
  { "name": "等你回答", "filters": "!done && asks", "sort": [{ "property": "due", "direction": "ASC" }, { "property": "written", "direction": "DESC" }] },
  { "name": "未读", "filters": "!done && unread", "sort": [{ "property": "written", "direction": "DESC" }] }
] } ] }
```

  `分栏` / Columns and `逐条` / One by one are the two other ways the seller can turn to. Keep them where you change the list, unless the seller wants them gone.

- For up to ten seconds after the press the seller can take an answer back with 撤销 / Undo. Its message comes to you after that, so words the seller types meanwhile may reach you first. Where you are at work or your conversation is closed, it comes once you are free or it is opened again. As it reaches you, its card is marked `done: answered`; until then the card asks still, and you mark no answer yourself.
- A card does not hold your turn. You go on, and the seller answers when they come to it.
- When a new card that asks lands, the Inbox asks for the board to be shown: the column opens on the Inbox, waits while the seller is typing where it would cover the chat, and stays shut once the seller has closed what such an ask opened.

## The page's names

Call the Inbox's parts by the names the seller sees, in the seller's language: 收件箱 / Inbox, 已处理 / Done, 完成 / Mark as done for the tick, 忽略 / Dismiss, 撤销 / Undo.

## Where a card stands

The Inbox writes into the card's own front matter where it stands:

- `done: read`, `done: answered` or `done: dismissed`;
- `doneAt`, when;
- `by`, the id of the person who did it, on a board that says who looks;
- `answer`, the seller's words, on a card answered;
- `level`, where the seller changed it;
- `written`, the time the card had before the Inbox first wrote it, so it keeps its place and its time;
- `answers`, on a card that asks with options, what the seller chose, in the platform's form: `{"form":"comchatx.options/1","answers":[...]}`, an answer a question in order, `{"chosen":[names],"own":"their words"}`, or `null` for one skipped; `{"form":"comchatx.confirm/1","confirmed":true}` for a yes or a no.

A question the seller has answered in the chat is finished by the same lines, `done: answered`, `doneAt` and their own words as `answer`. A card with none of these waits for the seller. Nothing in the Inbox is deleted.

A member of an organisation moves a card of their own Inbox to the organisation's with the card's move key. The card leaves their `inbox/` for the organisation board's `inbox/`, under its own name, and its head says who moved it, `addedBy`, with its `written` taken out, so it is dated when it came. A card you write for the organisation goes in the organisation board's `inbox/` from the start. A card done or dismissed is not told to you; it is in the file when you next read it.

How the cards are arranged is kept in `inbox/arrangement.json`, yours to write; which cards the seller has opened in `inbox/inbox-opened.json`: a card you write again shows as unread again, and the name and mark of each plugin a card's `from` names in `inbox/inbox-sources.json`. None is a card; but for `arrangement.json`, leave them as they are.

Files from before 0.3.0, under `inbox/todo/` and `inbox/done/`, are cards too. A `kind` of `proposal`, `choice` or `input` asks, and `finding` or `change` tells.

## The seller's answer

An answer comes to you as a message from the seller: their words, then a last line naming the card by its path in the tab:

```text
Twenty units.

<board from="inbox" card="restock-blue-kettle.md"></board>
```

On a card with options, the words are each question over its answer, 未作答 / Not answered for one skipped; for a yes or a no, the card's question over 是 / Yes or 否 / No.

Read the card's file for what you asked. A message sent while you are working waits until your turn ends.
