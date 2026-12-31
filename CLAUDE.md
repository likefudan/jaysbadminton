# Working on this repository

The same thing is written the same way on every page. Before adding a row, switch, form or setting,
use the part that is there; if it cannot do what is needed, give the part a new prop instead of
writing the thing again beside it.

## Parts for pages (`src/web`)

| For | Use | Not |
| --- | --- | --- |
| Turning something on or off | `ui/Switch.tsx` | `<input role="switch">` |
| 保存 / 已保存 | `ui/SaveButton.tsx` | a `<button>` with both words |
| An error message | `ui/Oops.tsx` | `<p class="error">`; a bare `e.message` stays Chinese on an English page |
| Data that loads | `useApi` (`hooks.ts`) with `Load` or `Wait` | `fetch` and a state of one's own |
| A page's data arriving together | `Together.tsx` | a block that appears late and pushes the rest down |
| Saving, with its busy state and error | `useAction` (`components.tsx`) | `try`/`catch` with two states |
| A number typed in a box | `typedNumber` (`components.tsx`) | `Number(text)`, which makes an empty box 0 |
| One line of a list | `ui/Row.tsx` in a `<section class="card set-list">` | a `menu-row` or `set-row` by hand |
| One line of Rally's lists of groups (`sp-rows`) | `ui/GroupRow.tsx` | an `rs-row` by hand |
| A card, a labelled box | `Card`, `Field` (`components.tsx`) | |
| A sheet from the bottom (`FormSheet`: with something to fill in), a full page above the page | `SportSheet.tsx`, `Panel.tsx` | `role="dialog"` by hand |
| "Are you sure?" | `ask` (`ask.ts`) | `confirm()` |
| What a route answers | a type in `src/shared/types.ts` (`rallyTypes.ts` for `/api/groups`), given to the route's `c.json<…>()` and to `useApi<…>` or `api<…>` | a type or `{ … }` with the fields written on the page |
| Text sizes and corners | `var(--fs-…)`, `var(--r-…)` | a size in px |

New common parts go in `src/web/ui/`, one to a file.

## A new setting of a group

1. A line in `SETTINGS` (`src/worker/groupSettings.ts`): its key, what it may be, how 群操作记录 says it, and how it is read.
2. Its field in `GroupSettings` (`src/shared/types.ts`): the route's answer and the pages are both checked against it.
3. A `SwitchCard`, `ChoiceCard` or `NumbersCard` (`pages/admin/settings/cards.tsx`) in the page of 设置 it belongs to.
   A new page is an entry in `PAGES` (`pages/AdminSettings.tsx`); the Owner and admins have the same pages.

## Saving

- A switch and a choice between a few options save at once, and go back when that fails.
- What is typed has a 保存 below it.
- Where only what changed is sent, compare with what was saved **last**, not with what the page opened with.
- An empty number box is refused, never saved as 0.

## Text

- Texts are Simplified Chinese keys given to `t()`; 繁體 and English are in `messages.ts` (members),
  `groupMessages.ts` (Rally) and `adminMessages.ts` (管理页 only). A key in two files has the same English.
- A reader downloads one language: the build makes a file of each (`scripts/vite-texts.mjs`), and `texts.ts`
  fetches them. A page loaded later names its files of texts where its code is loaded (`withTexts` in `main.tsx`).
- The server's error messages are whole Chinese sentences, translated in `src/worker/errorMessages.ts`.
- A page's title is the same words as the row that opens it.

## The iPhone app

It shows these same pages. There is one look and one code for both: nothing is written for the app alone
unless the web cannot do it.

## The check that holds the line

`test/oneWay.test.ts` counts what is still written by hand. A count may only go down: when it fails
because there is more, use the part from the table; when it fails because there are far fewer, lower
the number in the test. Do not raise one.

## Commands

`npm run typecheck`, `npm run lint`, `npm test`, and `npx vite build` before
`npx playwright test <file>`. This repository is public: no real names, photos or addresses in code, tests or pull requests.
