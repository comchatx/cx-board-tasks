# Developing cx-board-tasks

## Install

```bash
pi install npm:@comchatx/cx-board-tasks
```


## The folder

The Inbox's folder is `inbox` from 0.8.0, and was `待办` before. The platform moves a board's `待办/` into `inbox/` (the steward's board job), not this package; until it has, a card written there by a package that still names `待办` shows in a tab of that name.
## The page

What the Inbox page does, in what order it draws cards and how it reads and writes them, is in [`docs/page.md`](docs/page.md).

### Cases left as they are

Each is rare, or mends itself at the board's next look, so no code is written for it:

- (a) A write the board answers as refused, though it was carried out: the card keeps 「没有成功，请重试。」 until the board's next look shows it done.
- (b) 撤销 takes back a dismissal another member made too: the page tells a dismissal by the file's mark, not by who made it.
- (c) A read that never answers keeps the count unsaid for as long as the board leaves the ask out.
- (d) A button let go outside the frame is not heard until the next pointer over the page with none down.
- (e) A mouse resting on the list holds a card that would come above the drawn ones, until it leaves the list.
- (f) A write by cx between a press's read and its write is written over. A write that checks the file's time first (`write(file, text, { at })`, being built on the platform) closes it, and the read before each press can then go.

The half second after a lift is ended by its own timer alone: the page reads no clock to judge it.

## The answer's card

`extensions/answer-card.ts` leaves each finished answer of cx's own conversation in the Inbox as a card that tells, with no model call:

- It gathers the messages of each low-level run at `agent_end` and decides once at `agent_settled`, when pi will not continue by itself (no retry, compaction retry, queued message or continuation). `agent_end` alone fires before those, and `agent_settled` carries no messages.
- The answer is the text of the last assistant message, where that message stopped as finished (`stopReason` `stop`).
- The card keeps what the seller asked: `asked`, one line of JSON, a list of each message the seller sent in the settle, in order, as the chat shows it, written by the extension and never by cx. The words are pi's `input` event's, before a skill is put in, where the settle had one for each `user` message, else each message's text; the board marker a page's send puts after its words and each quote marker go, and the files its last lines name stand by their names; a message that is a quote alone shows the quoted words. `sent` keeps the messages as they went, the board marker aside, where that is not `asked`: 重试 sends it, and the board's send puts the marker again. A message handled by another extension's `input` or dropped from pi's queue leaves the counts unequal, and then the messages' own text is read. A scheduled run's prompt and a helper's result come as messages of their packages' own, not the seller's, so their cards have none. A message of images alone gives no line.
- The answer's own entry, the session's last entry at `agent_settled` where it is that assistant message (the same time), where its card is within the board's read (5 MiB, the host's) and the answer holds no picture, gets a pi label, `pi.setLabel(entry, "card:inbox/<name>.md")`: the card's path on the person's board, naming no package, so the chat can stand the card's row in the answer's place. Only an answer's card is labelled. A label does not reach the model. On a platform that reads no such label, pi's labels are read as titles of the conversation's own messages; one on an answer is drawn nowhere, and the history reads its target once a page life.
- A run the seller asked in leaves a card every time: its last reply is the card, whatever cx did in the run. A card cx wrote, a question card, a helper's or a scheduled run's card is its own and changes nothing here; a reply that only says a helper is at work leaves its card, and the helper's result leaves its own later. One that ended on a finished reply with no text leaves the question's card: its `asked`, its title what was asked, a message after a message on one line, nothing under it, no label. One that ended with no answer leaves the question's card too, with `ended`, how it ended, which the page says in the chat's own words in the reader's language. `stopped` is a Stop (`agent_settled`'s `aborted`, or a last message `aborted`); `tooLong` is pi giving up on a conversation too long for its model in the run (`session_compact_failed` with reason `overflow`), with `model`, the model's name in pi's registry, else its id; `cut` is a last message stopped at its length; `balanceOff` and `balance` are the platform proxy's own refusals on the balance's road (pi's provider `balance`), by the codes the chat reads in the error text, `balance_off` and its two sentences for a balance that cannot pay; `error` is any other error, a model not served and any refusal on a seller's own key among them. Its words are empty, and it gets no label: the chat keeps its words. The Inbox draws no question line on a card whose title is what was asked. A run the seller stopped while cx waited on a question card, or after cx wrote a card, still leaves this card: written down, not guarded.
- In the process that hosts a helper's sessions, which pi-subagents marks `PI_SUBAGENT_CHILD=1`, it registers nothing, as pi-subagents itself does there.
- The board is the one `CX_PERSON_FACTS` names, else the one person's directory under `board/`, as cx-subagents finds it; with neither, no card.
- The card is named by the cx-board skill's rule, `<YYYYMMDD-HHMMSS>-<slug>.md` in UTC, the slug up to four lowercase ASCII words of the title, 64 bytes at most, or `answer`, `-2` and on for a name taken in the same second. The title is the answer's first heading, else its first line with words, as plain words: leading heading, quote and list marks, `**`, `__`, `~~`, backticks and a single `*` pair go, and a link keeps its words; a line of marks alone gives way to the next. Under it stand the rest of the answer's lines where its first line, as written, is the title letter for letter; else the whole answer as it was, so no mark, link's address, picture or line before the title is lost when the chat stands the card in the answer's place. A title from a heading or bold line is then said twice, in the title and in the words. Nothing of the package's own is said.

What it cannot know, each a reading of the text: whether the seller must answer (`asks`), how urgent it is (`level`), whether the last text is an answer or a note on work under way, and whether a card cx wrote in the run covers the answer. Messages queued while cx works settle once, so they leave one card, the last run's answer. Every settled run that ends with text leaves one, a one-line reply too, and every run the seller asked in that ends with no answer. An answer over 32 KiB is drawn by its title alone, as the board draws any larger file.

## Where a card came from

A card's head names the package that wrote it as `from` (`"@comchatx/cx-featured-offer"`); one with none is cx's own, and so is every card written before a package wrote it. `extensions/sources.ts` holds what this package does with it, with no model call:

- `inbox-sources.json` in the tab holds each source the page draws: package name → `name`, `nameZh` and `mark`, its `comchatx` field's three, or `{ name, pi: true }` for a package with none. Only this package writes it: at each session start on the person's board and the organisation's, and after each settled run on the person's, it adds each package a card names that it does not hold, read from that package's `package.json` in the folder pi installs every package into, beside this one (`<settings directory>/npm/node_modules/<name>`). An entry stays when its package is taken off, so its cards keep their name and mark. A package not installed is not written; the page draws it by its package name and first letter.
- A run that began from a scheduled run is one whose messages hold cx-schedule's message, `customType` `cx-schedule.run`, copied, as the package depends on no other plugin: pi keeps a run's prompt among the messages `agent_end` gives, and a follow-up delivered into a run under way joins that run. Its answer's card says `from: "@comchatx/cx-schedule"`, and so does each card the run wrote, where its head has no `from`: a card in the person's or the organisation's Inbox folder that was not there when the run began (the folder is listed at the run's first `agent_start`) and that the run wrote by `write` naming its path, or by any shell command, since a shell may write `inbox/<card>.md` from inside the board with no board path to read. A card that stood before the run keeps its source, whether the run read it, edited it or wrote it over. Where the run used a shell, a card another writer put in the folder in those same seconds is taken as the run's: written down, not guarded. A card the run's shell renamed, or moved from the person's Inbox into the organisation's, counts as new and is taken as the run's; a card written in a folder below the Inbox is not seen. A scheduled check does neither in ordinary use, and what is lost is one card under the wrong source in the filter: written down, not guarded. A scheduled run whose prompt names a helper is the helper's, not cx's, and its card says what the helper's package wrote.
- A seller's message queued into a scheduled run under way settles with it: the run's one answer card then says cx-schedule. Not measured.
- The move carries a moved card's source to the organisation's file: the person's entry where the organisation's has none.
- A helper's card written mid-session is drawn by its package name until the run that woke cx for it settles and the file is brought up to it.

## The move

The same extension registers `move <file>`, the command the Inbox's move key calls on the presser's pi (`comchatx.board.commands`). `file` is the card's path in `inbox/` as the page lists it; a path out of the tab, a file that is not `.md`, or one that is not there is refused with pi's words, and nothing moves. The organisation's board is the second line of `CX_PERSON_FACTS`, which the computer writes for a member of an organisation ("They are a member of an organization, … its directory is …/."); with none, the command is refused. The card is written to the organisation board's `inbox/` under its own name, `-2` and on where that name is taken, with `addedBy` the person's id (the last part of their board's directory) and no `written`: written whole beside the tab, then linked in by a link that fails where the name exists, so a name another member's move took a moment before goes to the next number. The person's card is removed only after that link stands. The head is read as the page reads it, a byte-order mark before it allowed. That `file` stays in the tab is checked on the path's text, not through links on the disk. A helper's process registers it too; nothing calls it there.
