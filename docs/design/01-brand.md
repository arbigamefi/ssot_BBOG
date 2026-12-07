# 01 · Brand

| Owner | Frontend Lead + Product |
| Status | Active |
| Last Updated | 2026-12-07 |
| Depends on | `../strategy/fullstack-product-architecture.md`, `10-design-tokens.md` |
| Supersedes | The 2026-05-18 dark-dashboard direction |

The ArbiGameFi brand is **Carbon copy** (复写联). The owner adopted it on 2026-11-03 after
reviewing the home page and dice room concepts, and added the table layer on 2026-11-09 after
the receipt-only dice room "didn't feel like a game".

## 1. What the brand has to prove

| Reader                      | What they must be able to see                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Player                      | The money stays in their wallet until they bet, the odds and the most they can win are on the slip before they sign, and every result has a receipt they can check. |
| Liquidity provider          | What their deposit funds (the house pool), what it can lose, and how and when they can take it out.                                                                 |
| Auditor, regulator, partner | The site claims only what the contracts and the release do.                                                                                                         |

The brand serves these readers. It is never a promo skin over them.

## 2. Concept

Every bet prints two copies: one goes to the player's wallet, one stays on chain. The
settlement receipt is the product's strongest asset, so it is the visual language itself, not
an illustration on a card.

- The home page shows real receipts as evidence.
- A game room has two layers: **the table is immersion, the paper is trust.**
  - **The table** is the game: a physical object (felt, a padded rail, the layout printed on
    the felt, a ball, chips) whose motion follows the bet's chain state. The dice ball rolls
    while Chainlink VRF has not answered and stops on the number it returns.
  - **The paper** is the proof: one sheet that starts as the quote (the slip), prints into the
    receipt when the ball stops, and is torn off for the next bet.

## 3. Colour roles

| Token             | Role                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `carbon`          | The dark surface. Headings on paper.                                                        |
| `carbon-deep`     | Status strips and the footer: quieter than anything under them.                             |
| `paper`           | The light surface, and text on carbon.                                                      |
| `ink`             | Carbon-copy ink: printed objects (receipts, slips, stubs, stamps) and things you can press. |
| `ink-bright`      | Ink under the pointer.                                                                      |
| `faded`           | Secondary text on paper; the edge of an input on paper.                                     |
| `thermal`         | Lines that separate content on paper; disabled text.                                        |
| `on-carbon-muted` | Secondary text on carbon.                                                                   |

Rules:

- Ink never sits on carbon (1.43:1). On carbon, links and buttons are paper.
- Thermal is too light (1.73:1) to mark a control's edge. Inputs on paper use faded.
- No other hue exists. Games, liquidity and portfolio get no colour families of their own.
- A page alternates carbon and paper sections. The home page puts the hero and liquidity on
  carbon, and verification, games and steps on paper.

The table layer has its own materials (`felt`, `rail`, `groove`, `print`, `ivory`, `lamp`,
`chip`). They are used only on a game table, never on a page surface or on paper.

Values and contrast figures are in [`10-design-tokens.md`](./10-design-tokens.md).

## 4. Type

- **Schibsted Grotesk sets every word**, at 400, 600 and 800 only. Chinese uses the system's
  own Chinese face (PingFang SC, Microsoft YaHei, Noto Sans CJK SC), with a body line height
  of 1.8.
- **Doto 800 prints figures only**: the net result on a receipt, multipliers on ticket stubs,
  and win chances, multipliers and rolls in a game room. Doto's full stop looks like a plus, so
  the decimal point stays in Schibsted. Signs use Doto's own glyphs; minus is U+2212.
- **Small amounts and hashes** use Schibsted 600 with tabular figures. The product uses no
  monospace face.
- **Five text sizes**: note, body, lede, heading, display. Receipts and stubs add two figure
  sizes, total and price. Phones get a smaller step; nothing scales with the viewport width.
- **Chinese headings** use weight 800 and break only at punctuation (`word-break: keep-all`), so
  a word such as 每一注 never splits.
- No sentence gets one phrase in bold or a different colour to make it stand out.

## 5. Lines and edges

There are four kinds of line, and nothing else:

| Line       | Meaning                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------- |
| 1px solid  | Structure: section tops, table rows, ticket edges                                             |
| 2px dashed | A tear or cut: the divider inside a receipt, a stub's perforation, the line on the dice scale |
| 2px dotted | A leader between a label and its amount on a receipt                                          |
| 2px ring   | A stamp: the settled stamp, step numbers, the 18+ mark                                        |

A torn zigzag edge means a finished receipt. Paper still being filled in or printed has plain
edges.

## 6. Printed objects

On the page and on paper, only printed objects are boxed: receipts, slips, ticket stubs and
stamps. Nothing else on the site is a card. Lists sit under a 1px top line on the page grid.

A game table is the one object outside this rule. It is drawn as a thing on the page (felt in a
rail, under a lamp), and its layout is printed on the felt in paper-white ink, never as cards.

## 7. Wins and losses

On paper there are no win or lose colours. A win is printed in ink; a loss is blank paper. No
confetti and no celebration copy: the receipt states the facts, including the house edge taken
from a win.

On the table a net win is paid the way a dealer pays it: chips slide from the house onto the
bet, the net amount lights up on the felt, the winning print brightens and the lamp warms, more
for a bigger multiple. A loss, or a payout below the stake, gets nothing. The rules are in
`02-voice-and-copy.md` §11.

## 8. Logo

- Use the `ArbiGameFi` wordmark in the header.
- Use the geometric mark only for the favicon, app icon and tight spaces.
- Do not animate, gradient-fill, stretch, shadow or recolour the wordmark.

## 9. Imagery

Allowed: real receipts and chain data, diagrams drawn from the brand's lines, and the icons
already in use.

Not allowed: casino photography, coins, stadiums, AI illustrations, mascots, decorative
external image URLs and per-game visual brands. Chips appear only as table objects drawn from
the table tokens, never as pictures.

## 10. What the brand leaves out

- all-caps labels above headings;
- metadata strings joined with middle dots;
- arrows appended to button and link text;
- numbered markers, except where the content is a real sequence (the three steps of a bet);
- gradient washes and soft shadows used as decoration.

## 11. Where It Lives

Every page is in Carbon copy: the site header and footer (`app-shell/SiteHeader.tsx`, `SiteFooter.tsx`, with the one
navigation of `03-information-architecture.md` §4), the home page (`app/(marketing)`,
`features/home`), the casino lobby (`app/(product)/casino/pageClient.tsx`), every game room
(`features/casino/*-room`), the receipt page (`app/(product)/casino/receipt`), the liquidity page
(`app/(product)/liquidity`, `features/liquidity`), the player's portfolio, bets and claims
(`app/(product)/portfolio`, `features/portfolio`), the rewards page (`app/(product)/rewards`,
`features/rewards`), help (`features/support`), system status (`features/status`), operations (`features/ops`), the legal pages
(`features/legal`), the dialogs (`components/overlay`, `app-shell/compliance`) and the error pages
(`components/state-page.tsx`).

- **Rooms.** The dice room's table is the reference for the others. Every room reads the same
  controller (`features/casino/room/use-game-room.ts`) and renders its own table and slip in one layout (`features/casino/table-room/table-room.tsx`).
- **Lobby.** No paper: each game is its room's table in miniature
  (`features/casino/lobby-tables.tsx`, pieces in `features/casino/table-vignettes.tsx`, the
  `table-tile` utilities). The home page prints the game stubs (`features/casino/game-stubs.tsx`),
  and every stub is the one `TicketStub` (`features/casino/ticket-stub.tsx`).
- **Receipt.** The home printer, the rooms and the receipt page print one receipt
  (`features/receipt`): its model, sheet and figures are shared, and the page adds each game's draw,
  the randomness fee and the claim.
- **Liquidity.** The page reads one controller (`features/liquidity/useLiquidityPool.ts`). What a
  deposit earns, loses and how it leaves stand on carbon beside the paper slip; each deposit NFT is
  a stub on the withdrawal slip.
- **Portfolio.** The three wallet pages share one carbon head (`features/portfolio/portfolio-head.tsx`)
  with the wallet menu's links. What can be claimed is a paper slip; the newest bets are stubs; the
  full list is plain rows on paper. A finished bet opens its receipt, an open one its own page.
- **Rewards.** Two things are printed: the referral link, and one example bet with its house edge
  split at the rates read from the contracts.
- **Help, status and legal.** Plain rows of a title and its text, all in the open. One thing is
  printed: the latest status check.
- **Operations.** What needs a person now, in words, beside the keeper's printed report; everything
  else is plain rows.
- **Share cards and the app icon.** A shared link shows a printed sheet on carbon (`app/og`). The mark
  is a paper hexagon with an ink dot on carbon (`public/favicon.svg`).
- **Dialogs.** A dialog is a paper slip over the page (`SlipDialog`), and the wallet dialog takes the
  same paper. What only informs stays at the bottom edge on deep carbon: the cookie question, the
  install offer and the notices.
- **Error pages.** A missing page, a failed page, a closed or missing game and a self-excluded player
  get one layout on carbon (`StatePage`): what happened, then what to do. A printed slip carries the
  one figure there is, such as the error ID.

## 12. Verification

```bash
rg -nE "bg-\\[#|text-\\[#|border-\\[#|shadow-\\[" frontend/apps/web/src
rg -nE "game.*(purple|emerald|amber|fuchsia|rose)|--game-" frontend/apps/web/src
rg -nE "http.*(grainy|unsplash|pexels|pixabay)" frontend/apps/web/src
pnpm -C frontend/apps/web exec vitest run src/styles
```
