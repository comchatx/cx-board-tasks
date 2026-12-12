# Developing cx-board-tasks

## Install

```bash
pi install npm:@comchatx/cx-board-tasks
```


## The folder

The Inbox's folder is `inbox` from 0.8.0, and was `待办` before. The platform moves a board's `待办/` into `inbox/` (the steward's board job), not this package; until it has, a card written there by a package that still names `待办` shows in a tab of that name.
## The page

What the Inbox page does, in what order it draws cards and how it reads and writes them, is in [`docs/page.md`](docs/page.md).

## The answer's card

`extensions/answer-card.ts` leaves each finished answer of cx's own conversation in the Inbox as a card that tells, with no model call:

- It gathers the messages of each low-level run at `agent_end` and decides once at `agent_settled`, when pi will not continue by itself (no retry, compaction retry, queued message or continuation). `agent_end` alone fires before those, and `agent_settled` carries no messages.
- The answer is the text of the last assistant message, where that message stopped as finished (`stopReason` `stop`). An aborted run, one that ended in an error or at its length, and one that ended with no text leave no card.
- A run in which a tool call's arguments name the Inbox's folder on a board, `board/<board id>/inbox` as a path's parts (a `write` or `edit` there, a `bash` command naming it, a question card's `place`), or that called `ask_user_question` or `propose`, leaves no card: cx carded or asked itself. A `bash` that only lists the folder counts too, and then the answer stands in the chat alone. The word inbox elsewhere (a note's name, a search) does not count; nor does a `bash` that changes into the board and names `inbox/` alone, which then leaves its card beside cx's own.
- A run that started a helper (cx-subagents' `subagent` called with no `action`) and whose reply is one paragraph on one line, which leaves nothing under the card's title, leaves no card. Code cannot tell such a reply from a holding line, as 「我会……结果会放到收件箱。」; a real answer of that shape loses its card, and the seller keeps its words in the chat and the helper's result card. A run that started a helper and answered with more keeps its card, and so does one that only looked at, steered or continued a helper (`action` named). The tool's name is written in the extension, as the question tools' are: the package does not depend on cx-subagents.
- In the process that hosts a helper's sessions, which pi-subagents marks `PI_SUBAGENT_CHILD=1`, it registers nothing, as pi-subagents itself does there.
- The board is the one `CX_PERSON_FACTS` names, else the one person's directory under `board/`, as cx-subagents finds it; with neither, no card.
- The card is named by the cx-board skill's rule, `<YYYYMMDD-HHMMSS>-<slug>.md` in UTC, the slug up to four lowercase ASCII words of the title or `answer`, `-2` and on for a name taken in the same second. The title is the answer's first heading, else its first line with words, as plain words: leading heading, quote and list marks, `**`, `__`, `~~`, backticks and a single `*` pair go, and a link keeps its words; a line of marks alone gives way to the next. The rest is the card's words as cx wrote them, a heading's line taken out as the Inbox would take it out. Nothing of the package's own is said.

What it cannot know, each a reading of the text: whether the seller must answer (`asks`), how urgent it is (`level`), whether the last text is an answer or a note on work under way, and whether a card cx wrote in the run covers the answer. Messages queued while cx works settle once, so they leave one card, the last run's answer. Every settled run that ends with text leaves one, a one-line reply too. An answer over 32 KiB is drawn by its title alone, as the board draws any larger file.

## The move

The same extension registers `move <file>`, the command the Inbox's move key calls on the presser's pi (`comchatx.board.commands`). `file` is the card's path in `inbox/` as the page lists it; a path out of the tab, a file that is not `.md`, or one that is not there is refused with pi's words, and nothing moves. The organisation's board is the second line of `CX_PERSON_FACTS`, which the computer writes for a member of an organisation ("They are a member of an organization, … its directory is …/."); with none, the command is refused. The card is written to the organisation board's `inbox/` under its own name, `-2` and on where that name is taken, with `addedBy` the person's id (the last part of their board's directory) and no `written`: written whole beside the tab, then linked in by a link that fails where the name exists, so a name another member's move took a moment before goes to the next number. The person's card is removed only after that link stands. The head is read as the page reads it, a byte-order mark before it allowed. That `file` stays in the tab is checked on the path's text, not through links on the disk. A helper's process registers it too; nothing calls it there.
