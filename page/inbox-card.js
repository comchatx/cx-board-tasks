/*
 * The Inbox's card as a part another plugin's page places by name, and the Inbox draws: `comchatx.parts` hands this file out.
 *
 *   <cx-board-tasks-card tab="inbox" file="<a card's file in that tab>" as="card | whole"></cx-board-tasks-card>
 *
 * In a `<cx-board-list>` it is that list's card, in three sizes: `row`, a line, a question with its choices under it as keys; `brief`, the same on one line; `whole`.
 * There one press answers, and what was settled is one line with 撤销 for ten seconds: until they are over, an answer has not gone to cx.
 *
 * `card` is the card as it stood in the Inbox's first list, `whole` as on its own tab. The board puts this
 * file into the Inbox's own page too, which draws its cards with `window.cxInboxCard`. It draws while the card waits, and the line with 撤销 / Undo after a dismissal; where the page does
 * not reach the tab, or the tab has no such card, nothing. `data-state` says which: `waits`, `undo`, `done`, or none, and `cx-card-change` tells the
 * page when it changes. A press on the title is told by `cx-card-open`: a page that opens the card itself prevents it, else the Inbox opens it. An answer goes to cx as the card's, as from the Inbox; 重试 / Try again sends the words from the
 * page it stands on, with the card they had answered.
 */
(() => {
  "use strict";
  const PART = "cx-board-tasks-card";
  if (window.customElements === undefined || window.customElements.get(PART) !== undefined) return;
  const STYLE = `${PART} { display: block; }
  ${PART} > ul { margin: 0; padding: 0; list-style: none; }
  ${PART} > .t-heard { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .t-menu { position: absolute; z-index: 3; left: calc(var(--space-3) * -1); top: calc(100% + var(--space-2)); display: flex; flex-direction: column; min-width: 10rem; padding: var(--space-2); border: 1px solid var(--float-edge); border-radius: var(--radius); background: var(--raised); box-shadow: var(--float-shadow); }
  .t-menu [role="group"] { display: flex; flex-direction: column; }
  .t-menu button { display: flex; align-items: center; gap: var(--space-3); width: 100%; padding: var(--space-3) var(--space-4); border: none; border-radius: var(--radius-small); background: none; text-align: start; white-space: nowrap; }
  .t-menu button:hover:not(:disabled) { background: var(--float-hover); }
  .t-menu button[aria-checked="true"] { font-weight: var(--weight-strong); }
  .t-menu .t-ticked { flex: none; display: inline-flex; width: 1rem; height: 1rem; }
  .t-menu .t-ticked > svg { width: 1rem; height: 1rem; }
  /* The mark of urgency: three bars, as many in ink as the level, the rest the theme's track. It leads the line under the title, so
     titles keep one left edge and the marks read down a column. No colour is added. */
  .t-meta { display: flex; align-items: center; gap: var(--space-3); min-width: 0; }
  .entry.t-card > .t-meta { margin-top: var(--space-1); }
  .t-level { flex: none; display: inline-flex; align-items: center; justify-content: center; width: var(--space-7); height: var(--space-7); margin: 0 calc(var(--space-2) * -1); padding: 0; border: none; border-radius: var(--radius-small); background: none; color: var(--ink); }
  span.t-level { width: auto; height: auto; margin: 0; }
  .t-bars { display: block; width: 1rem; height: 1rem; }
  .t-bars > rect { fill: var(--line); }
  .t-bars > rect.lit { fill: currentColor; }
  /* The mark's small card is the level's name alone, as the kit's label is drawn: beside its mark, on the mark's own line, where it
     covers the day and no control. */
  .t-card { position: relative; }
  .t-tip { position: absolute; z-index: 2; white-space: nowrap; padding: var(--space-1) var(--space-4); border: 1px solid var(--float-edge); border-radius: var(--radius); background: var(--raised); color: var(--ink); font-size: var(--size-small); line-height: var(--leading-small); box-shadow: var(--float-shadow); pointer-events: none; }
  .entry > .t-tip.t-tip { margin: 0; }
  .t-quiet { flex: none; display: inline-flex; align-items: center; gap: var(--space-2); min-height: var(--space-7); padding: 0; border: none; background: none; color: var(--quiet); font-size: var(--size-small); line-height: var(--leading-small); }
  .t-quiet:hover:not(:disabled) { background: none; color: var(--ink); }
  .t-quiet[hidden] { display: none; }
  .t-head { display: flex; align-items: flex-start; gap: var(--space-4); }
  .t-head > .entry-title { flex: 1 1 auto; min-width: 0; margin: 0; font-weight: var(--weight-strong); overflow-wrap: anywhere; }
  .t-mark { flex: none; display: inline-flex; align-items: center; justify-content: center; width: var(--space-7); height: var(--space-7); margin: calc(var(--space-1) * -1) calc(var(--space-2) * -1) 0 0; padding: 0; border: none; border-radius: var(--radius-round); background: none; color: var(--quiet); }
  .t-mark:hover:not(:disabled) { color: var(--ink); }
  /* A press whose write has not answered within a third of a second: the mark's room holds a ring, still under reduced motion. */
  .t-mark.t-going > svg { visibility: hidden; }
  .t-mark.t-going { position: relative; }
  .t-mark.t-going::after { content: ""; position: absolute; inset: 0; margin: auto; width: 0.875rem; height: 0.875rem; box-sizing: border-box; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: t-turn 0.8s linear infinite; }
  @keyframes t-turn { to { transform: rotate(1turn); } }
  @media (prefers-reduced-motion: reduce) { .t-mark.t-going::after { animation: none; } }
  .t-when { color: var(--quiet); font-size: var(--size-caption); line-height: var(--leading-small); }
  .t-words > p { margin: 0; overflow-wrap: anywhere; }
  .t-words > p + p { margin-top: var(--space-3); }
  .t-words.markdown, .t-past-words.markdown { margin-bottom: 0; }
  .entry.t-card > .t-more { margin-top: 0; }
  .t-card.t-asks > .t-head { padding-right: calc(var(--space-7) - var(--space-2) + var(--space-4)); min-height: calc(var(--space-7) - var(--space-1)); }
  .t-card.t-asks > .t-mark { position: absolute; top: calc(var(--space-4) - var(--space-1)); right: calc(var(--space-5) - var(--space-2)); margin: 0; }
  /* A card that asks with options: the kit's questionnaire, its heading the question in front, clear of the × at the corner. */
  .t-form > .kit-asked > .entry-title { min-height: calc(var(--space-7) - var(--space-1)); padding-right: calc(var(--space-7) - var(--space-2) + var(--space-4)); font-weight: var(--weight-strong); }
  /* A person who shares the board: the round account mark, the line's size, their name on hover. On the organisation's board it marks
     who moved a card there, in the line under its title before its time, and who answered, finished or dismissed one, before the day. */
  .t-who { flex: none; display: inline-grid; place-items: center; width: calc(var(--size-small) + var(--space-3)); height: calc(var(--size-small) + var(--space-3)); border-radius: var(--radius-round); background: var(--ink); color: var(--raised); font-size: var(--size-caption); font-weight: var(--weight-strong); line-height: 1; vertical-align: middle; }
  .t-when > .t-who { margin-inline-end: var(--space-2); }
  .t-meta > .t-who { margin-inline: var(--space-2); }
  /* The move key, on one's own board when one is in an organisation: the organisation's square, as on a task's row, in the key's ink. */
  .t-org { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: var(--radius-small); background: currentColor; font-size: var(--size-caption); font-weight: var(--weight-strong); line-height: 1; }
  .t-org > span { color: var(--raised); }
  .t-form > .kit-asked > .entry-title + .t-meta { margin-top: calc(var(--space-1) - var(--space-4)); }
  .t-gone { display: flex; align-items: baseline; gap: var(--space-4); margin: 0; padding: 0 var(--space-5); color: var(--quiet); font-size: var(--size-small); line-height: var(--leading-small); }
  .t-gone > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .t-fail { margin: 0; color: var(--bad); font-size: var(--size-small); line-height: var(--leading-small); }
  /* A card that waits is one size by its kind, whatever its words: the title in two lines at most, the words cut where the card
     ends with the clamp's own mark, as the title is cut, the acts at the end of the line under the title. A card
     that asks is taller by the chat's box. The title is set as a heading in an answer is and the words as the conversation is, so a
     card reads as cx's answer does in the chat; the spaces are the theme's, a step looser than the kit's card. */
  .entry.t-card { --t-line: calc(var(--size-body) * var(--leading-body)); --t-title: calc(var(--size-lead) * var(--leading-tight));
    --t-box: calc(2.8rem + 2 * var(--space-3) + 2px + var(--size-small) * var(--leading-small) + 2 * var(--space-2) + 2px);
    --t-rest: calc(2 * var(--space-6) + 2px + 2 * var(--t-title) + var(--space-2) + var(--space-7) + var(--space-5));
    display: flex; flex-direction: column; max-height: calc(var(--t-rest) + 3 * var(--t-line)); padding: var(--space-6); }
  .entry.t-card.t-asks { max-height: none; height: calc(var(--t-rest) + 2 * var(--t-line) + var(--space-5) + var(--t-box)); }
  .entry.t-card > * { flex: none; }
  .entry.t-card > * + *:not([hidden]) { margin-top: var(--space-5); }
  .entry.t-card > .t-meta { margin-top: var(--space-2); }
  .entry.t-card > .t-mark, .entry.t-card > .t-tip { margin: 0; } /* drawn over the card, out of its flow */
  .entry.t-card > .t-words { flex: 0 1 auto; min-height: 0; margin-bottom: auto; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; }
  .entry.t-card.t-asks > .t-words { -webkit-line-clamp: 2; line-clamp: 2; } /* whole lines: what the card has over goes under the words */
  /* The preview is the words as one run of text: each block of the Markdown in line after the one before, a heading in the strong
     weight as a run-in head, a table by its first rows. */
  .entry.t-card > .t-words :is(p, h1, h2, h3, h4, h5, h6, ul, ol, li, blockquote) { display: inline; margin: 0; padding: 0; border: none; color: inherit; font-size: inherit; line-height: inherit; }
  .entry.t-card > .t-words > :is(h1, h2, h3, h4, h5, h6) { font-weight: var(--weight-strong); }
  .entry.t-card > .t-words > * + *::before, .entry.t-card > .t-words li + li::before { content: " "; }
  .entry.t-card > .t-words :is(hr, img), .entry.t-card > .t-words > :is(h1, h2, h3, h4, h5, h6):has(+ hr) { display: none; }
  .t-words.entry-body, .t-page-words:not(.markdown-body) { font-size: var(--size-body); line-height: var(--leading-body); }
  .t-words.entry-body p { margin: var(--space-4) 0; }
  .t-words.entry-body > :first-child { margin-top: 0; }
  .t-words.entry-body > :last-child { margin-bottom: 0; }
  /* An answer that outgrows the box's resting size grows it by one line, then scrolls in it; the words give that line up and keep the
     clamp's mark. A line that says the answer was not sent stands close under the box, as a field's error does, and takes the same. */
  .entry.t-card .cx-box textarea { max-height: calc(2.8rem + var(--t-line)); }
  .entry.t-card.t-asks.t-long > .t-words, .entry.t-card.t-asks:has(> .t-fail) > .t-words { -webkit-line-clamp: 1; line-clamp: 1; }
  .entry.t-card > .t-fail:not([hidden]) { margin-top: var(--space-2); }
  /* A card that asks with options is as tall as every card that asks: its title a press as every title is, its options, those that fit, in
     their own frame, its foot with 提交 at the card's foot; each option keeps its line, where the cost of a choice is said. The whole
     form is on the card's tab. As on every card, only one part gives up height: the options; the title keeps each line it takes, and
     the level and the time stand under it. */
  .entry.t-card.t-form > .kit-asked { flex: 1 1 0; min-height: 0; }
  .entry.t-card.t-form > .kit-asked > * { flex: none; }
  .entry.t-card.t-form > .kit-asked > .entry-title { font-size: var(--size-lead); line-height: var(--leading-tight); }
  .entry.t-card.t-form > .kit-asked > .kit-options { flex: 0 1 auto; min-height: 0; overflow: hidden; }
  .entry.t-card.t-form > .kit-asked > .kit-asked-message, .t-page.t-form > .kit-asked > .kit-asked-message { font-size: var(--size-body); line-height: var(--leading-body); }
  .entry.t-card.t-form > .kit-asked > .kit-asked-message { flex: none; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .entry.t-card.t-form > .kit-asked > .kit-asked-foot { flex: none; margin-top: auto; }
  .t-head > .entry-title { font-size: var(--size-lead); line-height: var(--leading-tight); }
  .t-card.t-asks > .t-mark { top: calc(var(--space-6) - var(--space-1)); right: calc(var(--space-6) - var(--space-2)); }
  /* The title is the press that opens the card on a tab of its own, as a file's name in the chat opens the file's: under the pointer a
     shade behind it, as behind every press of the page, and no underline. */
  .t-name { display: block; width: calc(100% + 2 * var(--space-2)); margin: calc(var(--space-1) * -1) calc(var(--space-2) * -1); padding: var(--space-1) var(--space-2); border: none; border-radius: var(--radius); background: none; color: inherit; font: inherit; text-align: start; }
  /* Under the pointer every press the page draws takes the theme's ground for that job (\`--float-hover\`, main's theme.css: "the ground
     under the pointer app-wide on anything a person can press"), the title as its marks; 0.4.1 draws the marks, the level and the two
     picks on --hover, which in the dark theme is another colour than the kit's own presses. A row under 已处理 is one of them. */
  .t-name:hover:not(:disabled), .t-mark:hover:not(:disabled), .t-level:hover:not(:disabled), .t-sortbtn:hover:not(:disabled), .t-sortbtn[aria-expanded="true"], .t-week:hover:not(:disabled), .t-open:hover:not(:disabled) { background: var(--float-hover); }
  .t-name > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
  /* The card's acts stand at its corner in one row, 复制 before the card's own ✓ or ×, as a file's tab ends its row with 复制 and
     下载; the line under the title keeps the level and the time, as signed. The level mark opens the page's own menu, as the two
     presses at its head open theirs. */
  .t-head > .t-acts { flex: none; display: inline-flex; align-items: center; gap: var(--space-2); margin: calc(var(--space-1) * -1) calc(var(--space-2) * -1) 0 0; }
  .t-head > .t-acts > .t-mark { margin: 0; }
  .t-card.t-form > .t-quote { position: absolute; top: calc(var(--space-6) - var(--space-1)); right: calc(var(--space-6) - var(--space-2) + 2 * (var(--space-7) + var(--space-2))); margin: 0; }
  .t-card.t-form > .t-copy { position: absolute; top: calc(var(--space-6) - var(--space-1)); right: calc(var(--space-6) - var(--space-2) + var(--space-7) + var(--space-2)); margin: 0; }
  .t-form > .kit-asked > .entry-title { padding-right: calc(3 * var(--space-7) + 2 * var(--space-2) - var(--space-2) + var(--space-4)); }
  /* On a card that asks with options the move key stands before 引用 and 复制, a key's width further in, and the question makes room. */
  .t-card.t-form > .t-move { position: absolute; top: calc(var(--space-6) - var(--space-1)); right: calc(var(--space-6) - var(--space-2) + 3 * (var(--space-7) + var(--space-2))); margin: 0; }
  .t-card.t-form:not(:has(> .t-quote)) > .t-move { right: calc(var(--space-6) - var(--space-2) + 2 * (var(--space-7) + var(--space-2))); }
  .t-card.t-form:has(> .t-move) > .kit-asked > .entry-title { padding-right: calc(4 * var(--space-7) + 3 * var(--space-2) - var(--space-2) + var(--space-4)); }
  .t-meta { position: relative; }
  .t-levels { min-width: 9rem; }
  /* A card not yet opened carries the board's own dot, the one a tab carries while it holds something not seen, in the
     card's margin beside its title's first line, so titles keep one edge; opening the whole card takes it away. */
  .entry.t-card.t-new::before { content: ""; position: absolute; left: calc((var(--space-6) - var(--space-3)) / 2 - 1px); top: calc(var(--space-6) + var(--t-title) / 2 - var(--space-3) / 2); width: var(--space-3); height: var(--space-3); border-radius: var(--radius-round); background: var(--ink); }
  .t-levels button > .t-bars { flex: none; }
  /* A card on a tab of its own: the whole card, its words as cx's answer is drawn, its acts where the card has them. */
  .t-page { max-width: 44rem; }
  .t-page:focus { outline: none; }
  .t-page-head { display: flex; align-items: flex-start; gap: var(--space-4); }
  /* The whole card's title is the theme's for a page's title (26px), over GitHub's headings in its words (24px and less below the
     first level). */
  .t-page { --t-page-title: var(--size-display); }
  .t-page-title { flex: 1 1 auto; min-width: 0; margin: 0; font-size: var(--t-page-title); font-weight: var(--weight-strong); line-height: var(--leading-tight); overflow-wrap: anywhere; }
  /* The open card's title in two lines at most, with the clamp's ellipsis, as the closed card's: only where its words say it again, so
     a title they do not hold (said once, a heading, what was asked) stands whole. The file keeps the whole title. */
  .t-page-title.t-twice { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .t-page-head > .t-mark { margin: 0 calc(var(--space-2) * -1) 0 0; }
  .t-page.t-form > .t-mark { top: calc((var(--t-page-title) * var(--leading-tight) - var(--space-7)) / 2); right: calc(var(--space-2) * -1); }
  .t-page > .t-meta { margin-top: var(--space-3); }
  .t-page > .t-page-words { margin: var(--space-6) 0 0; }
  .t-page > .t-yours { white-space: pre-line; margin: var(--space-6) 0 0; color: var(--quiet); font-size: var(--size-body); line-height: var(--leading-body); overflow-wrap: anywhere; }
  .t-page > .cx-box { margin-top: var(--space-7); }
  .t-page > .t-fail { margin-top: var(--space-2); }
  .t-page > .t-gone { margin-top: var(--space-6); padding: 0; }
  .t-page.t-form > .kit-asked > .entry-title { font-size: var(--t-page-title); }
  /* The level in colour on its lit bars only, 加急 the theme's warning yellow (\`--warn\`) and 特急 the theme's red; the track, the ground and every word stay as they
     were. One mark, one look, wherever it stands: the card, its menu, the whole card, 已处理. */
  .t-bars.t-l2 > rect.lit { fill: var(--warn); }
  .t-bars.t-l3 > rect.lit { fill: var(--bad); }
  /* What the seller asked, over the card's title, drawn as the chat draws a quoted message over a message: a 3 px bar in the edge's
     colour, the words quiet and small. One line a question on the card in the list, its height added to the card's own; every word on
     the card's own tab and in 已处理 opened. */
  .t-qs { display: flex; flex-direction: column; gap: var(--space-1); margin: 0; padding: 0; list-style: none; }
  .t-q { position: relative; margin: 0; padding: 0 0 0 calc(var(--space-4) + 3px); color: var(--quiet); font-size: var(--size-small); line-height: var(--leading-small); overflow-wrap: anywhere; }
  .t-q::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--edge); }
  .t-hide { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .entry.t-card .t-q { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entry.t-card > .t-qs + :is(.t-head, .kit-asked) { margin-top: var(--space-3); }
  .entry.t-card.t-asked-on { --t-qh: calc(var(--t-qn) * var(--size-small) * var(--leading-small) + (var(--t-qn) - 1) * var(--space-1) + var(--space-3)); max-height: calc(var(--t-rest) + 3 * var(--t-line) + var(--t-qh)); }
  .entry.t-card.t-asks.t-asked-on { max-height: none; height: calc(var(--t-rest) + 2 * var(--t-line) + var(--space-5) + var(--t-box) + var(--t-qh)); }
  /* A card with no answer: what the seller asked is its title, the chat's own line for how the run ended its words, and 重试 at its foot
     where the chat would give it. Its height is its own. An answer cut short is said in the words' colour: it answered, only too long. */
  .entry.t-card.t-ended { height: auto; }
  /* A card with no words to show closed is drawn as one with no answer: its height is its own, the title and the line under it. */
  .entry.t-card.t-bare { height: auto; }
  /* A card that asks for an install. Its rows are the platform's own, lent to \`.t-place\`: no words and no answer box, and the card is as
     tall as its rows. A row's first mark stands on the title's left edge, its press on the card's right one, so the place reaches past both. */
  .entry.t-card.t-asks.t-lent { height: auto; }
  .t-place { margin-inline: calc((var(--space-3) + var(--space-2)) * -1) calc(var(--space-4) * -1); }
  .t-place:focus { outline: none; } /* the keyboard is handed on to the row at once */
  .entry.t-card > .t-place, .entry.t-done > .t-place { margin-block: var(--space-3) calc(var(--space-2) * -1); }
  .entry.t-done > .t-place + .t-meta { margin-top: var(--space-4); }
  .t-page > .t-place { margin-top: var(--space-5); }
  /* Where the card's title is its question, the line over the options goes (it still names them to a screen reader). */
  .t-page.t-form > .kit-asked { margin-top: var(--space-6); }
  .t-page.t-once > .kit-asked > .entry-title { display: none; }
  .t-page.t-once > .kit-asked > .entry-title + * { margin-top: 0; }
  /* cx's closing words on a question's card stand where a confirm's own message does, and the card is taller by their two lines, so its options
     keep the room they have. The preview's rules are the ones \`.t-card > .t-words\` has. */
  .entry.t-card.t-asks.t-form.t-closing { height: calc(var(--t-rest) + 4 * var(--t-line) + 2 * var(--space-5) + var(--t-box) + var(--t-qh, 0px)); }
  .t-form > .kit-asked > .entry-title + .t-under { margin-top: calc(var(--space-1) - var(--space-4)); }
  .t-under > .t-words { margin: var(--space-5) 0 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
  .t-under > .t-words :is(p, h1, h2, h3, h4, h5, h6, ul, ol, li, blockquote) { display: inline; margin: 0; padding: 0; border: none; color: inherit; font-size: inherit; line-height: inherit; }
  .t-under > .t-words > * + *::before, .t-under > .t-words li + li::before { content: " "; }
  .t-under > .t-words :is(table, hr, img), .t-lent > .t-words table { display: none; } /* the clamp does not hold a table, which would push the question away */
  /* The row under the options that fit: the last line of their frame, its words under theirs. */
  .kit-options > [hidden] { display: none; }
  .kit-options:has(+ .t-rest) { border-bottom: none; border-end-start-radius: 0; border-end-end-radius: 0; }
  .kit-asked > .t-rest { margin-top: calc(var(--space-4) * -1); padding: var(--space-3) var(--space-5) var(--space-3) calc(var(--space-5) + var(--space-6) + var(--space-4)); border: 1px solid var(--line); border-radius: 0 0 var(--radius) var(--radius); background: none; color: var(--quiet); font-size: var(--size-small); line-height: var(--leading-small); text-align: start; }
  .kit-asked > .t-rest:hover { background: var(--float-hover); color: var(--ink); }
  .entry.t-card.t-asks.t-form:has(> .kit-asked:is([data-all], [data-tall])) { height: auto; }
  .entry.t-card.t-form > .kit-asked:is([data-all], [data-tall]), .entry.t-card.t-form > .kit-asked:is([data-all], [data-tall]) > .kit-options { flex: none; }
  /* × goes at the press of Install and comes back with one that failed or was taken back; a member has none. Its room stays, so no key moves. */
  .t-card:has(> .t-place[role="group"]:not([data-cx-closes])) > .t-mark, .t-page:has(> .t-place[role="group"]:not([data-cx-closes])) > .t-page-head > .t-mark { visibility: hidden; }
  .t-ended-words:is([data-ended="error"], [data-ended="balance"], [data-ended="balanceOff"]) { color: var(--bad); }
  .t-keys { display: flex; flex-wrap: wrap; gap: var(--space-3); }
  /* The three keys stay on the title's line: the × of a card that asks moves down past the question lines, and the new card's dot with it. */
  .t-card.t-asks.t-asked-on > .t-mark { translate: 0 var(--t-qh); }
  .entry.t-card.t-new.t-asked-on::before { translate: 0 var(--t-qh); }
  .t-page > .t-qs { margin-bottom: var(--space-4); }
  .t-q > .t-q-words { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; width: 100%; margin: 0; padding: 0; border: none; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
  .t-q > .t-q-words[aria-expanded="true"] { display: block; }
  .t-page > .t-keys { margin-top: var(--space-6); }
`;
/*
 * One card of the Inbox: its file read and marked, and the card drawn, in the list and on a tab of its own, in every kind it comes in (a
 * question with options, one answered in words, a notice, a run that ended with no answer).
 *
 * `window.cxInboxCard(host)` gives the card's functions and its words to a page that holds the state and hands it in. `host`: `tab`, the Inbox's name, `board`, the
 * page's board; `page`, the element the cards stand in; `S`, the page's state; `opened`, `seenDone`, `mine`, `own` and `stay`, what it
 * knows of each card's file; `draw()`; and what it does with the list: `waiting()`, `waitingAll()`, `before(a, b)`, `focusAfter(at)`,
 * `thenNone(words)`, `carry(file, from, to)`, `keep(name, key, make)`, `see(card)`, `seen(card)`, `keepOpened()`, `sayIt(words)`; and with
 * what is typed and not sent: `note(file, words)` keeps it, `put(file)` puts it into the card's box, `leftOf(card)` is what a question's own answers held.
 */
window.cxInboxCard = (host) => {
  "use strict";
  // Where a page has an empty style of the part's name, the card's styles go there, before the page's own, as the Inbox's page has; else at the head's end.
  const styles = document.getElementById(PART) ?? document.head.appendChild(Kit.h("style", { id: PART }));
  if (styles.textContent === "") styles.textContent = STYLE;
  const { h, icon } = Kit;
  const {
    S, tab, board, mine, opened, own, page, seenDone, stay, DRAWING, before, carry, draw, focusAfter, keep, keepOpened, leftOf, note, put, sayIt, see,
    seen, thenNone, waiting, waitingAll
  } = host;
  const zh = () => Kit.lang === "zh";
  const w = (en, cn) => (zh() ? cn : en);
  const named = (verb, title) => w(`${verb} “${title}”`, `${verb}“${title}”`);
  const GLYPH = {
    out: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"], tick: ["M5 12.5l4.5 4.5L19 7.5"], past: ["M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z", "M12 8v4.5l3 1.5"],
    back: ["M14.5 6l-6 6l6 6"], copy: ["M9 9h10v11H9z", "M5 15V4h10"], quote: ["M10 6.5C7 7.5 5 9.8 5 13v4.5h5V13H7.2", "M19 6.5c-3 1-5 3.3-5 6.5v4.5h5V13h-2.8"], download: ["M12 4v11", "M7.5 10.5L12 15l4.5-4.5", "M5 19.5h14"], tray: ["M5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2z", "M3.5 13h5l1.5 2.5h4l1.5-2.5h5"], sort: ["M5 7h14", "M7.5 12h9", "M10 17h4"], cols: ["M4.5 5.5h4v13h-4z", "M10 5.5h4v13h-4z", "M15.5 5.5h4v13h-4z"], down: ["M7 10l5 5l5-5"],
    funnel: ["M4.5 5.5h15l-5.75 7v5l-3.5 2v-7z"], // The third press's mark
  };
  // The signed words: comchatx `spikes/board/README.md` rows 2 to 17 and 25 to 44 (2026-11-11); the option card's lines by their keys
  // on main; the two presses, the ways, the levels and the groups of time (copy 678 c1, 681 §4 and c3, signed 2026-11-18).
  const W = {
    reply: () => w("Answer cx", "回答 cx"), replyTo: (title) => named(w("Answer", "回答"), title),
    dismiss: () => w("Dismiss", "忽略"), dismissIt: (title) => named(w("Dismiss", "忽略"), title),
    // The ✓ takes a card to 已处理, and is not called read: read is a card opened.
    tick: () => w("Mark as done", "完成"), tickIt: (title) => named(w("Mark as done", "标为完成"), title),
    undo: () => w("Undo", "撤销"), gone: (title) => named(w("Dismissed", "已忽略"), title),
    how: { answered: () => w("Answered", "已回答"), read: () => w("Done", "已完成"), dismissed: () => w("Dismissed", "已忽略"), unanswered: () => W.unanswered() },
    at: (how, when) => w(`${how} · ${when}`, `${when} ${how}`),
    more: () => w("Show", "展开"), less: () => w("Show less", "收起"),
    rest: (n) => w(`View ${n} more`, `查看其余 ${n} 项`),
    items: (n) => w(`${n}`, `${n} 条`), you: () => w("You", "你"),
    unsent: () => w("Your answer was not sent.", "回答没有发出去。"),
    unkept: () => w("That did not go through. Try again.", "没有成功，请重试。"),
    changed: () => w("The question has changed. Your answer was not sent.", "问题已经改了，你的回答没有发出。"),
    late: () => w("The question has changed. Your answer to the earlier one was sent.", "问题已经改了，你对原来那个问题的回答已经发出。"),
    unsure: () => w("No reply came back. Your answer may or may not have gone: look in the conversation first.", "没有收到回音，这个回答可能已经发出，也可能没有。请先看一下对话。"),
    // A card with no answer says what the chat said of that run, in the chat's own words, and gives the chat's own key.
    ended: { stopped: () => w("Stopped", "已停止"), error: () => w("Stopped by an error", "出错，已停止"), cut: () => w("The answer ran too long and was cut off.", "回答过长，已截断。"),
      tooLong: (model) => w(`This conversation is too long for ${model}.`, `对话长度已超出 ${model} 的上限。`),
      balance: () => w("Balance too low", "余额不足"), balanceOff: () => w("Stopped. This model is not set to answer from your balance.", "已停止，这个模型未开启从余额付费。") },
    retry: () => w("Try again", "重试"), retryIt: (title) => named(w("Try again", "重试"), title), youAsked: () => w("You asked: ", "你问："),
    said: { read: () => w("Marked as done", "已标为完成"), dismissed: () => w("Dismissed", "已忽略"), answered: () => w("Sent to cx", "已交给 cx"), back: () => w("Back on the list", "已恢复") },
    // ask.other, ask.otherNamed, ask.submit, ask.next, ask.previous, ask.position, ask.positionSaid, dialog.skip, dialog.yes, dialog.no, dialog.unanswered
    asked: () => ({
      other: w("Another answer", "其他回答"), otherTo: (question) => named(w("Another answer to", "其他回答"), question),
      submit: w("Submit", "提交"), next: w("Next question", "下一题"), previous: w("Previous question", "上一题"),
      position: (n, total) => w(`${n} of ${total}`, `${n}/${total}`), positionSaid: (n, total) => w(`Question ${n} of ${total}:`, `第 ${n} 题，共 ${total} 题：`),
      skip: w("Skip", "跳过"), yes: w("Yes", "是"), no: w("No", "否"),
    }),
    unanswered: () => w("Not answered", "未作答"),
    way: (pick, way) => (way === "kind" ? w("Type", "类型") : way === "level" ? w("Urgency", "紧急程度") : way === "read" ? w("Unread", "未读") : pick === "by" ? w("Date", "时间") : w("Newest", "最新")),
    levelWords: [() => w("Routine", "常规"), () => w("Urgent", "加急"), () => w("Very urgent", "特急")],
    levelSaid: [() => w("Urgency: routine", "紧急程度：常规"), () => w("Urgency: urgent", "紧急程度：加急"), () => w("Urgency: very urgent", "紧急程度：特急")],
    // The chat's own words for the control of its row, `quote.copy` and `quote.copied` on main.
    copy: () => w("Copy", "复制"), copied: () => w("Copied", "已复制"),
    // The chat's `quote.quote`, and `quote.card` by `named`.
    quote: () => w("Quote", "引用"),
    // A card not yet opened, and the two groups of the fourth way.
    // Who moved a card and where: the sheet's lines (designer 1640 c5, signed 2026-12-07), Claude's "Added by {name}" (「由 {name} 添加」).
    move: () => w("Move to organisation board", "移到组织看板"), moved: () => w("Moved to organisation board", "已移到组织看板"),
    added: (name) => w(`Added by ${name}`, /^[\u4e00-\u9fff]/.test(name) ? `由${name}添加` : `由 ${name} 添加`),
    unread: () => w("Unread", "未读"), unreadName: (title) => w(`${title}, unread`, `${title}，未读`), reads: { new: () => w("Unread", "未读"), seen: () => w("Read", "已读") },
  };
  // Who looks and who shares the board, as the board says (`cxBoard.context`): a person's mark shows on the organisation's board only.
  const onOrg = () => board.context?.board === "organization";
  const personOf = (id) => (board.context?.people ?? []).find((one) => one.person === id);
  /** A person as the board names them: their name, or their letter where the board gives none. */
  const personName = (one) => one.name ?? one.letter;
  function who(id, words = personName) {
    const one = typeof id === "string" ? personOf(id) : undefined;
    if (!onOrg() || one === undefined) return undefined;
    return h("span", { class: "t-who", role: "img", title: words(one), "aria-label": words(one) }, one.letter);
  }
  /** Who answered, as a done card names them: 你 on one's own board and for the looker's own answer; on the organisation's board another
   *  member by their name, and no one where the board does not name them (one who left, or the people not read yet). */
  const yours = (c) => (!onOrg() || (c.by !== undefined && c.by === board.context?.person) ? W.you() : personOf(c.by) && personName(personOf(c.by)));
  const answerLine = (c) => { const who = yours(c); return who === undefined ? c.answer : `${who}${w(": ", "：")}${c.answer}`; };
  /** What of the board's word on who looks a card's drawing turns on, so a card is built again when it changes. */
  const whoKey = () => JSON.stringify([board.context?.board, board.context?.organization?.letter, board.context?.people, typeof board.command]);
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const two = (n) => String(n).padStart(2, "0");
  const day = (at) => { const d = new Date(at); return zh() ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : `${MONTHS[d.getMonth()]} ${d.getDate()}`; };
  const clock = (at) => { const d = new Date(at); return zh() ? `${day(at)} ${two(d.getHours())}:${two(d.getMinutes())}` : `${day(at)}, ${two(d.getHours())}:${two(d.getMinutes())}`; };

  // ---- A card, read from its file ----
  const ASKING = new Set(["proposal", "choice", "input"]);
  const DONE = new Set(["read", "answered", "dismissed", "unanswered"]);
  /** A front-matter value: a JSON-quoted string as written, a single-quoted one, or the bare text. */
  function value(raw) {
    const text = raw.trim();
    if (text.startsWith('"')) { try { const one = JSON.parse(text); if (typeof one === "string") return one; } catch { /* the bare text */ } }
    if (text.length > 1 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
    return text;
  }
  /** A file's front matter, its lines and keys, and the words after it; none where it opens with none. */
  function front(text) {
    const found = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    if (found === null) return { lines: undefined, keys: new Map(), body: text.replace(/^﻿/, "") };
    const lines = found[1].split(/\r?\n/);
    const keys = new Map();
    for (const line of lines) { const one = /^([A-Za-z][\w-]*):(.*)$/s.exec(line); if (one !== null) keys.set(one[1], value(one[2])); }
    return { lines, keys, body: text.slice(found[0].length) };
  }
  const json = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
  /** The questions a card asks, in the platform's form; none where its front matter holds no form whole, and the card has a field. */
  function formOf(form) {
    if (form?.form === "comchatx.confirm/1") return typeof form.title === "string" && form.title.trim() !== "" ? form : undefined;
    if (form?.form !== "comchatx.options/1" || !Array.isArray(form.questions) || form.questions.length === 0) return undefined;
    const whole = form.questions.every((one) => typeof one?.words === "string" && Array.isArray(one.options) && one.options.length > 0 && one.options.every((option) => typeof option?.name === "string"));
    return whole ? form : undefined;
  }
  /** A saved answer, taken only in the shape of the card's own form, as the platform reads one: else the card has none. */
  function answersOf(value, form) {
    if (form === undefined || value?.form !== form.form) return undefined;
    if (form.form === "comchatx.confirm/1") return typeof value.confirmed === "boolean" ? value : undefined;
    const one = (a) => a === null || (typeof a === "object" && Array.isArray(a.chosen) && a.chosen.every((name) => typeof name === "string") && (a.own === undefined || typeof a.own === "string"));
    return Array.isArray(value.answers) && value.answers.length === form.questions.length && value.answers.every(one) ? value : undefined;
  }
  function readCard(file, modified, text) {
    const { keys, body } = front(text);
    const heading = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t#]*$/m.exec(body);
    // The title as the file has it, which goes with the card's words (copied, quoted, compared), and as it is drawn: a name, with no colon at its end.
    const titled = (keys.get("title") || (heading ? heading[1] : "") || file.split("/").pop().replace(/\.md$/i, "")).replace(/\s+/g, " ").trim();
    const title = titled.replace(/\s*[:：]$/, "") || titled;
    const rest = keys.get("title") || heading === null ? body : body.slice(0, heading.index) + body.slice(heading.index + heading[0].length);
    const words = rest.split(/\r?\n[ \t]*\r?\n/).map((one) => one.replace(/\s+/g, " ").trim()).filter((one) => one !== "");
    const done = DONE.has(keys.get("done")) ? keys.get("done") : undefined;
    const at = Date.parse(keys.get("doneAt") ?? "");
    const written = Date.parse(keys.get("written") ?? "");
    const asking = json(keys.get("questions") ?? ""), form = formOf(asking);
    const answers = json(keys.get("answers") ?? "");
    // The words under the head of a card that asks stand under its question, whoever wrote it.
    const lent = asking?.form === "comchatx.plugins/1", closing = (lent || form !== undefined) && words.length > 0;
    // What the seller asked in the run, their own words as the package keeps them, and how a run with no answer ended.
    const asked = (() => { const one = json(keys.get("asked") ?? ""); return Array.isArray(one) ? one.filter((q) => typeof q === "string" && q.trim() !== "") : []; })();
    const ended = Object.hasOwn(W.ended, keys.get("ended") ?? "") && asked.length > 0 ? keys.get("ended") : undefined;
    // What was sent, where it is not what the chat shows (a quote, a file, a page's words): 重试 sends it again as it went.
    const sent = (() => { const one = json(keys.get("sent") ?? ""); return Array.isArray(one) && one.length > 0 && one.every((q) => typeof q === "string") ? one : asked; })();
    const named = json(keys.get("about") ?? ""), about = typeof named?.tab === "string" && typeof named.card === "string" ? { tab: named.tab, card: named.card } : undefined;
    return {
      file, modified, at: Number.isFinite(written) ? written : modified, text, title, titled, words, body: rest, form, answers: answersOf(answers, form), ended, model: keys.get("model") ?? "",
      // A card whose title is what the seller asked, one with no answer or an empty one, draws no line of it over the title.
      asked, sent, about, lines: titled === asked.join(" ").replace(/\s+/g, " ").trim() ? [] : asked,
      asks: form !== undefined || lent || keys.get("asks") === "true" || ASKING.has(keys.get("kind")), lent, closing,
      level: ["1", "2", "3"].includes(keys.get("level")) ? Number(keys.get("level")) : 1,
      done, doneAt: Number.isFinite(at) ? at : modified, answer: keys.get("answer"), by: keys.get("by"), addedBy: keys.get("addedBy"),
      from: keys.get("from") ?? "", // The package that wrote the card; none is cx with no plugin behind it
      did: keys.get("did") ?? "",
    };
  }
  /**
   * The file as the page writes it, with the card's own time in its head: the time cx wrote it, which the file's own time stops being
   * once the page writes the file. A head that holds it keeps it.
   */
  function stamped(text, at) {
    const { lines, keys, body } = front(text);
    return keys.has("written") ? text : `---\n${[...(lines ?? []), `written: ${new Date(at).toISOString()}`].join("\n")}\n---\n${body}`;
  }
  /** The file with its marks set, and who set them where the board says who looks, every other line and byte as it was; `undefined` takes them out. */
  function marked(text, mark) {
    const { lines, body } = front(text);
    const kept = (lines ?? []).filter((line) => !/^(done|doneAt|answer|answers|by):/.test(line));
    const added = mark === undefined ? [] : [`done: ${mark.done}`, `doneAt: ${new Date(mark.at).toISOString()}`, ...(mark.answer === undefined ? [] : [`answer: ${JSON.stringify(mark.answer)}`]), ...(mark.answers === undefined ? [] : [`answers: ${JSON.stringify(JSON.stringify(mark.answers))}`]), ...(typeof board.context?.person === "string" ? [`by: ${JSON.stringify(board.context.person)}`] : [])];
    const all = [...kept, ...added];
    return all.length === 0 ? body : `---\n${all.join("\n")}\n---\n${body}`;
  }

  /** The file with its `level` set by the seller's hand, every other line and byte as it was. */
  function leveled(text, level) {
    const { lines, body } = front(text);
    const kept = (lines ?? []).filter((line) => !/^level:/.test(line));
    return `---\n${[...kept, `level: ${level}`].join("\n")}\n---\n${body}`;
  }
  const GOING_MS = 330;

  // ---- What the seller does ----
  /** The question as it was drawn: its title, what stands under it and what it offers. */
  const sameAsk = (now, c) => now.titled === c.titled && now.body === c.body && JSON.stringify(now.form) === JSON.stringify(c.form);
  /** The file as it is now, its marks set: what cx wrote to it since it was drawn stays. */
  async function mark(c, how, answer, answers) {
    const now = await board.read(c.file);
    // A card another hand answered, finished or dismissed first stands as that hand left it: the first mark holds, and this one writes nothing.
    if (readCard(c.file, c.modified, now).done !== undefined) { S.cards.set(c.file, readCard(c.file, c.modified, now)); return false; }
    // An answer is written only onto the questions it answers: a file whose questions are others by now stands as the disk has it.
    if (answers !== undefined && JSON.stringify(readCard(c.file, c.modified, now).form) !== JSON.stringify(c.form)) { S.cards.set(c.file, readCard(c.file, c.modified, now)); return false; }
    const text = stamped(marked(now, { done: how, at: Date.now(), answer, answers }), c.at);
    const wrote = await board.write(c.file, text);
    mine.add(c.file);
    own.set(c.file, wrote.modified);
    // A card done needs no opened mark; 撤销 gives it back.
    if (seen(c)) seenDone.add(c.file);
    S.cards.set(c.file, readCard(c.file, wrote.modified, text));
    return true;
  }
  /** The card as the press leaves it, drawn at the press: its time stays the file's, so a read before the write lands keeps it. */
  const moved = (c, how, answer, answers) => S.cards.set(c.file, readCard(c.file, c.modified, stamped(marked(c.text, { done: how, at: Date.now(), answer, answers }), c.at)));
  async function tick(c) {
    if (host.settle !== undefined) return void host.settle(c, "read");
    if (S.busy.has(c.file)) return;
    const at = waiting().indexOf(c);
    S.unkept.delete(c.file);
    under(c.file);
    draw(); focusAfter(at + 1);
    // The card leaves, and is said done, once its write has answered; one that was not written stays, and says so.
    let kept = false;
    // A mark another hand made first stands as the file has it, and nothing is said of this press.
    try { kept = await mark(c, "read"); } catch { S.cards.set(c.file, c); S.unkept.add(c.file); }
    over(c.file);
    leave(c.file, kept ? W.said.read() : undefined);
  }
  /** A press under way: its card stays where it is, its mark off, and after a third of a second the mark holds a ring. */
  function under(file) {
    S.busy.add(file);
    setTimeout(() => { if (!S.busy.has(file)) return; S.going.add(file); draw(); }, GOING_MS);
  }
  function over(file) { S.busy.delete(file); S.going.delete(file); }
  /** Drawn once the press has answered; the keyboard, where it was on the card that left, goes to the one now in its place. */
  function leave(file, said) {
    const at = waitingAll().findIndex((c) => c.file === file), lost = document.getElementById(idOf(file))?.contains(document.activeElement);
    draw();
    if (said !== undefined) sayIt(thenNone(said));
    if (lost && S.cards.get(file)?.done !== undefined) focusAfter(Math.max(0, at));
  }
  /**
   * A reply is the seller's message to cx about the card: it goes as their message, naming the card, and the card is marked answered.
   * A card that asks with options keeps what was chosen too, in the platform's form, `answers`. Answers whether the words went.
   */
  async function answer(c, words, answers) {
    if (host.settle !== undefined) return host.settle(c, "answered", words, answers);
    if (S.busy.has(c.file)) return false;
    // A card an answer takes out comes back in its place where the answer does not go.
    S.back.add(c.file);
    const at = waiting().indexOf(c);
    S.unkept.delete(c.file);
    S.busy.add(c.file);
    moved(c, "answered", words, answers);
    draw();
    /** The card stands as it was before the press, the seller's words or picks with it. */
    const back = () => { S.cards.set(c.file, c); S.busy.delete(c.file); if (answers !== undefined && c.form !== undefined) S.asking.set(c.file, asking(c, answers, S.view === "card" && S.alone === c.file)); draw(); };
    let said;
    try {
      // The card is read before the words go: one another member already answered, finished or dismissed takes no answer, and nothing is
      // sent. The mark reads it again after the send, so what cx writes to it while the words are on their way stays.
      const now = await board.read(c.file);
      if (readCard(c.file, c.modified, now).done !== undefined) {
        S.cards.set(c.file, readCard(c.file, c.modified, now)); S.fields.delete(c.file); S.asking.delete(c.file); S.busy.delete(c.file); draw();
        return false;
      }
      said = await board.send(words, { card: c.file });
    }
    catch { S.failed.add(c.file); back(); (S.fields.get(c.file)?.querySelector("textarea") ?? document.getElementById(idOf(c.file)))?.focus(); return false; }
    // Put in the chat's message box and not sent: the app holds the words and the keyboard there, and the card waits until the page
    // hears they were sent from the box (`on("sent")`), with what it drafted kept for that mark.
    if (said === "drafted") { S.drafted.set(c.file, { words, answers }); back(); return false; }
    // The keyboard goes on to the next card only for an answer the page sent itself, and only where the page still has it.
    if (document.hasFocus()) focusAfter(at);
    note(c.file, undefined);
    S.drafted.delete(c.file);
    S.failed.delete(c.file);
    S.fields.delete(c.file);
    S.asking.delete(c.file);
    sayIt(thenNone(W.said.answered()));
    // Sent, and the mark not written: the file still says what the card said, so the card stands as it was read.
    try { await mark(c, "answered", words, answers); } catch { S.cards.set(c.file, c); }
    S.busy.delete(c.file);
    draw();
    return true;
  }
  /**
   * a card's options, where they are more than its room holds: those that fit stand whole, a chosen one among them, and the row under them says
   * how many wait. Its press opens them in place, the keyboard on the first that was hidden, and the card is as tall as they are until 收起. Measured at the
   * card's own height each time, so a card that holds them all has no row. Three options or fewer are never folded: the card grows to hold them. The kit draws the box anew at each choice; the element round it keeps `data-all`.
   */
  function fit(box) {
    const form = box.parentElement, rows = [...box.children], opened = form.dataset.all !== undefined, kept = form.querySelector(":scope > .t-rest");
    box.dataset.fit = "1";
    delete form.dataset.all;
    delete form.dataset.tall;
    for (const row of rows) row.hidden = false;
    const room = box.offsetHeight + (kept?.offsetHeight ?? 0);
    if (box.scrollHeight + box.offsetHeight - box.clientHeight <= room + 1) { kept?.remove(); return; }
    if (rows.filter((row) => !row.matches(".kit-option-own")).length <= 3) { kept?.remove(); form.dataset.tall = ""; return; }
    const key = kept ?? h("button", { type: "button", class: "t-rest" }, W.rest(rows.length));
    if (kept === null) box.after(key);
    const tall = new Map(rows.map((row) => [row, row.offsetHeight])), shown = new Set(rows.filter((row) => row.querySelector("input:checked") !== null));
    let left = room - key.offsetHeight - [...shown].reduce((sum, row) => sum + tall.get(row), 0);
    for (const row of rows) {
      if (shown.has(row)) continue;
      if (tall.get(row) > left && shown.size > 0) break;
      shown.add(row);
      left -= tall.get(row);
    }
    const waiting = rows.filter((row) => !shown.has(row));
    key.textContent = opened ? W.less() : W.rest(waiting.length);
    key.setAttribute("aria-expanded", String(opened));
    key.onclick = () => {
      if (opened) delete form.dataset.all; else form.dataset.all = "";
      fit(box);
      if (opened) key.scrollIntoView({ block: "nearest" }); else waiting[0]?.querySelector("input")?.focus({ preventScroll: true });
    };
    if (opened) { form.dataset.all = ""; return; }
    for (const row of waiting) row.hidden = true;
    if (left < 0) form.dataset.tall = "";
  }

  addEventListener("resize", () => { for (const box of page.querySelectorAll(".entry.t-card.t-form > .kit-asked > .kit-options")) fit(box); });
  // The kit draws a card's question anew at each choice, its options box a new one: each new box is fitted as it comes.
  new MutationObserver(() => { for (const box of page.querySelectorAll(".entry.t-card.t-form > .kit-asked > .kit-options:not([data-fit])")) fit(box); })
    .observe(page, { childList: true, subtree: true });
  /** Dismissed, a card leaves and nothing is sent. A line stands where it stood until the list is next drawn anew, and takes it back. */
  async function dismiss(c) {
    // An install is declined by the platform's own road, which tells cx: it has no way back.
    if (host.settle !== undefined && !c.lent) return void host.settle(c, "dismissed");
    if (S.busy.has(c.file)) return;
    const at = waiting().indexOf(c);
    S.unkept.delete(c.file);
    under(c.file);
    draw(); focusAfter(at + 1);
    let kept = false, told = false;
    // An install is declined first, and the package that asked marks its card: here it only leaves. One that did not go stays, and says so.
    S.failed.delete(c.file);
    try { told = c.lent && await declined(c); }
    catch { over(c.file); S.failed.add(c.file); draw(); document.getElementById(idOf(c.file))?.focus({ preventScroll: true }); return; }
    if (told) moved(c, "dismissed"); else try { kept = await mark(c, "dismissed"); } catch { S.cards.set(c.file, c); S.unkept.add(c.file); }
    over(c.file);
    // 撤销 stands where the card stood, for a dismissal that was kept and that cx was not told of.
    if (kept && !told) S.gone.set(c.file, { title: c.title, at: waiting().filter((one) => before(one, c) < 0).length });
    leave(c.file, kept || told ? W.said.dismissed() : undefined);
    if (kept && !told) document.querySelector(`[data-for="${CSS.escape(c.file)}"] button`)?.focus();
  }

  async function undo(file) {
    if (S.busy.has(file)) return;
    S.back.add(file);
    S.unkept.delete(file);
    const c = S.cards.get(file);
    S.busy.add(file);
    draw();
    // The fresh read decides: a dismissal it still finds is taken back; any other mark stands as the file has it, and the line goes.
    // Refused, the line and its 撤销 stay, with the failure said on it.
    let gone = true;
    if (c !== undefined) {
      try {
        const now = await board.read(file), found = readCard(file, c.modified, now);
        if (found.done !== "dismissed") S.cards.set(file, found);
        else {
          const text = stamped(marked(now, undefined), c.at), wrote = await board.write(file, text);
          mine.add(file); own.set(file, wrote.modified);
          if (seenDone.delete(file)) { opened.set(file, wrote.modified); keepOpened(); }
          S.cards.set(file, readCard(file, wrote.modified, text)); sayIt(W.said.back());
        }
      } catch { gone = false; S.unkept.add(file); S.back.delete(file); }
    }
    if (gone) { S.gone.delete(file); S.asking.delete(file); }
    S.busy.delete(file);
    draw();
    (gone ? document.getElementById(idOf(file)) : document.querySelector(`[data-for="${CSS.escape(file)}"] button`))?.focus();
  }


  /** A level chosen by the seller is written into the card's file, as a press's mark is; the card moves to where its level puts it and the keyboard goes with it. */
  async function relevel(c, level) {
    const mark = () => document.getElementById(idOf(c.file))?.querySelector(".t-level");
    if (S.busy.has(c.file)) return;
    if (c.level === level) { draw(); mark()?.focus(); return; }
    S.unkept.delete(c.file);
    S.busy.add(c.file);
    S.cards.set(c.file, readCard(c.file, c.modified, stamped(leveled(c.text, level), c.at)));
    draw(); mark()?.focus(); sayIt(W.levelSaid[level - 1]());
    try { const text = stamped(leveled(await board.read(c.file), level), c.at); const wrote = await board.write(c.file, text); carry(c.file, c.modified, wrote.modified); S.cards.set(c.file, readCard(c.file, wrote.modified, text)); }
    catch { S.cards.set(c.file, c); S.unkept.add(c.file); /* the card is back as it was, and says so */ }
    S.busy.delete(c.file);
    draw();
  }
  /** 复制 puts the card's title and words on the clipboard and says 已复制 for a moment, to the eye and to a screen reader, as the chat's row does. */
  const COPIED_MS = 1500;
  /** A card's words, copied and quoted: its title, and what is written under it; where nothing is, what it asks and each option. */
  const said = (c) => {
    const words = c.body.trim(), asked = words !== "" || c.form?.questions === undefined ? words
      : c.form.questions.map((one) => [one.words, ...one.options.map((option) => `- ${option.name}${option.line === undefined ? "" : `: ${option.line}`}`)].join("\n")).join("\n\n");
    return asked === "" ? c.titled : `${c.titled}\n\n${asked}`;
  };
  async function copy(c) {
    const text = said(c);
    try { await navigator.clipboard.writeText(text); } catch { return; } // a board that does not let the page write the clipboard: no tick, nothing said
    S.copied = c.file;
    draw(); sayIt(W.copied());
    document.getElementById(idOf(c.file))?.querySelector(".t-copy")?.focus({ preventScroll: true });
    setTimeout(() => { if (S.copied === c.file) { S.copied = undefined; draw(); } }, COPIED_MS);
  }
  const idOf = (file) => `c-${[...new TextEncoder().encode(file)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  const markPress = (glyph, word, name, press, off, going = false) => h("button", { type: "button", class: going ? "t-mark t-going" : "t-mark", title: word, "aria-label": name, disabled: off, onclick: press }, icon(...GLYPH[glyph]));
  const quiet = (glyph, words, press) => h("button", { type: "button", class: "t-quiet", onclick: press }, glyph && icon(...GLYPH[glyph]), h("span", {}, words));
  /**
   * A card's words drawn as cx's answers in the chat are, by the board's `cxBoard.markdown`; until its answer comes, and where the board
   * has no such ask, refuses it or answers anything but text, the words stand as paragraphs. An ask the frame turns away as `busy` is asked
   * again a second later. At most `DRAWING` are out at once, the rest asked as those end, so the frame's 32 asks out keep room for the
   * tab's reads, the icon's count and the seller's presses.
   */
  /** What a closed card shows of a code block: its first line with a letter or a figure in it, and that there is more. */
  const codeLine = (text) => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== ""), first = lines.find((line) => /[\p{L}\p{N}]/u.test(line));
    return first === undefined ? "" : `${first.trim()}${lines.length > 1 ? " …" : ""}`;
  };
  function wordsOf(c, attrs, whole = false) {
    const drawn = S.drawn.get(c.file);
    if (drawn?.modified === c.modified && drawn.html !== null) {
      const rules = whole ? "markdown-body" : "markdown";
      const box = h("div", { ...attrs, class: `${attrs.class ?? ""} ${rules}`.trim() });
      box.innerHTML = drawn.html;
      // The space before the line stands outside its ground.
      if (/\bt-words\b/.test(attrs.class)) for (const block of box.querySelectorAll("pre")) { const line = codeLine(block.textContent); if (line === "") block.remove(); else block.replaceWith(h("p", {}, " ", h("code", {}, line))); }
      return box;
    }
    askWords(c);
    // A table stands drawn or not at all: until its answer comes, its bars are left out, and the stars of bold words.
    const coming = drawn?.modified !== c.modified && typeof board.markdown === "function";
    return h("div", attrs, c.words.filter((line) => !coming || !/\|\s*:?-{3,}|-{3,}:?\s*\|/.test(line)).map((line) => h("p", { dir: "auto" }, coming ? line.replace(/\*\*/g, "") : line)));
  }
  // The files the board lists are the platform's to know, and it tells the page its context when they change: words that hold code, which may name one, are asked for again then, the old ones standing until the answer comes.
  let heard = 0; board.on("context", () => { heard += 1; });
  function askWords(c) {
    const drawn = S.drawn.get(c.file), held = drawn?.modified === c.modified ? drawn.html : undefined;
    if ((held === undefined || (drawn.heard !== heard && held?.includes("<code"))) && !S.drawing.has(c.file) && S.drawing.size < DRAWING && typeof board.markdown === "function") {
      S.drawing.add(c.file);
      const at = c.modified, asked = heard;
      const end = () => { S.drawing.delete(c.file); draw(); };
      board.markdown(c.body).then((html) => { S.drawn.set(c.file, { modified: at, heard: asked, html: typeof html === "string" ? html : held ?? null }); end(); }, (error) => {
        if (error?.message === "busy") { setTimeout(end, 1000); return; }
        S.drawn.set(c.file, { modified: at, heard: asked, html: held ?? null });
        end();
      });
    }
  }

  // ---- The mark of urgency and its small card ----
  const SVG = "http://www.w3.org/2000/svg";
  function bars(level) {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("class", `t-bars t-l${level}`); svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
    [[1.5, 9.5, 5], [6.5, 6, 8.5], [11.5, 2.5, 12]].forEach(([x, y, height], at) => { const bar = document.createElementNS(SVG, "rect"); bar.setAttribute("x", x); bar.setAttribute("y", y); bar.setAttribute("width", 3); bar.setAttribute("height", height); bar.setAttribute("rx", 1); if (at < level) bar.setAttribute("class", "lit"); svg.append(bar); });
    return svg;
  }
  let tipFor;
  /** The small card: beside its mark, 6 px off, centred on the mark's line, inside the card and the window, where it covers the day and no control. */
  function showTip(c, on) {
    document.querySelector(".t-tip")?.remove();
    tipFor = on ? c.file : undefined;
    const box = on && document.getElementById(idOf(c.file));
    if (!box) return;
    const mark = box.querySelector(".t-level");
    const tip = h("div", { class: "t-tip", "data-cx-over": "", "aria-hidden": "true" }, W.levelWords[c.level - 1]());
    box.append(tip);
    // The mark stands in the line under the title, which holds the level's menu; the small card is placed from where both are drawn.
    const at = mark.getBoundingClientRect(), edge = box.getBoundingClientRect();
    tip.style.left = `${Math.min(at.right - edge.left - box.clientLeft + 6, box.clientWidth - tip.offsetWidth - 6)}px`;
    tip.style.top = `${at.top - edge.top - box.clientTop + at.height / 2}px`;
    tip.style.transform = "translateY(-50%)";
  }
  /** The line under a card's title: its mark of urgency, then its time. The mark shows what it means as the kit's label does: under the pointer and the keyboard's focus; Escape takes it away. */
  function meta(c, acts) {
    const when = h("time", { class: "t-when", datetime: new Date(c.at).toISOString() }, clock(c.at));
    // A press on the mark opens the level's menu where the mark is; ↓ opens it too, as on the two presses at the page's head.
    const open = S.levels === c.file;
    const mark = h("button", { type: "button", class: "t-level", "aria-label": W.levelSaid[c.level - 1](), "aria-haspopup": "menu", "aria-expanded": String(open),
      onmouseenter: () => { if (S.levels !== c.file) showTip(c, true); }, onmouseleave: () => showTip(c, false), onfocus: () => { if (mark.matches(":focus-visible") && S.levels !== c.file) showTip(c, true); }, onblur: () => showTip(c, false),
      onclick: () => { showTip(c, false); if (open) shutLevels(c); else openLevels(c); },
      onkeydown: (event) => { if (event.key === "Escape") showTip(c, false); if (event.key === "ArrowDown" && !open) { event.preventDefault(); openLevels(c); } } }, bars(c.level));
    return h("div", { class: "t-meta" }, mark, who(c.addedBy, (one) => W.added(personName(one))), when, acts, open && levelMenu(c));
  }
  function openLevels(c) { S.levels = c.file; showTip(c, false); draw(); document.querySelector(`#${idOf(c.file)}-levels [aria-checked="true"]`)?.focus(); }
  function shutLevels(c) { S.levels = undefined; draw(); document.getElementById(idOf(c.file))?.querySelector(".t-level")?.focus(); }
  /** The level's menu, drawn as the page's two presses draw theirs: the three levels, the most urgent first, the one in force ticked. */
  function levelMenu(c) {
    const name = W.way("in", "level");
    const item = (k) => h("button", { type: "button", role: "menuitemradio", "aria-checked": String(c.level === k), onclick: () => { S.levels = undefined; void relevel(c, k); } },
      h("span", { class: "t-ticked" }, c.level === k && icon(...GLYPH.tick)), bars(k), h("span", {}, W.levelWords[k - 1]()));
    return h("div", { class: "t-menu t-levels", "data-cx-over": "", role: "menu", id: `${idOf(c.file)}-levels`, "aria-label": name,
      onkeydown: (event) => {
        const all = [...event.currentTarget.querySelectorAll("button")], at = all.indexOf(document.activeElement);
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); shutLevels(c); }
        else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); all[(at + (event.key === "ArrowDown" ? 1 : all.length - 1)) % all.length].focus(); }
        else if (event.key === "Tab") { S.levels = undefined; setTimeout(draw, 0); }
      } }, h("div", { role: "group", "aria-label": name }, [3, 2, 1].map(item)));
  }
  /** 复制, drawn as the chat's row draws it: its mark, and for a moment after the press a tick and 已复制. */
  function copyMark(c) {
    const done = S.copied === c.file;
    return h("button", { type: "button", class: "t-mark t-copy", title: done ? W.copied() : W.copy(), "aria-label": done ? W.copied() : named(W.copy(), c.title), onclick: () => void copy(c) }, icon(...GLYPH[done ? "tick" : "copy"]));
  }
  /** 引用, the chat's quote of a message: the whole card goes over the message box, and the chat writes where it came from. A board
   *  window of its own has no message box, so the press is not drawn there. */
  const quotes = () => board.context?.quote === true;
  function quoteMark(c) {
    if (!quotes()) return undefined;
    const text = said(c);
    return h("button", { type: "button", class: "t-mark t-quote", title: W.quote(), "aria-label": named(W.quote(), c.title),
      onclick: () => void board.quote({ text, card: c.file, title: c.title, whole: true }).catch(() => {}) }, icon(...GLYPH.quote));
  }
  /** The acts at a card's corner: 引用 and 复制, then the card's own ✓ where it tells (a card that asks has its × at the corner after its box). */
  /** The move key, on one's own board when one is in an organisation and the board can call the package's command: the organisation's mark. */
  const moves = () => board.context?.board === "own" && typeof board.context?.organization?.letter === "string" && typeof board.command === "function";
  function moveMark(c) {
    if (!moves() || c.lent) return undefined;
    return h("button", { type: "button", class: "t-mark t-move", title: W.move(), "aria-label": named(W.move(), c.title), disabled: S.busy.has(c.file), onclick: () => void moveOut(c) },
      h("span", { class: "t-org", "aria-hidden": "true" }, h("span", {}, board.context.organization.letter)));
  }
  /** One press: the presser's pi moves the card to the organisation's Inbox, and the keyboard goes on to the next card's move key. */
  async function moveOut(c) {
    if (S.busy.has(c.file)) return;
    const at = waiting().indexOf(c);
    S.busy.add(c.file);
    draw();
    // Refused, the card stays where it was with its key at rest, the keyboard on it, as a refused ✓ or dismiss leaves its card: nothing is said.
    try { await board.command("move", c.file); } catch { S.busy.delete(c.file); draw(); document.getElementById(idOf(c.file))?.querySelector(".t-move")?.focus({ preventScroll: true }); return; }
    S.busy.delete(c.file);
    S.cards.delete(c.file);
    draw(); sayIt(W.moved());
    const next = waiting()[Math.min(at, waiting().length - 1)];
    const to = next && document.getElementById(idOf(next.file));
    (to?.querySelector(".t-move") ?? to ?? document.querySelector(".t-top > .t-quiet"))?.focus({ preventScroll: true });
  }
  const acts = (c) => h("span", { class: "t-acts" }, moveMark(c), c.ended === undefined && quoteMark(c), c.ended === undefined && copyMark(c), !c.asks && markPress("tick", W.tick(), W.tickIt(c.title), () => void tick(c), S.busy.has(c.file), S.going.has(c.file)));
  /** The card's title, the press that opens the whole card on a tab of its own, by the road a file's tab is; it opens the card, so its dot goes.
   *  A card not opened is named as main names a tab with something not seen (「{name}，有新内容」, "{name}, new"): its title, then the state. */
  const nameOf = (c, words = [c.title]) => h("button", { type: "button", class: "t-name", dir: "auto", "aria-label": seen(c) ? undefined : W.unreadName(c.title), onclick: () => { if (!seen(c)) stay.add(c.file); see(c); void board.open({ file: c.file }).catch(() => {}); } },
    h("span", {}, ...words));

  /** What the seller asked, a line a question, each said to a screen reader after 「你问：」. */
  const questionsOf = (c) => c.lines.length > 0 && h("ul", { class: "t-qs" }, c.lines.map((one) => h("li", { class: "t-q", dir: "auto" }, h("span", { class: "t-hide" }, W.youAsked()), one)));
  /** The chat's own line for how a run with no answer ended. */
  const endedWords = (c, cls) => h("div", { class: `${cls} t-ended-words`, "data-ended": c.ended }, h("p", {}, W.ended[c.ended](c.model)));
  /** 重试 sends what the seller asked again, as their own message, and the card goes to 已处理; the new answer is a card of its own. */
  /** Words this page put in the message box were sent from it: the card is answered, marked with what the page drafted. */
  async function sentFrom(c) {
    const file = c.file, kept = S.drafted.get(file);
    note(file, undefined);
    S.drafted.delete(file);
    S.busy.add(file);
    moved(c, "answered", kept?.words, kept?.answers);
    S.fields.delete(file);
    S.asking.delete(file);
    draw();
    try { await mark(c, "answered", kept?.words, kept?.answers); } catch { S.cards.set(file, c); }
    S.busy.delete(file);
    draw();
  }
  /**
   * One press, one message: the card is marked read first and the question sent after, so a mark refused sends nothing and a send is
   * never made again because a mark after it failed. A send refused or put in the chat's box takes the mark back, and the card stays.
   */
  async function retry(c) {
    if (S.busy.has(c.file)) return;
    const at = waiting().indexOf(c);
    S.busy.add(c.file);
    S.failed.delete(c.file);
    draw();
    let kept = false;
    try { kept = await mark(c, "read"); } catch { S.failed.add(c.file); }
    // A mark another hand made first stands as the file has it, and nothing is sent.
    let said = kept ? "" : undefined;
    if (kept) { try { said = await board.send(c.sent.join("\n\n"), aboutOf(c)); } catch { said = undefined; } }
    if (kept && said !== "sent") {
      if (said === undefined) S.failed.add(c.file);
      try {
        const now = await board.read(c.file), text = stamped(marked(now, undefined), c.at), wrote = await board.write(c.file, text);
        mine.add(c.file); own.set(c.file, wrote.modified);
        if (seenDone.delete(c.file)) { opened.set(c.file, wrote.modified); keepOpened(); }
        S.cards.set(c.file, readCard(c.file, wrote.modified, text));
      } catch { /* the mark stands: the card is in 已处理, as one read */ }
    }
    S.busy.delete(c.file);
    draw();
    if (said === "sent" && document.hasFocus()) focusAfter(at);
  }
  /** The card a run's words had answered, for a send to name again: a tab this page may name, else they go without it. */
  const aboutOf = ({ about }) => (about?.tab === tab && (board.context?.board ?? "own") === "own" ? { card: about.card } : board.context?.reaches?.includes(about?.tab) ? about : undefined);
  /** Whether the chat would offer its own 重试 now, as the board says (`again`); a board that says nothing offers it. */
  const mayRetry = () => board.context?.again !== false;
  // 重试 stands where the chat gives it: after a Stop or an error, the balance's refusals among them, not after an answer cut short or a conversation too long, and only while the chat would offer it.
  const keysOf = (c) => ["stopped", "error", "balance", "balanceOff"].includes(c.ended) && mayRetry() && h("div", { class: "t-keys" }, h("button", { type: "button", "aria-label": W.retryIt(c.title), disabled: S.busy.has(c.file), onclick: () => void retry(c) }, W.retry()));

  /** A waiting card's element, built again when its file, the language, its fold, a press on it or the drawing of its words changed. */
  /** The place a card leaves for the platform's own install rows, one element a card for as long as the page lives: the height the platform gave it stays across a draw. */
  const places = new Map();
  const placeOf = (c) => places.get(c.file) ?? places.set(c.file, h("div", { class: "t-place", "data-cx-lent": c.file, "data-cx-lent-rows": "" })).get(c.file);
  /** Whether the card's title is its one question: the whole card then says it once, its level and its time under it. */
  const once = (c) => (c.form.form === "comchatx.confirm/1" ? c.form.title === c.title : c.form.questions.length === 1 && c.form.questions[0].words === c.title);
  /** What was chosen on a card of one question, for the whole card, whose title is that question. */
  /** What a card's one answer said, without the question its title says already; of several questions, the words as they went, each under its question. */
  const saidOn = (c) => { if (c.form === undefined || !once(c)) return c.answer; const words = c.form.title ?? c.form.questions[0].words; return c.answers !== undefined ? chosen(c) : c.answer.startsWith(`${words}\n`) ? c.answer.slice(words.length + 1) : c.answer; };
  const chosen = (c) => (c.answers.form === "comchatx.confirm/1" ? (c.answers.confirmed ? W.asked().yes : W.asked().no) : told(c.answers.answers[0]));
  /**
   * × on a card that asks for an install declines it by the platform's own road, which tells cx. False where nothing is asked on the card
   * any more (its conversation is gone): it is then only put away, as any other card.
   */
  async function declined(c) {
    if (typeof board.answer !== "function") return false;
    try { await board.answer({ card: c.file }); return true; }
    catch (error) { if (error?.message === "no_question") return false; throw error; }
  }
  function card(c) {
    if (c.form !== undefined) {
      if (c.closing) askWords(c);
      let asked = S.asking.get(c.file);
      if (asked === undefined || asked.form !== JSON.stringify(c.form) || asked.lang !== Kit.lang) S.asking.set(c.file, asked = asking(c));
      return keep(`card:${c.file}`, [c.modified, c.level, asked.n, c.closing && drawnOf(c), S.busy.has(c.file), S.going.has(c.file), S.failed.has(c.file), S.unkept.has(c.file), S.levels === c.file, S.copied === c.file, seen(c), quotes(), whoKey()].join("|"), () => askingCard(c));
    }
    if (!c.lent || c.closing) askWords(c);
    return keep(`card:${c.file}`, [c.modified, c.level, Kit.lang, S.busy.has(c.file), S.going.has(c.file), S.failed.has(c.file), S.unkept.has(c.file), drawnOf(c), S.levels === c.file, S.copied === c.file, seen(c), quotes(), whoKey(), mayRetry()].join("|"), () => cardOf(c));
  }
  function cardOf(c) {
    const busy = S.busy.has(c.file), id = idOf(c.file);
    const failed = S.failed.has(c.file);
    // No 展开 — the card keeps its size, and the whole card is one press away on its own tab.
    // A card whose body shows no words closed (a picture alone, or none) draws no box for them: its title and day, as a card with no answer.
    const bare = c.ended === undefined && !c.asks && previewOf(c.body) === "";
    const words = c.lent ? [c.closing && wordsOf(c, { class: "t-words entry-body", dir: "auto" }), placeOf(c)] : !bare && wordsOf(c, { class: "t-words entry-body", dir: "auto" });
    const box = c.asks && !c.lent && fieldOf(c.file), field = box && box.querySelector("textarea");
    if (field) { field.disabled = busy; field.placeholder = W.reply(); field.setAttribute("aria-label", W.replyTo(c.title)); if (failed) field.setAttribute("aria-describedby", `${id}-fail`); else field.removeAttribute("aria-describedby"); }
    // An asking card's × comes after its answer and Send, so Tab meets them first; it is drawn at the card's corner all the same.
    const qs = c.lines.length > 0;
    return h("li", {}, h("article", { class: `entry t-card${c.asks ? " t-asks" : ""}${seen(c) ? "" : " t-new"}${qs ? " t-asked-on" : ""}${c.ended ? " t-ended" : ""}${bare ? " t-bare" : ""}${c.lent ? " t-lent" : ""}`, id, tabindex: "-1", "data-file": c.file, "aria-busy": S.going.has(c.file) && "true", style: qs ? `--t-qn: ${c.lines.length}` : undefined },
      qs && questionsOf(c),
      h("div", { class: "t-head" },
        h("h3", { class: "entry-title" }, nameOf(c)),
        acts(c)),
      meta(c),
      c.ended === undefined ? words : endedWords(c, "t-words entry-body"),
      keysOf(c),
      box,
      (failed || S.unkept.has(c.file)) && h("p", { class: "t-fail", id: `${id}-fail`, role: "alert" }, failed ? W.unsent() : W.unkept()),
      c.asks && markPress("out", W.dismiss(), W.dismissIt(c.title), () => void dismiss(c), busy, S.going.has(c.file))));
  }
  /** What the seller chose, as words: the own answer first, then the options chosen; a question passed is 未作答. */
  const told = (one) => (one === null || one === undefined ? W.unanswered() : [...(one.own === undefined ? [] : [one.own]), ...one.chosen].join(w(", ", "、")));
  /** The words the answer goes to cx in: each question over its answer, a confirm's title over its yes or no, so cx reads what was agreed to. */
  function answerWords(form, value) {
    if (form.form === "comchatx.confirm/1") return `${form.title}\n${value.confirmed ? W.asked().yes : W.asked().no}`;
    return form.questions.map((question, at) => `${question.words}\n${told(value.answers[at])}`).join("\n\n");
  }
  /**
   * A card that asks with options: the kit's questionnaire under its title, its time and mark between, × at its corner. The element is
   * kept for as long as the card waits in one language, so a draw of the page keeps what the seller chose. Every question skipped is
   * the card dismissed, and nothing is sent.
   */
  /**
   * The kit's questionnaire for a card; given what the seller sent and the board refused, it stands as they left it, each pick and their
   * own words put back through its own controls, on the last question, where they pressed.
   */
  let askings = 0;
  function asking(c, sent, alone = false) {
    const under = meta(c);
    const holder = c.closing && !alone ? h("div", { class: "t-under" }, under, wordsOf(c, { class: "t-words entry-body", dir: "auto" })) : under;
    const element = Kit.questions({ form: c.form, words: W.asked(), under: alone && once(c) ? undefined : holder, left: sent?.form === undefined ? leftOf(c) : undefined, leave: (what) => note(c.file, what && Object.fromEntries(c.form.questions.map((one, n) => [one.words, what[n]]).filter(([, words]) => words))), answer: (value) => {
      const now = S.cards.get(c.file) ?? c;
      if (value.answers !== undefined && value.answers.every((one) => one === null)) { void dismiss(now); return; }
      void answer(now, answerWords(now.form, value), value);
    } });
    const press = (name) => element.querySelector(`[data-focus="${name}"]`);
    const pick = (name) => { const input = press(name); if (input) { input.checked = true; input.dispatchEvent(new Event("change")); } };
    (sent?.answers ?? []).forEach((one, at) => {
      if (at > 0) press("next")?.click();
      for (const name of one?.chosen ?? []) pick(`o${c.form.questions[at].options.findIndex((option) => option.name === name)}`);
      if (one?.own !== undefined) { pick("other"); const own = press("own"); if (own) { own.value = one.own; own.dispatchEvent(new Event("input")); } }
    });
    // The question the kit draws at the top is the card's title press, its words kept: the kit draws it again at each pick and turn.
    const titled = () => {
      const title = element.querySelector(":scope > .entry-title");
      if (title === null) return;
      const name = title.querySelector(":scope > .t-name");
      title.replaceChildren(nameOf(S.cards.get(c.file) ?? c, name === null ? [...title.childNodes] : [...name.firstChild.childNodes]));
    };
    // On the card's own tab the card's title is the page's heading: a question that says the same again is there for a screen reader alone.
    if (alone) {
      const again = () => { const title = element.querySelector(":scope > .entry-title"); if (title !== null && [...title.childNodes].at(-1)?.textContent.trim() === c.title) title.classList.add("t-hide"); };
      again();
      new MutationObserver(again).observe(element, { childList: true });
    } else {
      titled();
      new MutationObserver((changes) => { if (changes.some((one) => [...one.addedNodes].some((node) => node.classList?.contains("entry-title")))) titled(); }).observe(element, { childList: true });
    }
    /**
     * The card's one draft, for whoever draws it beside this element: the question that stands there, what is picked in it and written under
     * its other answer. `pick` picks by place, `write` writes, `on` goes on or, at the last question, sends.
     */
    const draft = {
      at: () => Number(press("o0").name.split("-").at(-1)), picked: () => [...element.querySelectorAll('[data-focus^="o"]:checked')].map((one) => one.dataset.focus).filter((one) => one !== "other").map((one) => Number(one.slice(1))),
      own: () => press("own")?.value, pick: (n) => pick(n === undefined ? "other" : `o${n}`), write: (words) => { const own = press("own"); own.value = words; own.dispatchEvent(new Event("input")); }, on: () => press("main").click(),
      first: () => { while (press("previous")?.disabled === false) press("previous").click(); },
    };
    return { form: JSON.stringify(c.form), lang: Kit.lang, modified: c.modified, under, holder, element, draft, titled: alone ? () => {} : titled, alone, n: ++askings };
  }
  function askingCard(c) {
    const busy = S.busy.has(c.file), id = idOf(c.file), failed = S.failed.has(c.file);
    let asked = S.asking.get(c.file);
    // One element for as long as the card's questions are the same in one language: a rewrite of its words alone keeps it, and its time.
    if (asked === undefined || asked.alone || asked.form !== JSON.stringify(c.form) || asked.lang !== Kit.lang) S.asking.set(c.file, asked = asking(c));
    else { asked.under.replaceChildren(...meta(c).childNodes); asked.modified = c.modified; }
    if (c.closing) asked.holder.replaceChildren(asked.under, wordsOf(c, { class: "t-words entry-body", dir: "auto" }));
    asked.titled();
    const qs = c.lines.length > 0;
    return h("li", {}, h("article", { class: `entry t-card t-asks t-form${c.closing ? " t-closing" : ""}${seen(c) ? "" : " t-new"}${qs ? " t-asked-on" : ""}`, id, tabindex: "-1", "data-file": c.file, "aria-busy": S.going.has(c.file) && "true", style: qs ? `--t-qn: ${c.lines.length}` : undefined },
      qs && questionsOf(c), asked.element, moveMark(c), quoteMark(c), copyMark(c),
      (failed || S.unkept.has(c.file)) && h("p", { class: "t-fail", id: `${id}-fail`, role: "alert" }, failed ? W.unsent() : W.unkept()),
      markPress("out", W.dismiss(), W.dismissIt(c.title), () => void dismiss(c), busy, S.going.has(c.file))));
  }
  /**
   * A card's answer box is the chat's own, as the board hands every page one (`cxBoard.box`): one element for as long as the page lives,
   * so the browser keeps its words, caret and selection across a draw. Words that did not go stay in it.
   */
  const fieldOf = (file) => {
    if (S.fields.has(file)) return S.fields.get(file);
    S.fields.set(file, board.box({ placeholder: W.reply(), send: async (words) => {
      const c = S.cards.get(file), text = words.trim();
      if (c === undefined || text === "") return;
      if (!(await answer(c, text))) throw new Error("unsent");
    } }));
    put(file);
    return S.fields.get(file);
  };
  function goneOf(file) {
    const { title } = S.gone.get(file);
    return h("li", { "data-for": file }, h("p", { class: "t-gone" }, h("span", { dir: "auto" }, W.gone(title)), h("button", { type: "button", class: "t-quiet", disabled: S.busy.has(file), onclick: () => void undo(file) }, h("span", {}, W.undo()))),
      S.unkept.has(file) && h("p", { class: "t-fail", role: "alert" }, W.unkept()));
  }
  /** A card of 已处理: its title the press that opens it; a question said once, its answer under it; the day, what was done and the mark at its foot. */
  /** Whether a card's words are drawn by the board yet: none asked or come (-), refused (p), or the words as drawn. */
  const drawnOf = (c) => { const drawn = S.drawn.get(c.file); return drawn?.modified !== c.modified ? "-" : drawn.html ?? "p"; };
  /** Words as they read, for comparing: no picture, a link as its words, no heading, list or quote marks, no emphasis or code marks, one space. */
  const flat = (text) => text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[ \t]*(?:(?:#{1,6}|[-*+]|\d+[.)])[ \t]+|>[ \t]*)+/gm, "")
    .replace(/\*\*|__|~~|`|\*/g, "").replace(/\s+/g, " ").trim();
  /** Whether the card's words say its title again, so the open card cuts the title at two lines and no word of it is lost. */
  const saidAgain = (c) => c.title !== "" && flat(c.body).includes(flat(c.title));
  /**
   * The words a closed card shows of its body: of code its line, and none of a rule or a picture, which wait for the open card, nor of a heading
   * that stands right before one of those, as the card's rules hide them. Read from the body as written, so it holds before its drawing comes.
   */
  function previewOf(body) {
    const lines = body.split(/\r?\n/), kept = [];
    let fence, blank = true;
    for (let at = 0; at < lines.length; at++) {
      const line = lines[at], mark = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence !== undefined) { if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) fence = undefined; else kept.push(codeLine(line)); continue; }
      if (mark !== undefined) { fence = mark; continue; }
      const empty = line.trim() === "";
      if (/^(?: {4}|\t)/.test(line) && !empty && blank) { kept.push(codeLine(line)); continue; }
      blank = empty;
      kept.push(/^[ \t]*(?:[-*_][ \t]*){3,}$/.test(line) ? null : line.replace(/!\[[^\]]*\]\([^)]*\)/g, ""));
    }
    // A heading with nothing but a blank between it and a rule is hidden with it.
    const out = kept.filter((line, at) => line !== null && !(/^[ \t]*#{1,6}[ \t]/.test(line) && kept.slice(at + 1).find((one) => one === null || one.trim() !== "") === null));
    return flat(out.join("\n"));
  }
  /** The person's own words over the whole card, as text: two lines of each, and a press opens the rest. */
  const unfolded = new Set();
  const askedAbove = (c) => c.lines.length > 0 && h("ul", { class: "t-qs" }, c.lines.map((one, n) => {
    const key = `${c.file}/${n}`, words = h("button", { type: "button", class: "t-q-words", "aria-expanded": String(unfolded.has(key)), onclick: () => { if (!unfolded.delete(key)) unfolded.add(key); words.setAttribute("aria-expanded", String(unfolded.has(key))); } }, h("span", { class: "t-hide" }, W.youAsked()), flat(one));
    return h("li", { class: "t-q", dir: "auto" }, words);
  }));
  /** The questions of a card drawn whole: one element for as long as they are the same in one language. */
  function askedOf(c) {
    const asked = S.asking.get(c.file);
    if (asked?.alone === true && asked.form === JSON.stringify(c.form) && asked.lang === Kit.lang) return asked;
    S.asking.set(c.file, asking(c, undefined, true));
    return S.asking.get(c.file);
  }
  function aloneOf(c) {
    const busy = S.busy.has(c.file), id = idOf(c.file), failed = S.failed.has(c.file), open = c.done === undefined;
    const fail = (failed || S.unkept.has(c.file)) && h("p", { class: "t-fail", id: `${id}-fail`, role: "alert" }, failed ? W.unsent() : W.unkept());
    if (open && c.form !== undefined) {
      const asked = askedOf(c);
      asked.under.replaceChildren(...meta(c).childNodes);
      // The whole card: its title and its words, and its question under them.
      return h("article", { class: `t-page t-asks t-form t-card${once(c) ? " t-once" : ""}`, id, tabindex: "-1", "data-file": c.file, "aria-labelledby": `${id}-title` },
        c.closing && askedAbove(c),
        h("div", { class: "t-page-head" },
          h("h1", { class: saidAgain(c) ? "t-page-title t-twice" : "t-page-title", id: `${id}-title`, dir: "auto" }, c.title),
          markPress("out", W.dismiss(), W.dismissIt(c.title), () => void dismiss(c), busy, S.going.has(c.file))),
        once(c) && asked.under, c.closing && wordsOf(c, { class: "t-page-words", dir: "auto" }, true),
        asked.element, fail);
    }
    const box = open && c.asks && !c.lent && fieldOf(c.file), field = box && box.querySelector("textarea");
    if (field) { field.disabled = busy; field.placeholder = W.reply(); field.setAttribute("aria-label", W.replyTo(c.title)); }
    const done = !open && h("div", { class: "t-meta" }, h("span", { class: "t-level" }, bars(c.level)), h("span", { class: "t-when" }, who(c.by), W.at(W.how[c.done](), day(c.doneAt))));
    return h("article", { class: `t-page t-card${c.asks ? " t-asks" : ""}`, id, tabindex: "-1", "data-file": c.file, "aria-labelledby": `${id}-title` },
      askedAbove(c),
      h("div", { class: "t-page-head" },
        h("h1", { class: saidAgain(c) ? "t-page-title t-twice" : "t-page-title", id: `${id}-title`, dir: "auto" }, c.title),
        open && (c.asks ? markPress("out", W.dismiss(), W.dismissIt(c.title), () => void dismiss(c), busy, S.going.has(c.file)) : markPress("tick", W.tick(), W.tickIt(c.title), () => void tick(c), busy))),
      open ? meta(c) : done,
      c.lent ? [c.closing && wordsOf(c, { class: "t-page-words", dir: "auto" }, true), placeOf(c)] : c.form !== undefined && !c.closing ? false : c.ended === undefined ? wordsOf(c, { class: "t-page-words", dir: "auto" }, true) : endedWords(c, "t-page-words"),
      open && keysOf(c),
      !open && c.done === "answered" && c.answer && h("p", { class: "t-yours", dir: "auto" }, answerLine({ ...c, answer: saidOn(c) })),
      !open && c.did !== "" && h("p", { class: "t-yours", dir: "auto" }, c.did),
      box, fail,
      !open && c.done === "dismissed" && !c.lent && h("p", { class: "t-gone" }, h("button", { type: "button", class: "t-quiet", disabled: busy, onclick: () => void undo(c.file) }, h("span", {}, W.undo()))));
  }
  /** Whether a card's answer has outgrown the box's resting size, measured as it is typed and at each drawing. */
  function long(card) { const field = card.querySelector(".cx-box textarea"); if (!field) return; field.dataset.rest ??= field.value === "" ? String(field.offsetHeight) : ""; card.classList.toggle("t-long", field.dataset.rest !== "" && field.offsetHeight > Number(field.dataset.rest) + 1); }
  page.addEventListener("input", (event) => { const card = event.target.closest?.(".entry.t-card"); if (card) long(card); });
  return {
    words: W, tip: () => tipFor,
    GLYPH, aloneOf, askedOf, answerWords, flat, front, asking, clock, declining: dismiss, marked, previewOf, stamped, placeOf, answerLine, askWords, bars, card, day, drawnOf, endedWords, fit, goneOf, idOf, json, long, mark, mayRetry,
    moved, questionsOf, quiet, readCard, sameAsk, sentFrom, showTip, told, w, who, whoKey, wordsOf, zh
  };
};
  /** This part's own card: a later file of the page, an older copy among them, may set the name again. */
  const cxInboxCard = window.cxInboxCard;
  /**
   * By tab, what the page's cards put in the chat's box, and what was typed on one and not sent: kept for the page, as an element drawn anew has none
   * of it. The file of unsent words is the Inbox's own page's: loaded again, this page has none of them. And the cards being marked.
   */
  const DRAFTED = {}, TYPED = {}, MARKING = new Set();
  /**
   * What the page's cards read of the board waits its turn in one queue, `AT_ONCE` out at once whatever the page draws: the board refuses a page's
   * asks past 32, and a card refused stood empty until the board's next word. Cards that ask at the same moment share one list and one read of each
   * file, as the rows of Scheduled Tasks do.
   */
  const AT_ONCE = 8, turns = [], asking = new Map();
  let out = 0;
  const inTurn = async (ask) => {
    if (out < AT_ONCE) out += 1; else await new Promise((go) => { turns.push(go); });
    try { return await ask(); } finally { if (turns.length > 0) turns.shift()(); else out -= 1; }
  };
  const shared = (board, tab) => {
    let one = asking.get(tab);
    if (one === undefined) {
      const files = new Map();
      const read = (file) => { if (!files.has(file)) files.set(file, inTurn(() => board.read({ tab, file }))); return files.get(file); };
      one = { read, listed: Promise.resolve().then(() => { asking.delete(tab); return inTurn(() => board.list({ tab })); }) };
      asking.set(tab, one);
    }
    return one;
  };
  function place(where, tab, file, whole) {
    const outer = window.cxBoard, { h } = Kit;
    // The board as the card asks it, each file named with the Inbox's tab. Moving a card to the organisation is the Inbox's own command.
    const board = Object.create(outer, Object.getOwnPropertyDescriptors({
      read: (name) => outer.read({ tab, file: name }), write: (name, text) => outer.write({ tab, file: name }, text), command: undefined,
      send: (words, given) => outer.send(words, given === undefined ? undefined : { tab, ...given }),
      quote: (given) => outer.quote({ ...given, tab }), open: async (given) => { if (where.dispatchEvent(new CustomEvent("cx-card-open", { bubbles: true, cancelable: true, detail: { tab, file: given.file } }))) await outer.show(tab, { file: given.file }); },
    }));
    const S = { cards: new Map(), view: whole ? "card" : "now", alone: whole ? file : undefined, gone: new Map(), failed: new Set(), unkept: new Set(), going: new Set(), back: new Set(), busy: new Set(), fields: new Map(), asking: new Map(), drawn: new Map(), drawing: new Set(), drafted: DRAFTED[tab] ??= new Map() };
    const typed = TYPED[tab] ??= new Map(), put = (one) => { const words = typed.get(one), field = S.fields.get(one)?.querySelector("textarea"); if (field && typeof words === "string") { field.value = words; field.dispatchEvent(new Event("input", { bubbles: true })); } };
    /** File → its time as the seller opened the card, by the Inbox's own pages, which alone write it. */
    let opened = {}, openedAt;
    const list = h("ul"), heard = h("p", { class: "t-heard", role: "status" }), kept = new Map(), waiting = () => [...S.cards.values()].filter((c) => c.done === undefined);
    const { aloneOf, card, fit, goneOf, json, long, readCard, sentFrom } = cxInboxCard({
      S, tab, board, page: where, draw, waiting, waitingAll: waiting, mine: new Set(), opened: new Map(), own: new Map(), seenDone: new Set(), stay: new Set(), DRAWING: 1, before: () => 0,
      carry: () => {}, keepOpened: () => {}, see: () => {}, seen: (c) => opened[c.file] === c.modified, thenNone: (words) => words, sayIt: (words) => { heard.textContent = words; }, focusAfter: () => where.focus({ preventScroll: true }),
      note: (one, words) => { if (words === undefined) typed.delete(one); else typed.set(one, words); }, put, leftOf: (c) => c.form.questions?.map((one) => (one.own === false ? "" : typed.get(c.file)?.[one.words] ?? "")),
      keep: (name, key, make) => { if (kept.get(name)?.key !== key) kept.set(name, { key, el: make() }); return kept.get(name).el; },
    });
    function draw() {
      // Read first: a card drawn again takes the kept answer box out of the page, and the focus goes with it.
      const typing = where.contains(document.activeElement) ? document.activeElement : undefined;
      const c = S.cards.get(file), state = S.gone.has(file) ? "undo" : c === undefined ? "" : c.done === undefined ? "waits" : "done";
      const made = state === "undo" ? goneOf(file) : state !== "waits" ? undefined : whole ? h("li", {}, aloneOf(c)) : card(c);
      if (made === undefined || list.firstChild !== made) list.replaceChildren(...(made === undefined ? [] : [made]));
      if (typing?.isConnected && document.activeElement !== typing) typing.focus({ preventScroll: true });
      for (const one of list.querySelectorAll(".entry.t-card.t-asks")) long(one);
      for (const box of list.querySelectorAll(".entry.t-card.t-form > .kit-asked > .kit-options")) fit(box);
      if (where.dataset.state !== state) { where.dataset.state = state; where.dispatchEvent(new CustomEvent("cx-card-change", { bubbles: true, detail: { tab, file, state } })); }
    }
    /** The card's file, read when the tab's list says it changed. One that did not come is asked for at the board's next word; a press under way ends first. */
    async function load() {
      if (!where.isConnected || S.busy.has(file)) return;
      try {
        const { listed, read } = shared(outer, tab), rows = await listed, [row, marks] = [file, "inbox-opened.json"].map((name) => rows.find((one) => one.file === name)), was = S.cards.get(file);
        if (marks !== undefined && marks.modified !== openedAt) await read(marks.file).then((text) => { opened = json(text) ?? {}; openedAt = marks.modified; if (was !== undefined) draw(); }, () => {});
        if (row !== undefined && was?.modified === row.modified) return;
        const text = row === undefined ? undefined : await read(file);
        if (S.busy.has(file) || S.cards.get(file) !== was) return;
        if (row === undefined) S.cards.delete(file); else S.cards.set(file, readCard(file, row.modified, text));
        if (S.cards.get(file)?.done !== undefined && !S.gone.has(file)) typed.delete(file);
        draw();
      } catch { /* as said */ }
    }
    where.tabIndex = -1;
    where.addEventListener("input", (event) => { if (event.target.closest(".cx-box")) typed.set(file, event.target.value); });
    where.append(list, heard);
    outer.on("files", (given) => { if (!Array.isArray(given?.files) || given.files.some((one) => one.tab === tab && [file, "inbox-opened.json"].includes(one.file))) void load(); });
    // Words this page put in the chat's box for the card were sent from it; the platform tells no other page. One of the card's elements marks it, also one drawn
    // since, with the words the page kept, or with none where it kept none.
    outer.on("sent", (given) => {
      const c = S.cards.get(file), key = `${tab}/${file}`;
      if (given?.tab !== tab || given.card !== file || c === undefined || c.done !== undefined || S.busy.has(file) || MARKING.has(key)) return;
      MARKING.add(key);
      void sentFrom(c).finally(() => MARKING.delete(key));
    });
    outer.on("context", () => { if (where.isConnected) draw(); });
    void load();
  }
  // ---- The card of a list ----
  /** How long what was settled can be taken back. An answer waits that long behind the page and only then goes to cx; ✓ and × tell cx nothing. */
  const HOLD_MS = 10_000;
  /** How long until a file that was not read or not written is tried again. */
  const AGAIN_MS = 5000;
  /** How long a card stands as answered with no mark in its file, once cx has the answer. */
  const MARKED_MS = 30_000;
  const OPENED = "inbox-opened.json", NAMED = "inbox-sources.json", UNSENT = "inbox-unsent.json";
  const word = (en, cn) => (Kit.lang === "zh" ? cn : en);
  const HOW = { answered: () => word("Answered", "已回答"), read: () => word("Done", "已完成"), dismissed: () => word("Dismissed", "已忽略"), unanswered: () => word("Not answered", "未作答"), later: () => word("Put off", "已延后") };
  const LATER = ["M12 5.5a7 7 0 1 0 0 14a7 7 0 0 0 0-14z", "M12 9v3.8l2.6 1.6", "M4 6.5l2.8-2.6", "M20 6.5l-2.8-2.6"];
  const isoOf = (one) => `${one.getFullYear()}-${String(one.getMonth() + 1).padStart(2, "0")}-${String(one.getDate()).padStart(2, "0")}`;
  const dayAfter = (from = 0) => { const one = new Date(); one.setDate(one.getDate() + from); return isoOf(one); };
  /**
   * A card put off: `later` in its head, a day or `someday`. Until that day it stands apart, neither unread nor counted. From then on it is a card like
   * any other, in the order as if written that day; it is unread by itself, since the press that put it off wrote its file, and nothing opened since.
   */
  const laterOf = (text) => /^later:[ \t]*["']?(\d{4}-\d\d-\d\d|someday)["']?[ \t]*\r?$/m.exec(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text ?? "")?.[1] ?? "")?.[1];
  const isOff = (c) => { const day = c.done === undefined ? laterOf(c.text) : undefined; return day === "someday" || (day !== undefined && day > dayAfter()); };
  const LINES = `
  ${PART}[as="row"], ${PART}[as="brief"] { --m-key: #1B242010; --m-key-hover: #1B24201E; --m-high: 1.75rem; --m-note: 0.8125rem; display: block; font-size: var(--size-small); line-height: var(--leading-small); }
  [data-theme="dark"] ${PART}:is([as="row"], [as="brief"]) { --m-key: #EDE8DC2B; --m-key-hover: #EDE8DC3E; }
  .m-it { position: relative; margin: 0 var(--space-4); border-radius: var(--radius); }
  .m-it button { margin: 0; border: none; color: var(--ink); font: inherit; cursor: pointer; }
  .m-line { display: flex; align-items: center; gap: var(--space-4); min-width: 0; }
  .m-it > .m-line { position: relative; padding-inline-end: calc(var(--m-high) + var(--space-3) + var(--space-4)); }
  .m-it.m-tell > .m-line { height: 2.25rem; padding-inline-start: var(--space-6); }
  .m-it > .m-line::before { content: ""; position: absolute; left: var(--space-2); width: 6px; height: 6px; border-radius: var(--radius-round); background: transparent; }
  .m-it.m-unread > .m-line::before { background: var(--ink); }
  .m-t { flex: 0 1 auto; min-width: 0; padding: 0; background: none; text-align: start; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .m-it .m-t:hover { background: none; }
  .m-it.m-unread .m-t { font-weight: var(--weight-strong); }
  .m-t::after { content: ""; position: absolute; inset: 0; }
  .m-snip { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--quiet); }
  .m-about, .m-when, .m-due { flex: none; color: var(--quiet); font-size: var(--m-note); font-variant-numeric: tabular-nums; }
  .m-when { min-width: 3.5rem; text-align: end; }
  .m-due.m-soon { color: var(--ink); font-weight: var(--weight-strong); }
  .m-it .t-bars { flex: none; width: .875rem; height: .875rem; }
  .m-acts { position: absolute; z-index: 1; right: var(--space-3); top: calc(50% - var(--m-high) / 2); display: flex; }
  .m-it .m-key { display: inline-flex; align-items: center; justify-content: center; width: var(--m-high); height: var(--m-high); padding: 0; border-radius: var(--radius); background: none; color: var(--quiet); }
  .m-it .m-key:hover { background: var(--float-hover); color: var(--ink); }
  .m-key .icon { width: 1rem; height: 1rem; }
  .m-it .m-hid { display: none; }
  ${PART}[data-menu] .m-hid { display: inline-flex; }
  ${PART}[data-menu] .m-when { visibility: hidden; }
  .t-page-head > [data-later] { margin-inline-start: auto; }
  .t-page-head > [data-later] + .t-mark { margin-inline-start: 0; }
  .m-menu { position: fixed; z-index: 9; min-width: 12rem; box-sizing: border-box; padding: var(--space-2); border: 1px solid var(--float-edge, var(--line)); border-radius: var(--radius-box, var(--radius-large)); background: var(--raised); color: var(--ink); font-size: var(--size-small); }
  .m-menu button { border: none; background: none; color: inherit; font: inherit; cursor: pointer; }
  .m-menu button:hover:not(:disabled) { background: var(--float-hover); }
  .m-menu > button { display: flex; align-items: center; gap: var(--space-6); width: 100%; min-height: var(--space-8); padding: 0 var(--space-4); border-radius: var(--radius); text-align: start; }
  .m-menu .m-n { margin-inline-start: auto; color: var(--quiet); font-variant-numeric: tabular-nums; }
  .m-month { padding: 0 var(--space-2) var(--space-2); }
  .m-mh { display: flex; align-items: center; justify-content: space-between; height: 2.25rem; font-weight: var(--weight-strong); }
  .m-mh > .m-turn, .m-days > .m-day { width: var(--space-8); height: var(--space-8); padding: 0; border-radius: var(--radius); }
  .m-turn .icon { width: 1rem; height: 1rem; }
  .m-days { display: grid; grid-template-columns: repeat(7, var(--space-8)); row-gap: var(--space-1); text-align: center; font-variant-numeric: tabular-nums; }
  .m-wd { color: var(--quiet); font-size: var(--size-caption); line-height: var(--space-7); }
  .m-menu button:disabled { color: var(--quiet); opacity: 0.5; background: none; cursor: default; }
  .m-it:is(:hover, :focus-within) .m-hid { display: inline-flex; }
  .m-it:has(.m-hid):is(:hover, :focus-within) .m-when { visibility: hidden; }
  .m-it.m-tell:hover, .m-it.m-brief:hover { background: var(--hover); }
  ${PART}[on] > .m-it { background: var(--wash); }
  .m-it.m-ask { margin: 0 var(--space-5) var(--space-3); padding: var(--space-4) var(--space-4) var(--space-5); background: var(--raised); border: 1px solid var(--line); border-radius: 8px; }
  .m-it.m-ask > .m-line { height: 1.75rem; padding-inline-start: var(--space-4); padding-inline-end: calc(var(--m-high) + 1px); }
  .m-it.m-ask .m-acts { right: calc(-1 * var(--space-3) - 1px); }
  .m-it.m-ask > .m-line::before { left: -3px; }
  .m-it.m-ask .m-t { font-size: var(--size-body); }
  .m-it.m-ask:hover { border-color: var(--edge); }
  ${PART}[on] > .m-it.m-ask { background: var(--raised); border-color: var(--edge); box-shadow: inset 0 0 0 1px var(--edge); }
  .m-choices { position: relative; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin: var(--space-3) 0 0 var(--space-4); }
  .m-it .m-choice { display: inline-flex; align-items: center; gap: var(--space-4); max-width: 100%; height: var(--space-8); padding: 0 var(--space-5); border-radius: var(--radius); background: var(--m-key); white-space: nowrap; overflow: hidden; }
  .m-choice > b { font-weight: var(--weight-strong); }
  .m-choice > small { min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: var(--m-note); opacity: .78; }
  .m-it .m-choice:hover { background: var(--act); color: var(--act-ink); }
  .m-choice:hover > small { opacity: 1; }
  .m-it .m-choice[aria-pressed="true"] { background: var(--act-wash); box-shadow: inset 0 0 0 1px var(--act); color: var(--ink); }
  .m-it .m-choice.m-go { background: var(--act); color: var(--act-ink); font-weight: var(--weight-strong); }
  .m-it .m-choice.m-other { background: none; color: var(--quiet); }
  .m-it .m-choice.m-other:hover { background: var(--m-key-hover); color: var(--ink); }
  .m-step { color: var(--quiet); font-variant-numeric: tabular-nums; }
  .m-asked { margin-inline-end: var(--space-3); overflow-wrap: anywhere; }
  .m-own { flex: 1 1 14rem; display: flex; }
  .m-own > input { flex: 1; min-width: 0; height: var(--space-8); box-sizing: border-box; padding: 0 var(--space-5); border: 1px solid var(--edge); border-radius: var(--radius); background: var(--ground); color: var(--ink); font: inherit; }
  .m-own > input:focus { outline: 2px solid var(--act); outline-offset: -1px; }
  .m-keys { position: relative; z-index: 1; flex: none; display: flex; gap: var(--space-2); }
  .m-it .m-keys > .m-choice { height: var(--m-high); padding: 0 var(--space-4); }
  .m-keys > .m-choice > b { font-weight: var(--weight-regular); }
  .m-it.m-brief > .m-line { height: 2.5rem; padding-inline: var(--space-6) var(--space-3); }
  .m-it.m-brief .m-t { flex: 1 1 auto; }
  .m-it.m-long > .m-line { height: auto; align-items: flex-start; padding-block: var(--space-2); }
  .m-it.m-long > .m-line::before { top: 11px; }
  .m-it.m-long .m-t { white-space: normal; }
  .m-it.m-brief.m-long > .m-line { padding-block: var(--space-3); min-height: 1.75rem; }
  .m-it.m-brief.m-long .m-t { padding-block: var(--space-2); }
  .m-it.m-brief.m-long > .m-line::before { top: 17px; }
  .m-fail { margin: var(--space-2) 0 var(--space-3) var(--space-6); color: var(--bad); }
  /* What was just settled: one line in the card's place. */
  .m-it.m-gone > .m-line { height: 2.25rem; padding-inline: var(--space-6) var(--space-3); color: var(--quiet); }
  .m-gone .m-what { flex: 1; display: flex; min-width: 0; white-space: pre; }
  .m-gone .m-which { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--ink); }
  .m-gone .m-what > b { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; font-weight: var(--weight-strong); color: var(--ink); }
  .m-gone.m-over :is(.m-which, .m-what > b) { color: var(--quiet); }
  .m-it .m-undo { flex: none; position: relative; z-index: 1; display: inline-flex; align-items: center; gap: var(--space-3); height: var(--m-high); padding: 0 var(--space-4); border-radius: var(--radius); background: var(--m-key); }
  .m-it .m-undo.m-hid { display: none; background: none; }
  .m-it:is(:hover, :focus-within) .m-undo.m-hid { display: inline-flex; }
  .m-it .m-undo:hover { background: var(--m-key-hover); }
  .m-ring { flex: none; width: .875rem; height: .875rem; rotate: -90deg; fill: none; stroke: currentColor; stroke-width: 2; }
  .m-ring > circle { opacity: .22; }
  .m-ring > .m-left { opacity: 1; stroke-dasharray: 100; animation: m-left ${HOLD_MS}ms linear both; }
  @keyframes m-left { to { stroke-dashoffset: -100; } }
  @media (prefers-reduced-motion: reduce) { .m-ring > .m-left { animation-timing-function: steps(4, end); } }
  /* In a narrow place a title takes two lines, a question's as many as it has. */
  ${PART}[tight] .m-it { margin-inline: var(--space-3); }
  ${PART}[tight] .m-tell > .m-line { height: auto; min-height: 2.25rem; padding: var(--space-3) calc(var(--m-high) + var(--space-3)) var(--space-3) var(--space-6); align-items: flex-start; }
  ${PART}[tight] .m-tell > .m-line::before { top: 13px; }
  ${PART}[tight] .m-tell .m-t { flex: 1; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
  ${PART}[tight] .m-tell .m-when { min-width: 0; }
  ${PART}[tight] .m-tell .m-acts { right: 0; top: var(--space-1); }
  ${PART}[tight] .m-it.m-ask { margin: 0 var(--space-4) var(--space-4); padding: var(--space-4); }
  ${PART}[tight] .m-ask > .m-line { height: auto; min-height: 1.75rem; align-items: flex-start; padding-block: var(--space-1); }
  ${PART}[tight] .m-ask > .m-line::before { top: 11px; }
  ${PART}[tight] .m-ask .m-t { flex: 1; white-space: normal; }
  ${PART}[tight] .m-ask .m-keys { flex-wrap: wrap; margin: var(--space-2) 0 var(--space-2) var(--space-4); }
  ${PART}[tight] :is(.m-snip, .m-about) { display: none; }
  @media (pointer: fine) {
    ${PART}[tight] .m-tell > .m-line { padding-inline-end: var(--space-4); }
    ${PART}[tight] .m-tell:not(:hover, :focus-within) .m-acts { opacity: 0; }
    ${PART}[tight] .m-tell:is(:hover, :focus-within) > .m-line > :is(.m-when, .m-due) { visibility: hidden; }
  }
  /* 撤销 beside it says already that it is settled: the room is the title's. */
  ${PART}[tight] .m-gone:not(.m-over) .m-how { display: none; }
  .m-meta { display: flex; align-items: center; gap: var(--space-3); margin-inline-start: var(--space-4); }
  @media (pointer: coarse) { .m-it.m-ask .m-hid { display: inline-flex; } }
`;
  const SVG = "http://www.w3.org/2000/svg";
  /** The time that is left, as a ring that runs out clockwise. Drawn anew, it goes on from where it was. */
  function ring(until) {
    const svg = document.createElementNS(SVG, "svg");
    for (const [name, value] of [["viewBox", "0 0 16 16"], ["class", "m-ring"], ["aria-hidden", "true"]]) svg.setAttribute(name, value);
    for (const left of [false, true]) {
      const one = document.createElementNS(SVG, "circle");
      for (const [name, value] of Object.entries({ cx: 8, cy: 8, r: 6, pathLength: 100 })) one.setAttribute(name, value);
      if (left) { one.setAttribute("class", "m-left"); one.style.animationDelay = `${until - HOLD_MS - Date.now()}ms`; }
      svg.append(one);
    }
    return svg;
  }
  const HOUSES = new Map();
  /**
   * What the cards of one tab share on a page: each card as its file has it, what was just settled, what was typed and not sent. A line of the
   * list and the card opened beside it are two elements of one card, and draw from here.
   */
  function houseOf(tab, own) {
    if (HOUSES.has(tab)) return HOUSES.get(tab);
    const outer = window.cxBoard, { h, icon } = Kit;
    const board = own ? outer : Object.create(outer, Object.getOwnPropertyDescriptors({
      read: (name) => outer.read({ tab, file: name }), write: (name, text, ...more) => outer.write({ tab, file: name }, text, ...more), command: undefined,
      send: (words, given) => outer.send(words, given === undefined ? undefined : { tab, ...given }), quote: (given) => outer.quote({ ...given, tab }),
      unsend: outer.unsend === undefined ? undefined : (given) => outer.unsend({ tab, ...given }),
    }));
    const S = { cards: new Map(), view: "now", gone: new Map(), failed: new Set(), unkept: new Set(), going: new Set(), back: new Set(), busy: new Set(), fields: new Map(), asking: new Map(), drawn: new Map(), drawing: new Set(), drafted: new Map() };
    /** File → `{ how, said, words, answers, since, until, over, ready, back }`: what was just settled. `until` where it can be taken back. */
    const held = new Map(), els = new Map(), opened = new Map(), typed = new Map(), drawn = new WeakSet();
    /** File → `changed` or `late`: a question that was another by the time its answer went, or was to go. */
    const other = new Map();
    let writing = Promise.resolve();
    const json = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
    const inTurn = (work) => (writing = writing.then(work).catch(() => {}));
    /** What a file beside the cards keeps, nothing where there is none. A read refused is no empty file: it throws. */
    const keptIn = async (name) => { const kept = json(await board.read(name).catch((error) => { if (error?.message !== "no_file") throw error; return "{}"; })); return kept !== null && typeof kept === "object" && !Array.isArray(kept) ? kept : {}; };
    /**
     * Writes what `map` has for the files owed into the file `nameOf` names, joined to what it holds now, and never over what was not read.
     * They are owed until the file holds them: a read or a write refused is tried again.
     */
    function keeper(nameOf, map) {
      const owed = new Set();
      let rest;
      const write = () => { clearTimeout(rest); return inTurn(async () => {
        const name = nameOf(), going = [...owed].map((file) => [file, map.get(file)]);
        if (name === undefined || going.length === 0) return;
        try {
          for (let tries = 0; ; tries += 1) {
            const at = (await board.list()).find((one) => one.file === name)?.modified ?? 0, was = await keptIn(name);
            try { await board.write(name, `${JSON.stringify({ ...was, ...Object.fromEntries(going) })}\n`, { at }); break; } catch (error) { if (error?.message !== "moved" || tries === 3) throw error; }
          }
        } catch { clearTimeout(rest); rest = setTimeout(write, AGAIN_MS); return; }
        if (nameOf() === name) for (const [file, what] of going) if (map.get(file) === what) owed.delete(file);
      }); };
      return { owed, write, owe(file, ms) { owed.add(file); clearTimeout(rest); if (ms === 0) void write(); else rest = setTimeout(write, ms); } };
    }
    const seen = (c) => opened.get(c.file) === c.modified;
    // The files the Inbox keeps beside its cards are its own page's to write.
    const openedKept = keeper(() => OPENED, opened);
    const open = (file, modified) => { opened.set(file, modified); if (own) openedKept.owe(file, 0); };
    /** On the organisation's board the members share the tab's files, and what one has not sent is no other's: a file for each, none until the board says who looks. */
    const unsentFile = () => (board.context?.board !== "organization" ? UNSENT : board.context.person === undefined ? undefined : `inbox-unsent-${board.context.person}.json`);
    let unsentFrom;
    const drafts = keeper(() => unsentFrom, typed);
    /** The words kept for who looks, put on the cards but where this page has its own to write. */
    function takeUnsent() {
      const name = unsentFile();
      if (!own || name === undefined || name === unsentFrom) return;
      // Another person's from here: what the one before typed is theirs.
      if (unsentFrom !== undefined) { typed.clear(); drafts.owed.clear(); S.asking.clear(); S.fields.clear(); }
      unsentFrom = name;
      void inTurn(async () => {
        let kept;
        try { kept = await keptIn(name); } catch { if (unsentFrom === name) { unsentFrom = undefined; setTimeout(takeUnsent, AGAIN_MS); } return; }
        if (unsentFrom !== name) return;
        for (const [file, words] of Object.entries(kept)) if (!drafts.owed.has(file) && !S.busy.has(file)) { typed.set(file, words); put(file); if (typeof words === "object") S.asking.delete(file); }
        if (drafts.owed.size > 0) void drafts.write();
        draw();
      });
    }
    const note = (file, words) => {
      if (JSON.stringify(typed.get(file)) === JSON.stringify(words)) return;
      typed.set(file, words);
      if (own) drafts.owe(file, 600);
    };
    const put = (file) => { const words = typed.get(file), field = S.fields.get(file)?.querySelector("textarea"); if (field && typeof words === "string") { field.value = words; field.dispatchEvent(new Event("input", { bubbles: true })); } };
    const nothing = () => {};
    const card = cxInboxCard({
      S, tab, board, page: h("div"), draw, settle, seen, note, put, waiting: () => [], waitingAll: () => [], before: () => 0, focusAfter: nothing, sayIt: nothing, thenNone: (words) => words, see: nothing, keep: nothing,
      mine: new Set(), own: new Map(), opened, seenDone: new Set(), stay: new Set(), DRAWING: 1, keepOpened: nothing, carry: (file, from, to) => { if (opened.get(file) === from) open(file, to); },
      leftOf: (c) => c.form.questions?.map((one) => (one.own === false || typeof typed.get(c.file) !== "object" ? "" : typed.get(c.file)?.[one.words] ?? "")),
    });
    const { GLYPH, aloneOf, askedOf, answerWords, asking, bars, clock, day, declining, drawnOf, front, mark, marked, mayRetry, moved, previewOf, readCard, sameAsk, stamped, told, whoKey } = card;

    // ---- Settled, and taken back ----
    /**
     * Whether it can be taken back (`undo`); an answer cx has, which the card's file does not say yet (`sent`); settled, its time gone (`over`). The
     * Inbox's extension marks an answered card where cx receives the answer, and nobody else does: until then the board's list of what waits says so.
     */
    const stateOf = (file) => { const one = held.get(file); return one !== undefined ? (one.over ? "over" : one.until === undefined || one.until <= Date.now() || one.gone ? "sent" : "undo") : S.cards.get(file)?.done === undefined ? "waits" : "done"; };
    const waits = (file) => (board.context?.held ?? []).find((one) => (one.tab ?? tab) === tab && one.card === file);
    /** From here it can be taken back until `until`; then the line drops its 撤销 and stays where it is until the list is at rest. */
    function runs(file, one, until) { one.until = until; setTimeout(() => { if (held.get(file) !== one || one.back) return; if (one.how !== "answered") one.over = true; draw(); }, Math.max(0, until - Date.now()) + 1); }
    /** An answer that is on its way, or gone: its card stands as answered, whatever its file says. */
    function answered(c, one) { one.card = c; S.cards.set(c.file, readCard(c.file, c.modified, stamped(marked(c.text, { done: "answered", at: one.since, answer: one.words, answers: one.answers }), c.at))); }
    /** cx has it. Where no mark comes, nobody marks here, or the question was another by then: the card says again what its file says. */
    function went(file) {
      const one = held.get(file);
      if (one === undefined || one.how !== "answered" || one.gone || one.over) return;
      one.gone = true;
      setTimeout(() => { if (held.get(file) === one && !one.over) { held.delete(file); S.cards.set(file, one.card); if (one.form !== undefined && JSON.stringify(one.form) !== JSON.stringify(one.card.form)) other.set(file, "late"); draw(); } }, MARKED_MS);
      draw();
    }
    async function settle(c, how, words, answers) {
      const file = c.file;
      if (S.busy.has(file) || held.has(file)) return false;
      let ready;
      const said = how === "later" ? (words === "someday" ? undefined : dayWords(words)) : answers === undefined ? words : answers.form === "comchatx.confirm/1" ? told({ chosen: [card.words.asked()[answers.confirmed ? "yes" : "no"]] }) : answers.answers.map(told).join(word(", ", "，"));
      const one = { how, said, words, answers, form: c.form, card: c, since: Date.now(), ready: new Promise((then) => { ready = then; }) }, wasSeen = seen(c);
      for (const set of [S.failed, S.unkept, other]) set.delete(file);
      held.set(file, one); S.busy.add(file);
      runs(file, one, one.since + HOLD_MS);
      if (how === "answered") answered(c, one); else if (how === "later") S.cards.set(file, readCard(file, c.modified, putting(c.text, words))); else moved(c, how);
      draw();
      const end = (result) => { S.busy.delete(file); ready(); draw(); return result; };
      /** The card stands as it was before the press, what was chosen or written on it with it. */
      const back = () => { held.delete(file); S.cards.set(file, c); if (answers !== undefined && c.form !== undefined) S.asking.set(file, asking(c, answers, true)); else if (how === "answered") { note(file, words); put(file); } return end(false); };
      if (how !== "answered") {
        try {
          if (!await (how === "later" ? lay(c, words) : mark(c, how))) { held.delete(file); return end(false); }
          one.seen = wasSeen;
          if (how !== "later") open(file, S.cards.get(file).modified);
          return end(true);
        } catch { S.unkept.add(file); return back(); }
      }
      let way;
      try {
        const now = readCard(file, c.modified, await board.read(file));
        // Another hand was first: its mark stands, and nothing is sent. Nor to a question that is another by now: the person reads it first.
        if (now.done !== undefined || !sameAsk(now, c)) { held.delete(file); S.cards.set(file, now); S.asking.delete(file); if (now.done === undefined) other.set(file, "changed"); return end(false); }
        way = await board.send(words, { card: file, ...(board.unsend === undefined ? {} : { hold: HOLD_MS }) });
      } catch (error) { if (error?.message === "unanswered") other.set(file, "unsure"); else S.failed.add(file); return back(); }
      if (way === "drafted") { S.drafted.set(file, { words, answers }); return back(); }
      for (const kept of [S.fields, S.asking, S.drafted]) kept.delete(file);
      note(file, undefined);
      end(true);
      heldNow();
      // A board that cannot hold it has sent it: there is nothing to take back, and no 撤销.
      if (way !== "held") went(file);
      return true;
    }
    /** The card's text put off to a day, or no more: that one line of its head, every other as it was. */
    function putting(text, day) {
      const { lines, body } = front(text), kept = (lines ?? []).filter((line) => !/^later:/.test(line)), all = day === undefined ? kept : [...kept, `later: ${day}`];
      return all.length === 0 ? body : `---\n${all.join("\n")}\n---\n${body}`;
    }
    /** Puts a card off in its file as it is now; one another hand settled first stands as that hand left it. */
    async function lay(c, day) {
      const now = await board.read(c.file), is = readCard(c.file, c.modified, now);
      if (is.done !== undefined) { S.cards.set(c.file, is); return false; }
      const text = stamped(putting(now, day), c.at), wrote = await board.write(c.file, text);
      S.cards.set(c.file, readCard(c.file, wrote.modified, text));
      return true;
    }
    async function hereAgain(file) {
      if (S.busy.has(file) || held.has(file)) return;
      S.busy.add(file);
      try { if (await lay(S.cards.get(file), undefined)) open(file, S.cards.get(file).modified); S.unkept.delete(file); } catch { S.unkept.add(file); }
      S.busy.delete(file);
      draw();
    }
    /** What a press wrote goes out of the card's file; every other line stays as it is now. */
    async function unmark(file, wasSeen = true, without = (text) => marked(text, undefined)) {
      const c = S.cards.get(file), text = stamped(without(await board.read(file)), c.at), wrote = await board.write(file, text);
      S.cards.set(file, readCard(file, wrote.modified, text));
      if (wasSeen) open(file, wrote.modified);
    }
    /** Takes a card back. The board is told while it is under way, so no key meant for this card reaches the one beside the list. */
    function undo(file) { const done = takeBack(file); [...els.get(file) ?? []].find((el) => el.isConnected)?.dispatchEvent(new CustomEvent("cx-card-back", { bubbles: true, detail: { file, done } })); }
    async function takeBack(file) {
      const one = held.get(file);
      // The second half of a double press on a choice is no 撤销.
      if (one === undefined || stateOf(file) !== "undo" || one.taking || Date.now() - one.since < 400) return;
      one.taking = true;
      await one.ready;
      one.taking = false;
      // The press itself came to nothing meanwhile, or its answer has gone.
      if (held.get(file) !== one || stateOf(file) !== "undo") { draw(); return; }
      S.busy.add(file);
      if (one.how === "answered") {
        // The board's plain word alone brings the question back. None came: nobody knows, and the card goes by what the board says waits.
        const back = await board.unsend({ card: file }).catch(() => undefined);
        S.busy.delete(file);
        if (back === true) {
          one.back = true; other.delete(file); held.delete(file); S.cards.set(file, one.card);
          if (one.answers !== undefined && JSON.stringify(one.form) === JSON.stringify(one.card.form)) { S.asking.set(file, asking(one.card, one.answers, true)); S.asking.get(file).draft.first(); } else if (one.words !== undefined && one.card.form === undefined) { note(file, one.words); put(file); }
          draw();
        } else { if (back === undefined) other.set(file, "unsure"); else went(file); draw(); }
        return;
      }
      one.back = true;
      try { await unmark(file, one.seen === true, one.how === "later" ? (text) => putting(text, laterOf(one.card.text)) : undefined); held.delete(file); S.unkept.delete(file); } catch { one.back = false; S.unkept.add(file); }
      S.busy.delete(file);
      draw();
    }
    async function reopen(file) {
      if (S.busy.has(file)) return;
      S.busy.add(file);
      try { await unmark(file); } catch { S.unkept.add(file); }
      S.busy.delete(file);
      draw();
    }

    // ---- A card on a line, and as a question with its choices as keys ----
    const when = (at) => (new Date(at).toDateString() === new Date().toDateString() ? clock(at).split(" ").at(-1) : day(at));
    const today = dayAfter, dayWords = (one) => day(`${one}T00:00`);
    const dueOf = ({ due }) => typeof due === "string" && /^\d{4}-\d\d-\d\d/.test(due) && h("span", { class: `m-due${due.slice(0, 10) <= today(1) ? " m-soon" : ""}` },
      due.slice(0, 10) === today() ? word("Due today", "今天截止") : due.slice(0, 10) === today(1) ? word("Due tomorrow", "明天截止") : word(`Due ${day(`${due.slice(0, 10)}T00:00`)}`, `${day(`${due.slice(0, 10)}T00:00`)}截止`));
    const key = (glyph, words, name, press) => h("button", { type: "button", class: glyph === "tick" ? "m-key" : "m-key m-hid", title: words, "aria-label": name, onclick: press }, icon(...GLYPH[glyph]));
    /** The first paragraph of a body as plain words, headings passed over: a table, a list, a picture, code or a rule ends it. */
    const firstWords = (body) => {
      const lines = body.split(/\r?\n/), kept = [], row = /^\s*(?:\|\s*)?:?-+:?\s*\|[\s:|-]*$/;
      for (const [n, line] of lines.entries()) {
        if (/^\s*#{1,6}\s/.test(line) || line.trim() === "") { if (kept.length > 0) break; continue; }
        if (kept.length === 0 && /^(?: {4}|\t)/.test(line)) break;
        if (row.test(lines[n + 1] ?? "") || /^\s*(?:\||[-*+]\s|\d+[.)]\s|`{3}|~{3}|(?:[-*_]\s*){3,}$)/.test(line)) break;
        kept.push(line.split(/!\[[^\]]*\]\(/)[0]);
        if (line.includes("![")) break;
      }
      // A star between two spaces multiplies.
      return card.flat(kept.join("\n").replace(/(\s)\*(?=\s)/g, "$1\u2217")).replace(/\u2217/g, "*");
    };
    const nameOf = (c, el) => h("button", { type: "button", class: "m-t", dir: "auto", "aria-label": seen(c) || c.done !== undefined ? undefined : card.words.unreadName(c.title), onclick: () => openIt(c.file, el) }, c.title);
    function openIt(file, el, then) { if (el.dispatchEvent(new CustomEvent("cx-card-open", { bubbles: true, cancelable: true, detail: { tab, file, then } }))) void (own ? outer.open({ file }) : outer.show(tab, { file })).catch(nothing); }
    /** The fields its group asks a line to show; without a word of it, the day it is due and who wrote it. A question's day stands on it always. */
    const shows = (el) => (el.getAttribute("show") ?? "due source").split(" ");
    const extra = (c, el) => shows(el).filter((one) => one !== "due" && one !== "level" && one !== "title").map((one) => { const value = el.row.props[one]; return value !== undefined && value !== null && value !== "" && typeof value !== "object" && !(one === "source" && c.from === "") && h("span", { class: "m-about" }, typeof value === "number" && value > 1e11 ? when(value) : String(value)); });
    function lineOf(c, el) {
      if (c.done !== undefined) return h("div", { class: "m-line" }, nameOf(c, el), h("span", { class: "m-snip" }, c.done === "answered" ? card.words.asked && c.answers !== undefined ? c.answers.form === "comchatx.confirm/1" ? card.words.asked()[c.answers.confirmed ? "yes" : "no"] : c.answers.answers.map(told).join(word(", ", "，")) : saidOf(c.form, c.answer) ?? "" : ""), h("span", { class: "m-about" }, HOW[c.done]()), h("span", { class: "m-when" }, when(c.doneAt)),
        c.done !== "answered" && !c.lent && h("span", { class: "m-acts" }, h("button", { type: "button", class: "m-undo m-hid", onclick: () => void reopen(c.file) }, word("Undo", "撤销"))));
      // In a narrow place a day to be met stands in the time's place.
      // Put off, it tells the day it comes back, and no other.
      const due = !isOff(c) && (c.asks || shows(el).includes("due")) && dueOf(el.row.props);
      return h("div", { class: "m-line" }, nameOf(c, el), h("span", { class: "m-snip" }, c.asks ? "" : c.ended === undefined ? firstWords(c.body).slice(0, 200) : card.endedWords(c, "").textContent), c.level > 1 && bars(c.level), due, extra(c, el), !(due && el.hasAttribute("tight")) && h("span", { class: "m-when" }, !isOff(c) ? when(c.at) : laterOf(c.text) === "someday" ? "" : dayWords(laterOf(c.text))),
        h("span", { class: "m-acts" }, laterKey(c, "m-key m-hid"), c.asks ? key("out", card.words.dismiss(), card.words.dismissIt(c.title), () => (c.lent ? void declining(c) : void settle(c, "dismissed"))) : key("tick", card.words.tick(), card.words.tickIt(c.title), () => void settle(c, "read"))));
    }
    const laterKey = (c, kind) => h("button", { type: "button", class: kind, title: `${word("Put off", "延后")}  H`, "aria-label": word(`Put off: ${c.title}`, `延后：${c.title}`), "aria-haspopup": "menu", "data-later": "", onclick: (event) => laterMenu(event.currentTarget, c) }, icon(...LATER));
    let menu;
    /** Shuts the menu; `back` gives the keyboard to the key it came from. */
    function shut(back = false) {
      if (menu === undefined) return;
      const { box, el, from, file, away } = menu; menu = undefined;
      for (const name of ["pointerdown", "wheel", "blur"]) window.removeEventListener(name, away, true);
      box.remove(); el.removeAttribute("data-menu");
      // The line may have been drawn anew under it.
      if (back) (from.isConnected ? from : [...els.get(file) ?? []].find((one) => one === el)?.querySelector("[data-later]"))?.focus({ preventScroll: true });
    }
    /** A menu over the page, by the key it came from and inside the window; its keys are its own. */
    function openMenu(from, el, file, name, role, inside) {
      shut();
      const box = h("div", { class: "m-menu", "data-cx-over": "", role, "aria-label": name, onkeydown: (event) => {
        event.stopPropagation();
        const all = [...box.querySelectorAll("button:not(:disabled)")], at = all.indexOf(document.activeElement), by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); shut(true); } else if (by !== undefined && !event.defaultPrevented) { event.preventDefault(); all[(at + by + all.length) % all.length]?.focus(); }
      } }, inside);
      const away = (event) => { if (event.type === "blur" ? event.target === window : !box.contains(event.target)) shut(); };
      menu = { box, el, from, file, away };
      el.setAttribute("data-menu", "");
      const key = from.getBoundingClientRect();
      document.body.append(box);
      const high = box.offsetHeight, wide = box.offsetWidth;
      box.style.left = `${Math.max(8, Math.min(window.innerWidth - wide - 8, key.right - wide))}px`;
      box.style.top = `${key.bottom + 4 + high <= window.innerHeight - 8 ? key.bottom + 4 : Math.max(8, key.top - high - 4)}px`;
      for (const name of ["pointerdown", "wheel", "blur"]) window.addEventListener(name, away, true);
      box.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    }
    const putTo = (file, day) => () => { shut(); const c = S.cards.get(file); if (c !== undefined && c.done === undefined) void settle(c, "later", day); };
    function laterMenu(from, c) {
      if (menu?.from === from) { shut(true); return; }
      const el = from.closest(PART), file = c.file, monday = (8 - new Date().getDay()) % 7 || 7;
      const item = (words, press, told) => h("button", { type: "button", role: "menuitem", onclick: press }, h("span", {}, words), told && h("span", { class: "m-n" }, told));
      const to = (words, one) => item(words, putTo(file, one), one !== "someday" && dayWords(one));
      openMenu(from, el, file, word("Put off", "延后"), "menu", [isOff(c) && item(word("Bring back now", "取消延后"), () => { shut(); void hereAgain(file); }), to(word("Tomorrow", "明天"), dayAfter(1)), monday > 1 && to(word("Next Monday", "下周一"), dayAfter(monday)),
        item(word("Pick a day", "选择日期"), () => monthMenu(from, el, file)), to(word("Someday", "以后再谈"), "someday")]);
    }
    /** A month to pick a day from: the browser's own calendar does not open in a page on the board. */
    function monthMenu(from, el, file, at = new Date(`${dayAfter(1)}T00:00`), last = false) {
      const first = dayAfter(1), y = at.getFullYear(), m = at.getMonth(), many = new Date(y, m + 1, 0).getDate(), begins = first.startsWith(isoOf(new Date(y, m, 1)).slice(0, 7));
      const turn = (by, end) => monthMenu(from, el, file, new Date(y, m + by, 1), end);
      const days = Array.from({ length: many }, (_, n) => { const one = isoOf(new Date(y, m, n + 1)); return h("button", { type: "button", class: "m-day", disabled: one < first, "aria-label": dayWords(one), onclick: putTo(file, one) }, n + 1); });
      const arrow = (glyph, words, by, off) => h("button", { type: "button", class: "m-turn", title: words, "aria-label": words, disabled: off, onclick: () => turn(by) }, icon(...glyph));
      const move = (event) => {
        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key], on = days.indexOf(document.activeElement);
        if (by === undefined || on === -1) return;
        event.preventDefault();
        if (on + by >= many) turn(1); else if (on + by >= 0 && !days[on + by].disabled) days[on + by].focus(); else if (!begins) turn(-1, true);
      };
      openMenu(from, el, file, word("Pick a day", "选择日期"), "dialog", h("div", { class: "m-month", onkeydown: move },
        h("div", { class: "m-mh" }, arrow(GLYPH.back, word("Previous month", "上个月"), -1, begins), h("span", {}, word(at.toLocaleDateString("en", { month: "long", year: "numeric" }), `${y} 年 ${m + 1} 月`)), arrow(["M9.5 6l6 6l-6 6"], word("Next month", "下个月"), 1, false)),
        h("div", { class: "m-days" }, [...word("SMTWTFS", "日一二三四五六")].map((one) => h("span", { class: "m-wd", "aria-hidden": "true" }, one)), Array.from({ length: new Date(y, m, 1).getDay() }, () => h("span", {})), days)));
      (last ? days.at(-1) : days.find((one) => !one.disabled))?.focus({ preventScroll: true });
    }
    /** One press answers; a question of several parts goes to its next part in the same place. */
    function pick(c, one) {
      const { form } = c;
      if (form === undefined) { void settle(c, "answered", one.own); return; }
      if (form.form === "comchatx.confirm/1") { const value = { form: form.form, confirmed: one.confirmed }; void settle(c, "answered", answerWords(form, value), value); return; }
      inLine(c, (draft) => { draft.pick(one.at); if (!form.questions[draft.at()].several) draft.on(); });
    }
    /** The card's one draft is the element that asks beside the list: a press on the line is a press there. The keyboard stays on the line's side, where the next digit counts. */
    function inLine(c, press) {
      const { draft, element } = askedOf(c), on = document.activeElement;
      press(draft);
      // Let go first: where the keyboard was on nothing there is nothing to give it back to.
      if (element.contains(document.activeElement)) { document.activeElement.blur(); if (!element.contains(on)) on?.focus({ preventScroll: true }); }
      draw();
    }
    /** What a waiting card with options has in its draft; the line is drawn again whenever it changes beside it. */
    function draftOf(c) {
      const { draft, element } = askedOf(c);
      if (!drawn.has(element)) { drawn.add(element); new MutationObserver(() => draw()).observe(element, { childList: true }); element.addEventListener("input", () => draw()); }
      return draft;
    }
    const options = (c) => !c.lent && c.form?.questions !== undefined;
    /** The names of a card's choices, none where it is written, of several parts, or takes several. */
    const names = ({ form, lent }) => (lent || form === undefined ? undefined : form.form === "comchatx.confirm/1" ? [{ name: card.words.asked().yes, value: { confirmed: true } }, { name: card.words.asked().no, value: { confirmed: false } }]
      : form.questions.length > 1 || form.questions[0].several ? undefined : form.questions[0].options.map((one, at) => ({ ...one, value: { at } })));
    /** What is typed on a card and not sent, under its question's other answer or where it offers none: its line and the card beside it show the same. */
    const ownOf = (c) => { if (options(c)) return draftOf(c).own() ?? ""; const words = typed.get(c.file); return typeof words === "string" ? words : ""; };
    function field(c, words) {
      const input = h("input", { type: "text", placeholder: words, "aria-label": card.words.replyTo(c.title), value: ownOf(c),
        oninput: () => { if (options(c)) draftOf(c).write(input.value); else note(c.file, input.value); },
        onkeydown: (event) => {
          event.stopPropagation();
          const text = input.value.trim();
          // A key of a word still being composed is the input method's.
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && text !== "") { if (options(c)) inLine(c, (draft) => draft.on()); else pick(c, { own: text }); }
          if (event.key === "Escape") input.blur();
        } });
      return h("span", { class: "m-own" }, input);
    }
    function choices(c, el) {
      const { form } = c;
      if (c.lent) return h("div", { class: "m-choices" }, h("button", { type: "button", class: "m-choice", onclick: () => openIt(c.file, el) }, h("b", {}, word("Open", "打开"))));
      if (form === undefined) return h("div", { class: "m-choices" }, field(c, card.words.reply()));
      if (form.form === "comchatx.confirm/1") return h("div", { class: "m-choices" }, form.message && form.message !== c.title && h("span", { class: "m-asked m-step" }, form.message), names(c).map((one) => h("button", { type: "button", class: "m-choice", onclick: () => pick(c, one.value) }, h("b", {}, one.name))));
      const draft = draftOf(c), at = draft.at(), q = form.questions[at], several = form.questions.length > 1, on = new Set(draft.picked()), written = draft.own() !== undefined, other = card.words.asked().other ?? word("Other answer", "其他回答");
      return h("div", { class: "m-choices" }, (several || q.words !== c.title) && h("span", { class: "m-asked" }, several && h("span", { class: "m-step" }, `${at + 1}/${form.questions.length} `), q.words !== c.title && q.words),
        q.options.map((one, n) => h("button", { type: "button", class: "m-choice", title: one.line, "aria-pressed": q.several || on.size > 0 ? String(on.has(n)) : undefined, onclick: () => pick(c, { at: n }) }, h("b", {}, one.name), one.line && h("small", {}, one.line))),
        q.several && on.size > 0 && h("button", { type: "button", class: "m-choice m-go", onclick: () => inLine(c, () => draft.on()) }, at < form.questions.length - 1 ? card.words.asked().next : card.words.asked().submit),
        q.own === false ? false : written ? field(c, other) : h("button", { type: "button", class: "m-choice m-other", onclick: () => { inLine(c, () => draft.pick()); el.querySelector(".m-own > input")?.focus(); } }, other));
    }
    /** The choices by name alone; `short`, and for a question that is written or of several parts, one key that opens its card. */
    const keysOf = (c, el, short = false) => h("span", { class: "m-keys" }, short || names(c) === undefined ? h("button", { type: "button", class: "m-choice", onclick: () => openIt(c.file, el, "answer") }, h("b", {}, c.lent ? word("Open", "打开") : word("Answer", "回答")))
      : names(c).map((one) => h("button", { type: "button", class: "m-choice", title: one.line, onclick: () => pick(c, one.value) }, h("b", {}, one.name))));
    function goneOf(c) {
      const one = held.get(c.file), runsOn = stateOf(c.file) === "undo";
      return h("div", { class: `m-it m-gone${runsOn ? "" : " m-over"}` }, h("div", { class: "m-line" }, h("span", { class: "m-what", dir: "auto" }, h("span", { class: "m-how" }, `${HOW[one.how]()} `), h("span", { class: "m-which" }, `${c.title} `), one.said && h("b", {}, one.said)),
        runsOn && h("button", { type: "button", class: "m-undo", onclick: () => void undo(c.file) }, ring(one.until), word("Undo", "撤销"))));
    }
    function rowOf(c, el) {
      const tight = el.hasAttribute("tight"), brief = el.getAttribute("as") === "brief", box = (kind, ...inside) => h("div", { class: `m-it ${kind}${!seen(c) && c.done === undefined && !isOff(c) ? " m-unread" : ""}` }, ...inside);
      if (held.has(c.file)) return goneOf(c);
      if (!c.asks || c.done !== undefined || isOff(c)) return box("m-tell", lineOf(c, el));
      if (tight) { const due = dueOf(el.row.props); return box("m-ask", h("div", { class: "m-line" }, nameOf(c, el)), (c.level > 1 || due) && h("div", { class: "m-meta" }, c.level > 1 && bars(c.level), due), brief ? keysOf(c, el) : choices(c, el)); }
      return brief ? box("m-brief", h("div", { class: "m-line" }, nameOf(c, el), c.level > 1 && bars(c.level), dueOf(el.row.props), keysOf(c, el))) : box("m-ask", lineOf(c, el), choices(c, el));
    }
    /** Where a line is too short its last words give way first, then a question's names behind one key; the title is the last, and a question's is never cut. */
    function fit(el) {
      const row = el.querySelector(":scope > .m-it"), title = row?.querySelector(".m-t"), cut = () => title.scrollWidth > title.clientWidth + 1, c = S.cards.get(el.getAttribute("file"));
      if (!title || el.hasAttribute("tight") || row.offsetWidth === 0 || !cut()) return;
      for (const one of [...row.querySelectorAll(".m-about")].reverse()) { if (!cut()) return; if (c.done === undefined) one.remove(); }
      if (row.matches(".m-brief") && cut()) row.querySelector(".m-keys").replaceWith(keysOf(c, el, true));
      if (!row.matches(".m-tell") && cut()) row.classList.add("m-long");
    }
    const wide = new WeakMap(), sized = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver((all) => { for (const { target: el, contentRect: { width } } of all) if (wide.get(el) !== width) { wide.set(el, width); if (el.getAttribute("as") !== "whole") { el.drawn = undefined; drawOne(el); } } });

    function drawOne(el) {
      const file = el.getAttribute("file"), c = S.cards.get(file), as = el.getAttribute("as"), state = stateOf(file), one = held.get(file);
      if (c === undefined) return;
      const shared = [as, state, c.modified, c.done, laterOf(c.text), isOff(c), c.level, Kit.lang, seen(c), S.failed.has(file), S.unkept.has(file), other.get(file), whoKey()];
      const waits = as !== "whole" && state === "waits" && options(c) ? draftOf(c) : undefined;
      const made = JSON.stringify(as === "whole" ? [...shared, S.busy.has(file), S.going.has(file), drawnOf(c), S.levels === file, S.copied === file, S.asking.get(file)?.n, mayRetry(), board.context?.quote] : [...shared, one?.until, el.getAttribute("show"), el.hasAttribute("tight"), waits && [waits.at(), waits.picked(), waits.own() !== undefined], extra(c, el).map((each) => each && each.textContent)]);
      // Words typed in the line are in it already: drawn again for them, it would lose the caret and a word half typed.
      const line = as === "whole" ? null : el.querySelector(".m-own > input");
      if (el.drawn !== made || (line !== null && line.value !== ownOf(c))) {
        // A question the kit draws is counted as it is made, so its first drawing is told by the number after it.
        const typing = el.contains(document.activeElement) ? document.activeElement : undefined, at = [typing?.selectionStart ?? 0, typing?.selectionEnd ?? 0];
        let inside;
        if (as === "whole") {
          inside = aloneOf(c);
          if (c.done === undefined) inside.querySelector(".t-page-head > .t-mark")?.before(laterKey(c, "t-mark"));
          if (c.done === "read") inside.append(h("p", { class: "t-gone" }, h("button", { type: "button", class: "t-quiet", onclick: () => void reopen(file) }, h("span", {}, word("Undo", "撤销")))));
        } else inside = rowOf(c, el);
        // The card whole says the first two itself.
        const wrong = other.get(file) ?? (as === "whole" ? undefined : S.failed.has(file) ? "unsent" : S.unkept.has(file) ? "unkept" : undefined);
        el.replaceChildren(inside, ...(wrong === undefined ? [] : [h("p", { class: "m-fail", role: "alert" }, card.words[wrong]())]));
        el.drawn = as === "whole" && c.form !== undefined ? made.replace(/,(?:null|\d+),((?:true|false),[^,]*)$/, `,${S.asking.get(file)?.n ?? null},$1`) : made;
        if (typing !== undefined) { if (typing.isConnected) { if (document.activeElement !== typing) typing.focus({ preventScroll: true }); } else if (typing.matches(".m-own > input")) { const next = el.querySelector(".m-own > input"); next?.focus({ preventScroll: true }); next?.setSelectionRange(at[0], at[1]); } }
        if (as !== "whole") fit(el);
      }
      if (el.dataset.state !== state) { const was = el.dataset.state; el.dataset.state = state; el.dispatchEvent(new CustomEvent("cx-card-change", { bubbles: true, detail: { tab, file, state, was } })); }
    }
    function draw() { for (const some of els.values()) for (const el of some) drawOne(el); }

    // ---- What the board says ----
    /** An answer's words on a line: they name each question over what was said to it, and the line shows what was said. */
    const saidOf = (form, words) => (form === undefined ? words : words?.split("\n\n").map((part) => part.split("\n").slice(1).join(" ")).filter(Boolean).join(word(", ", "，")));
    /** The answers that wait, as the board lists them: one of an earlier page's or another window's stands as answered here too, and one it lists no more has gone. */
    function heldNow() {
      for (const { card: file, tab: from, until, words } of board.context?.held ?? []) {
        const c = S.cards.get(file), one = held.get(file);
        if ((from ?? tab) !== tab || c === undefined || S.busy.has(file)) continue;
        if (one !== undefined) { if (one.how === "answered") one.listed = true; continue; }
        if (c.done !== undefined) continue;
        const mine = { how: "answered", words, form: c.form, said: saidOf(c.form, words), since: 0, listed: true, ready: Promise.resolve() };
        held.set(file, mine); answered(c, mine); runs(file, mine, until);
      }
      for (const [file, one] of held) if (one.listed && !one.back && !S.busy.has(file) && waits(file) === undefined) went(file);
    }
    outer.on("context", () => { takeUnsent(); heldNow(); draw(); });
    outer.on("sent", (given) => {
      if ((given?.tab ?? tab) !== tab || !S.cards.has(given?.card)) return;
      const file = given.card, c = S.cards.get(file), was = S.drafted.get(file);
      if (held.has(file)) { went(file); return; }
      // Words this page put in the chat's box were sent from it.
      if (was === undefined || c.done !== undefined || S.busy.has(file)) return;
      const one = { how: "answered", ...was, form: c.form, said: was.answers === undefined ? was.words : was.answers.answers?.map(told).join(word(", ", "，")) ?? was.words, since: Date.now(), ready: Promise.resolve() };
      for (const kept of [S.drafted, S.fields, S.asking]) kept.delete(file);
      note(file, undefined); held.set(file, one); answered(c, one); went(file);
    });
    if (own) {
      void keptIn(OPENED).then((was) => { for (const [file, at] of Object.entries(was)) if ((opened.get(file) ?? 0) < at) opened.set(file, at); draw(); }, nothing);
      takeUnsent();
      window.addEventListener("blur", () => void drafts.write());
    }
    const house = {
      /** An element of a card, and the card as the list read it. */
      take(el, row) {
        const file = row.file, was = S.cards.get(file), some = els.get(file) ?? els.set(file, new Set()).get(file);
        if (!some.has(el)) { some.add(el); sized?.observe(el); el.addEventListener("input", (event) => { if (event.target.closest(".cx-box")) note(file, event.target.value); }); }
        if (!S.busy.has(file) && (was === undefined || row.modified > was.modified)) {
          const c = readCard(file, row.modified, row.text), one = held.get(file);
          S.cards.set(file, c);
          // An answer on its way: the file still asks, the card does not. The mark in the file ends that; of ✓ and ×, that it is gone does.
          if (one?.how === "answered" && c.done === undefined) answered(c, one); else if (one?.how === "answered") one.over = true; else if (c.done === undefined && !(one?.how === "later" && laterOf(c.text) === one.words)) held.delete(file);
          heldNow();
        }
        drawOne(el);
      },
      /** Looked at while it is put off, a card is new all the same on its day. */
      seen(file) { const c = S.cards.get(file); if (c !== undefined && !seen(c) && !isOff(c)) { open(file, c.modified); draw(); } },
      undo,
      text(file) { const one = held.get(file); return one?.how === "answered" && !one.over && !one.back ? S.cards.get(file)?.text : undefined; },
      /** The list has moved the line of what was settled: it is drawn as any settled card from here. */
      rest(file) { if (held.get(file)?.over) { held.delete(file); draw(); } },
      key(file, name) {
        const c = S.cards.get(file);
        if (c === undefined || c.done !== undefined || held.has(file)) return false;
        if (name === "h") { const el = [...els.get(file) ?? []].find((one) => one.isConnected && one.getAttribute("as") === "whole"), from = el?.querySelector("[data-later]"); if (from) laterMenu(from, c); return from !== null && from !== undefined; }
        if (name === "e") { if (c.lent) void declining(c); else void settle(c, c.asks ? "dismissed" : "read"); return true; }
        // A digit is a choice of the question that stands there.
        const n = /^[1-9]$/.test(name) ? Number(name) - 1 : -1, one = options(c) ? c.form.questions[draftOf(c).at()].options[n] && { at: n } : names(c)?.[n]?.value;
        if (one !== undefined) pick(c, one);
        return one !== undefined;
      },
      draw: drawOne,
    };
    HOUSES.set(tab, house);
    return house;
  }
  /** A card's own reader, for what a list groups and sorts by; it draws nothing. */
  const nothing = () => {};
  let reader, readBeside = {};
  const besideOf = (beside, name) => { const text = beside?.[name] ?? "{}"; if (readBeside[name]?.text !== text) { let kept = {}; try { kept = JSON.parse(text) ?? {}; } catch { /* none kept */ } readBeside[name] = { text, kept }; } return readBeside[name].kept; };
  window.customElements.define(PART, class extends window.HTMLElement {
    // ---- What it hands a list ----
    static beside = [OPENED, NAMED];
    static finished = { file: "inbox-done.json", text: "---\ndone: read\n---\n" };
    /** The group a view gets for the cards put off where none of its own names them. */
    static apart = { field: "later", group: { name: { zh: "已延后", en: "Put off" }, filters: "later", folded: true, sort: [{ property: "later", direction: "ASC" }] } };
    static picks = ["group", "asks", "source"];
    static still = ["unread"];
    static names = {
      zh: { title: { displayName: "标题" }, level: { displayName: "紧急程度", values: { 1: "常规", 2: "加急", 3: "特急" } }, due: { displayName: "截止" }, written: { displayName: "时间" }, source: { displayName: "来源" }, group: { displayName: "项目" }, asks: { displayName: "类型", values: { true: "提问", false: "汇报" } }, how: { displayName: "处理", values: { answered: "已回答", read: "已完成", dismissed: "已忽略", unanswered: "未作答" } }, doneAt: { displayName: "处理时间" }, later: { displayName: "延后到", values: { someday: "以后再谈" } } },
      en: { title: { displayName: "Title" }, level: { displayName: "Urgency", values: { 1: "Normal", 2: "Urgent", 3: "Critical" } }, due: { displayName: "Due" }, written: { displayName: "Time" }, source: { displayName: "Source" }, group: { displayName: "Project" }, asks: { displayName: "Kind", values: { true: "Questions", false: "Reports" } }, how: { displayName: "Handled", values: { answered: "Answered", read: "Done", dismissed: "Dismissed", unanswered: "Not answered" } }, doneAt: { displayName: "Handled at" }, later: { displayName: "Put off to", values: { someday: "Someday" } } },
    };
    static props({ file, modified, text }, beside) {
      reader ??= cxInboxCard({ S: { cards: new Map() }, tab: "inbox", board: window.cxBoard, page: Kit.h("div"), DRAWING: 1, seen: nothing }).readCard;
      const c = reader(file, modified, text), source = besideOf(beside, NAMED)[c.from], off = isOff(c), day = laterOf(text);
      return { title: c.title, asks: c.asks, level: c.level, later: off ? day : null, written: !off && day !== undefined && c.done === undefined ? Math.max(c.at, new Date(`${day}T00:00`).getTime()) : c.at, unread: c.done === undefined && !off && besideOf(beside, OPENED)[file] !== modified, done: c.done !== undefined, how: c.done ?? null, doneAt: c.done === undefined ? null : c.doneAt, source: c.from === "" ? "cx" : (Kit.lang === "zh" ? source?.nameZh : undefined) ?? source?.name ?? c.from };
    }
    static headline(rows) {
      const left = rows.filter((one) => !one.done && !one.later), unread = left.filter((one) => one.unread), asks = unread.filter((one) => one.asks).length, waits = left.filter((one) => one.asks).length;
      if (unread.length > 0) return word(`${unread.length} unread${asks > 0 ? `, ${asks} waiting for your answer` : ""}`, `${unread.length} 条未读${asks > 0 ? `，其中 ${asks} 条等你回答` : ""}`);
      return waits > 0 ? word(`Nothing unread, ${waits} waiting for your answer`, `没有未读，还有 ${waits} 条等你回答`) : word("All caught up", "都看完了");
    }
    static calls(row) { return row.asks && !row.done && !row.later; }
    static count(rows) { const n = rows.filter((one) => one.asks && !one.done && !one.later).length; return [n, word(`${n} waiting for your answer`, `${n} 条等你回答`)]; }
    static observedAttributes = ["as", "tight", "show"];
    #row;
    get row() { return this.#row; }
    set row(row) {
      this.#row = row;
      if (this.house === undefined) {
        if (document.getElementById(`${PART}-lines`) === null) document.head.append(Kit.h("style", { id: `${PART}-lines` }, LINES));
        this.house = houseOf(this.getAttribute("tab") ?? "inbox", this.own === true);
        this.tabIndex = -1;
      }
      this.house.take(this, row);
    }
    attributeChangedCallback() { if (this.house !== undefined) this.house.draw(this); }
    /** An answer on its way: the card's words as they will stand, which its file does not say yet. */
    get text() { return this.house?.text(this.getAttribute("file")); }
    seen() { this.house?.seen(this.getAttribute("file")); }
    undo() { this.house?.undo(this.getAttribute("file")); }
    rest() { this.house?.rest(this.getAttribute("file")); }
    key(name) { return this.house?.key(this.getAttribute("file"), name) === true; }
    connectedCallback() {
      if (this.house !== undefined) return;
      const tab = this.getAttribute("tab") ?? "inbox", file = this.getAttribute("file") ?? "";
      if (this.dataset.state !== undefined || file === "" || window.cxBoard?.context?.reaches?.includes(tab) !== true) return;
      this.dataset.state = "";
      place(this, tab, file, this.getAttribute("as") === "whole");
    }
  });
})();
