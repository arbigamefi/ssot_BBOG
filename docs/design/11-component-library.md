# 11 · Components

There is no component package and no theme. Shared pieces live in `frontend/apps/web/src`, in layers.

## 1. Layers

Each layer imports only from those under it; `frontend/eslint.config.mjs` holds them apart.

| Layer                   | What lives there                                                    |
| ----------------------- | ------------------------------------------------------------------- |
| `app`                   | Routes. A page puts features together.                              |
| `app-shell`             | The frame around every page: providers, wallet, header, footer.     |
| `features/<name>`       | One area of the product: its data hooks, its rules, its UI.         |
| `components`            | What at least two features draw, with no product data of its own.   |
| `ssot`                  | The release and the SDK, as React context.                          |
| `config`, `lib`, `i18n` | Chains, site settings, amounts, copy. They know nothing above them. |

`server` runs behind API routes and pages; the browser imports only its types.

### A game

`features/casino` splits business from looks:

| Folder   | What it does                                                                                                    | Must not                         |
| -------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `room`   | Runs any game: stake, limits, placing, following the bet, its result (`useGameRoom`)                            | draw, hold copy or know one game |
| `<game>` | `*-rules.ts` (odds and payouts), `*-game.ts` (what the room needs), `*-motion.ts`, then its table, slip and CSS | reach into another game          |
| `table`  | What every table shares: felt, lamp, chips, printer, slip, receipt                                              | know one game                    |

Rules and motion are plain functions without React. `module-oracle.anvil.test.ts` checks every
game's payouts against its Solidity module.

## 2. Printed Objects

Carbon copy (`01-brand.md` §6) boxes only printed objects:

| Object     | What it is                                                     | Where                                             |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------- |
| Receipt    | The record of a finished bet: leaders, stamp, torn edge        | `features/receipt`: home, rooms, the receipt page |
| Slip       | The quote that prints into a receipt; it holds the main action | rooms, liquidity, claims, rewards                 |
| TicketStub | A title and, past the perforation, one figure                  | rooms, portfolio                                  |
| Stamp      | A ring with a word or a number                                 | receipts, the steps of a bet                      |

- Printed figures use `font-print` (`PrintedFigure`); everything else uses `font-text`.
- Ink appears only on paper. On carbon, a printed object sits on its own sheet.
- A printed object takes its amounts as data and computes no money.

## 3. A Shared Component

- has an accessible name, a visible focus and, where it applies, a disabled state;
- uses Carbon copy utilities only, and no variant for one page's mood;
- takes no native `<input type="number">` for an amount and parses none as a float: amounts are
  bigints, their decimals come from the release.
