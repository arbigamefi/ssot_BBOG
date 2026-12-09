# 04 · Page Blueprints

This file records what each page is for and what it must show. It is not a gate before code
changes. Pages are rebuilt in Carbon copy in the order of `01-brand.md` §11; every figure on a
rebuilt page comes from the release manifest, a chain read or the bet index, never from copy.

## 1. Shared: the receipt

The home page, the game room and the receipt page print the same receipt.

Rows, with exact amounts (the token's full decimals, never rounded):

1. stake;
2. won: the gross payout, before the house edge;
3. house edge: the amount and its rate ("2% of the win", ADR-0007 fee on payout);
4. paid to wallet: the net payout;
5. unused stake returned, when there is one;
6. the result: the game's line and side, and the roll of every round.

Under a dashed tear line: bet id, request id, random hash, the place-bet and settlement
transactions, and the randomness fee actually charged (`vrfFeeCharged`), each with an explorer
link. A settled receipt carries the settled stamp and a torn edge. `HouseEdgeAllocated` is the
turnover allocation, not the fee taken from a win, and is labelled as such.

## 2. `/`

Purpose: show what ArbiGameFi is and let a visitor check it.

Must show, in this order:

- **Hero, on carbon.** What the product is in one sentence, the site state
  (`02-voice-and-copy.md` §8) and its one action, and a real receipt beside it. The receipt
  rotates through the latest settled bets, wins and losses alike, never only wins. On a phone the
  receipt's net result is inside the first screen.
- **Games, on carbon.** The lobby's felt tables, one per enabled game, with its win chance and what
  it pays.
- **Verify, on paper.** A table of what the player can check and where: randomness, contract
  source, the house edge, the governance timelock and system status. The
  guardian joins it when the release manifest carries the guardian's address; the licence when
  the operator's licence number is published.
- **Three ways in, on carbon.** Play, refer or fund: one sentence and one link each, beside a sheet
  that divides one bet's house edge at the rates read from the contract. No promised returns, no
  second-level referral, and the worst case of a deposit stands in its sentence. While betting is
  closed nothing can be earned by referring, so it is left out.
- **Footer, on carbon-deep.** Official channels with the support address, legal pages, restricted
  regions.

How a bet works, step by step, is answered on `/support`.

A visitor who came through a referral link sees whose it was and what it gives them back, on one
line at the top of `/`, `/casino` and a receipt, until a referrer is recorded for their wallet.

Failure behaviour: a figure that cannot be read shows `—`; the page still renders.

## 3. `/casino`

Purpose: game discovery. **The tables are the page:** one line holds the title and the site state,
the tables follow at once, all eight in the first screen of a 1440 × 900 window, and no prose explains
them.

Must show:

- one small felt table per game the current release ships, simplest first (coin toss, dice,
  roulette, baccarat, sic bo, slots, plinko, keno): the room's rail, felt and lamp with the game's
  piece drawn at rest, and printed on the felt its name, its win chance
  range as its room counts it and the most one bet can return after the release's house edge,
  rounded down ("Pays" for coin toss, "Up to" for the rest). Four to a row on wide screens, two
  from 1100 px down, with the two figures stacked from 560 px down. Each table is one link whose
  name reads the name, one line on how to play, the win chance and the pay; pointing at one dims
  the others. No paper on the page: paper is for
  the slip and the receipt in the rooms;
- nothing for a game GameHub has disabled: it takes no new bets, and its room shows the closed
  state;
- the site state beside the title: in preview the official Telegram channel is the only action,
  on a test chain the copy says the USDC has no value and links the faucet, and live prints no
  state;
- what the bet index has counted so far (bets, players, total staked), once it has counted a bet.

## 4. `/casino/[slug]`

Purpose: the betting room. It has two layers (`01-brand.md` §2): **the table is immersion, the
paper is trust.** The dice room is the reference; every other game keeps its structure and
draws its own table: roulette, slots, keno, plinko, coin toss, baccarat and sic bo. A slug with no
table shows "Game not found".

### Layout

- **The room bar** (`features/casino/table/room-bar.tsx`). Under the site state, one line: every
  open game by name, in the lobby's order, yours underlined, and at the right end Rules and Sound
  (icons alone on a phone). Where the games do not fit they scroll sideways and start on your own.
  The bar names the game, so the page title is for screen readers only. A bet left open still
  settles and prints in the portfolio.
- **The rules** open on a slip (`rules-slip.tsx`), never on the felt: how to play, what it pays,
  the smallest stake and most rounds, the fees, and the refund, with the game's contract.
- **One felt for every game** (`table/felt.tsx`), at least 610px tall on a desktop: the bet's
  figures in Doto at the top left, the last results at the top right, the game between them; then
  one line for the net amount of a win and the dealer's call, with the table's own button at its
  right end (Clear chips, Clear picks); and the betting layout along the player's edge. At 620px
  or less the figures and results share a row and the game goes under them.
- **Desktop.** The table takes the width. On the right a paper column of 360–400px: a thin paper slot level with the top of the
  felt, one status line above the slot (a 7px light and its text), and the slip and receipt
  hanging from the slot, top-aligned with the felt. Only the slot of the printer is drawn.
- **Tablet (up to 1080px).** The table first, then the slot and the slip under it.
- **Phone (up to 720px).** No slot. The slip is a sheet docked to the bottom of the screen.
  Closed, it shows one summary line, the stake input and the main button, so the table and the
  button share the screen; after a result it shows the rolled number, the net result, and Bet
  again and Change bet. Tapping the summary opens the full slip or receipt. The page leaves room
  at the bottom for the sheet.
- **Recent receipts.** Under every room, the latest bets on that game, each linking its receipt.

### The table (dice)

- Indigo felt with a fine noise under one overhead lamp, a padded dark rail, and a carved lane.
- Printed on the felt in paper-white ink: the 1–100 scale, Win chance and Pays in Doto, and two
  betting spots ("Roll under, 1 to N" and "Roll over, N+1 to 100") with a chip on the chosen one.
  The winning numbers are a field of printed dots in the lane.
- A paper puck on a dashed cut sets the line; it is dragged, and a keyboard range carries the
  same value. Win chance is 2%–97% (under 2–97, over 3–98).

- **The ball follows the bet's chain state.** While the random number is awaited it rolls back
  and forth along the whole scale and the readout above it shows only the number under it. When
  the number arrives it rolls on at the speed it has until it has room to slow down, slows to the
  number and stops with a small settle; the readout becomes a paper tag. It never reverses, never
  overshoots and never slows down for the line. With several rounds each later round rolls from
  rest, a pin marks each landing (filled when that round won) and the status reads "Round k of
  n".
- A net win is paid on the table (`02-voice-and-copy.md` §11). A loss gets nothing.

### The table (roulette)

- The same felt, rail and lamp. The felt holds a tilted single-zero wheel (red and black pockets,
  a green zero, deflectors and a four-armed turret), and under it the horizontal layout printed
  in paper-white ink, on every screen size: 0, the 3 × 12 numbers, the three columns, the dozens
  and the six outside bets (1–18, Even, red, black, Odd, 19–36).
- **One bet is the union of the chips.** Each spot the player taps gets a chip; the numbers under
  all chips are one bet that pays `floor(stake × 37 ÷ k)` on any of its `k` numbers, less the
  release's house edge. Win chance is printed to one decimal; The figures are Win chance, Pays and Numbers. The table opens with a chip on red.
- Hover, keyboard focus or a 380ms long press previews the numbers a spot covers; a long press
  places no chip. Clear chips empties the layout. An empty layout or one that covers all 37
  numbers cannot be bet, and the slip says why.
- While the bet is placed "No more bets" lies across the layout for 1.5s. On a phone the felt
  scrolls into view after the bet, so the wheel is on screen when the number arrives.
- **The ball follows the bet's chain state** (`12-motion.md` §5): it circles the track until the
  number arrives, then drops into that pocket. The pocket lights, the other pockets dim, a dolly
  marks the winning number on the layout and a big result ball (68px, 52px on a phone) sits at
  the wheel's top right.
- Results are coloured number balls (red, black, green) in the status line, the last 12 results,
  the slip's head and the receipt; screen readers hear "17, black".
- A net win is paid in chips onto the winning spot. A loss gets nothing.

### The table (slots)

- The same felt, rail and lamp. A machine is set into the felt like the dice lane: a recessed
  window holding three ivory drums with curved shading top and bottom, and two paper pointers at
  the pay line. The eight symbols (cherry, lemon, bell, diamond, crown, star, BAR, 7) are drawn
  in the table's two inks, navy and lacquer red, like an old reel strip.
- Under the machine the pay table is printed on the felt: three lines, each with its tiles, its
  name, how often it comes up ("1 in 512", "7 in 512", "168 in 512") and what it pays, the stake
  included and the release's house edge taken (64×, 16× and 2× gross). On a phone the odds sit under the name.
- The figures are Win chance (34.4%, 176 in 512) and Top prize. A pair is a net win.
- **The reels follow the bet's chain state** (`12-motion.md` §5): they spin at full speed until
  the number arrives, then stop left to right on their symbols, each with a small bounce.
- The line a result hits lights up and so do the reels that make it. With several rounds the
  status reads "Round k of n". On a phone the felt scrolls to
  the top after the bet, so the reels and the pay table sit above the docked slip.
- Results are three-symbol strips in the status line, the last 12 results, the slip's head and
  the receipt, with a red edge when that spin paid; screen readers hear "seven, seven, seven".
  The slip's quote lists what each line pays for the stake.
- A net win is paid in chips onto the line that was hit; three alike or better warms the lamp
  further. A loss gets nothing.

### The table (keno)

- The same felt, rail and lamp. The hero is a glass blower: a round globe with a chrome rim, two
  collars and a stand, holding fifteen ivory balls; a glass tube rises from its top and runs over
  to a rack of five slots beside it.
- The figures are Win chance (at least one hit that pays more than the stake: 24.2% for three picks
  with a 2% edge), All hit pays and Picked; results read "2/3". The board is fifteen numbers in one
  row, or in rows of five on a narrow felt, each taking a chip when picked. A sixth pick is refused
  with a hint. Quick pick, beside the call, swaps the picks for as many others, or picks five when
  there are none.
- Under both the pay strip is printed on the felt: a column for each number of hits from 0 to the
  numbers picked, with what it pays per round (stake included, house edge taken, rounded down)
  and how often it comes up ("26.4%", or "1 in 3003"). A pay below the stake is printed soft, so
  a partial refund never reads as a win.
- **The balls follow the bet's chain state** (`12-motion.md` §5): they tumble on the air jet until
  the number arrives, then the round's five go up the tube one by one into the rack. Each marks
  the board as it lands: a dashed ring on a drawn number, a red chip on one of the player's.
- The hit column of the pay strip lights; with several rounds the status reads "Round k of n" and
  each round's marks clear before the next is drawn. On a phone the felt scrolls to the top after
  the bet, so the blower, the board and the pay strip sit above the docked slip.
- Results are the drawn numbers as small ivory balls, the player's in red, in the status line, the
  slip's head and the receipt; screen readers hear "Drew 1, 4, 7, 9, 12. 2 of 3 hit." The slip's
  quote gives what all hit pays for the stake.
- Only a net win is paid in chips, onto the column that was hit. A pay below the stake gets
  nothing, like a loss.

### The table (plinko)

- The same felt, rail and lamp. The hero is a pin board set into the felt like the slots window: a
  recessed well with eight rows of ivory pins, the outer pins making the triangle and the last
  row's pins standing on the walls of nine cups. A chrome cradle at the top holds the lacquer-red
  ball over a gate.
- Under the well, a column under each cup, the pays are printed on the felt: what the cup pays per
  ball (stake included, house edge taken, rounded down to three figures: 24.12 prints as 24.1) and
  how often a ball lands there (0.4%, 3.1%, 10.9%, 21.9%, 27.3%). A pay below the stake is printed
  soft, so a partial refund never reads as a win.
- The figures are Win chance (28.9% at every risk with a 2% edge: the outer six cups win), Outer
  cups and Middle cup; results read "8.10×". The risk is three tabs along the player's edge (Low,
  Medium, High; the chosen one is a paper tab, and they lock while a bet is out). The rules say
  risk changes what the cups pay, never where the ball goes.
- **The ball follows the bet's chain state** (`12-motion.md` §5): it rocks in its cradle until the
  number arrives, then falls along the eight bounces the number chose, lighting each pin it hits
  and leaving a dotted trace, and bounces to rest in its cup. With several balls they rain down
  and the last falls on its own; one ball rests in each cup and a tag over it counts the rest ("×3"), and the status
  reads "Ball k of n". On a phone the felt scrolls to the top after the bet, so the board and the
  pays sit above the docked slip.
- Results are the path as eight printed ticks (\ for a left, / for a right) with the cup's pay, in
  the status line, the slip's head and the receipt; screen readers hear "Bounced left, right, …
  into the 8.10× cup." The slip's quote gives what an outer cup pays for the stake.
- Every cup a ball landed in lights. Only a net win glows and is paid in chips, onto the label of
  the best cup the balls reached, under the ball and never over it. A pay below the stake gets
  nothing, like a loss.

### The table (coin toss)

- The same felt, rail and lamp, seen from above. The hero is the coin over a ring printed on the
  felt: a thick token with a reeded edge, heads ivory with a navy sun, tails lacquer red with an
  ivory moon, with no words on either face. The coin is 184px (140px on a phone).
- The figures are Win chance (50.0%) and Pays (1.96× at a 2% edge); results are small coins, the
  ones that matched your call ringed.
- **The call is two spots printed on the felt** under the coin: Heads and Tails, each with a small
  coin and "Pays 1.96×". Your chip sits on the chosen spot (on a phone, on its top-right corner);
  the spots lock while a bet is out.
- **The coin follows the bet's chain state** (`12-motion.md` §5): placing the bet tosses it, and
  it spins over the felt until the number arrives. Then it comes down still turning, ends exactly
  on the side the number chose, touches the ring, rattles and lies flat. For several flips it is
  tossed again from there, and the status reads "Flip k of n". On a phone the felt scrolls to the
  top after the bet, so the coin and the spots sit above the docked slip.
- The side that came up lights its spot. Results read "Landed Tails. You called Tails." (or "Last
  flip landed Tails. 2 of 3 flips matched your call.") after a printed mark of the side, in the
  status line, the slip's head and the receipt. The slip's quote gives what a match pays for the
  stake.
- Only a net win turns your chip red and is paid in chips, stacked beside your chip.

### The table (baccarat)

- The same felt, rail and lamp, seen from above with the dealer's side at the top: a dark shoe
  showing the next card's back, Win chance and Pays for your side, then the Player and Banker hands, each a frame printed on the felt with its name, its
  total in Doto and dashed card spots. The third spot lies sideways, outside the first two; on a
  felt of 620px or less it goes under them.
- The cards are ivory with navy and lacquer-red ink and a navy lattice back with a paper border;
  pictures show only their letter in a printed frame. They are 72 × 100px, 56 × 78px on a narrow
  felt and 46 × 64px on a phone.
- **Your bet is three spots printed on the felt** under the hands: Player, Tie and Banker, each
  with "Pays 2.19×", "Pays 10.26×" or "Pays 2.13×" (at a 2% edge). Your chip sits on the chosen
  spot's top-right corner; the spots lock while a bet is out.
- **The cards follow the bet's chain state** (`12-motion.md` §5): placing the bet deals four blank
  cards face down, P, B, P, B; they stay down until the number arrives. Then they turn over in
  dealing order and each side's total counts up; the status says "Banker has a natural 9." or
  "Player draws a third card.", and a third card slides out of the shoe and turns only when the
  rule says so. For several hands the cards are swept and the next hand is dealt, and the
  status reads "Hand k of n". On a phone the felt scrolls to the top after the bet.
- The winning hand's frame and its spot light; the other hand dims, and a tie lights both. A tie
  loses Player and Banker bets; the rules say so, with the card values and that suits are for show (the contract draws ranks only; suits are random in the browser, the
  same on the felt and the receipt).
- The results are a bead road of the last results: six beads a column, twelve columns,
  Player a blue bead, Banker red, a tie paper, the newest ringed.
- Results read "Banker wins, 9 to 6. You backed Banker." (or "Last hand: Banker wins, 9 to 6. 2 of
  3 hands won."). The receipt prints the last hand under it, card by card, red for hearts and
  diamonds.
- Only a net win turns your chip red and is paid in chips, stacked half over your chip and
  leaning left.

### The table (sic bo)

- The same felt, rail and lamp. In the middle a dark dish under a glass dome with a highlight, a
  rim and a knob, 212px across (148px on a phone); three ivory dice of 40px (30px) lie in it, navy
  pips with the one and the four in lacquer red. The figures are Win
  chance and Pays.
- **The layout is printed on the felt below**, as at a real table, in four rows: Small (4 to 10),
  Any triple and Big (11 to 17); the six doubles and six triples as small dice; the totals 4 to 17
  (two rows of seven on a felt of 620px or less); the single faces 1 to 6. Each area prints its
  pays at a 2% edge: Small and Big 2.01×, any triple 35.28×, a triple 211.68×, a double 13.23×, a
  total 70.56× to 7.84×, a single face 1.96× a die. Your chip sits on the chosen area's top-right
  corner; the layout locks while a bet is out. One area is one bet, as the contract takes it.
- **The dice follow the bet's chain state** (`12-motion.md` §5): placing the bet brings the dome
  down and shakes it, the dice tumbling and bouncing off the glass, until the number arrives. Then
  the dice settle on their faces in a loose triangle and the dome lifts up and to the right. For
  several rolls the dome comes down again, shakes and lifts on the next roll, and the status reads
  "Roll k of n". On a phone the felt scrolls to the top after the bet.
- Every area the dice make true lights, whatever you bet on; your chip turns red only on a net
  win. The rules say the dice are fair VRF dice, that Small and Big lose
  on any triple, and what a single face pays for one, two and three dice.
- The results are three small dice each, a paid roll ringed, this visit only.
- Results read "Total 14. You bet Big." after three small dice (or "Last roll, total 6. 1 of 3
  rolls paid."). The slip's line for a single face lists what one, two and three dice pay.
- Only a net win is paid in chips, stacked on your chip at its own size.

### The paper

The slip is one sheet through the whole bet, with no overlays:

1. **Quote.** The game line, the most the player can win, the total stake for several rounds,
   the randomness fee as "up to X ETH" (the amount the wallet attaches), rounds, stake and the
   main button. The button keeps one width and never repeats the stake, so the stake field does
   not move. The fee is printed to two figures and, but in Chinese, named "Fee", so its line never
   wraps. A closed phone sheet gives the total stake in place of the win for several rounds.
2. **Wait.** Once the bet is placed a short waiting slip feeds out of the slot. The status line
   reads "Waiting for the random number, N s" with a slow blink, then "Number received" while
   the ball rolls.
3. **Print.** When the table has shown the result (`12-motion.md` §5) the receipt prints out of the slot ("Printing receipt", fast
   blink, then "Receipt printed"), is stamped "Paid to wallet" or "Settled" and has a torn edge.
   It can be shared from its net result: the system's share sheet on a phone, a copied link
   elsewhere. The full proof is one link away ("On-chain proof"), on the receipt's own page.
4. **Tear off.** "Bet again" or "Change bet" tears the receipt off first; the room's recent
   receipts list the bet once the bet index has it.

Rules:

- The main action stays in one place in every state. When a single action fixes a problem, the
  button becomes that action ("Lower to 1.06", "Switch to Base Sepolia", "Get test ETH") and the
  reason sits above it.
- Late randomness, manual settlement and refund follow `casino-placebet-ux.md`; they are states
  of the slip, not dialogs. The ball stops rolling when a refund is offered.
- The receipt states the facts; the table never contradicts it. Every figure comes from the
  chain read the receipt uses.
- Raw RPC/viem/contract errors never render as product copy.

## 5. `/casino/receipt/[chainId]/[betId]`

Purpose: the permanent, shareable receipt. It prints §1 in full and links back to the game.

- **On carbon:** the bet's title, one sentence on what it is, "Play {game}" and "Copy link";
  the receipt prints out of the slot beside them. Each game's draw (rolls, coin sides, numbers,
  cards) and the randomness fee are read from the chain when the bet belongs to the release the
  site runs; otherwise the fee prints `—`. The bet index records no place-bet transaction, so the
  receipt prints the bet's block and links the settling transaction.
- **On paper, folded:** where the facts come from (player, referrers, asset and GameHub contracts,
  block, last event, index or chain logs) and the `HouseEdgeAllocated` turnover allocation.
- **States:** loading prints an empty sheet with the feed bar; a placed or randomness-ready bet
  is paper still printing (stake, request, refund time, no stamp) and the page asks again every
  10 seconds; a finished bet whose amounts are not all indexed prints the same way; a missing bet
  and an unreadable index each get their own title and action. A void, or a payout held at
  settlement, carries the claim on the receipt.

## 6. `/portfolio`

Purpose: the player's own overview, reached from the wallet menu.

Must show:

- what waits to be claimed, on a paper slip beside the title, with the way to the claims page;
- where the money is, per asset: in the wallet, in the house pool, in open bets;
- the newest bets as stubs, and the way to all of them.

A total that could not be read in full is left out, never shown as zero. Without a wallet the page
asks for one and shows nothing else.

## 7. `/portfolio/activity`

Purpose: the player's ledger.

Must show every bet with its stake, net result and status, filtered by open, won, lost and returned.
A refund and a void return the stake, so neither is a loss; a finished bet whose amounts are unknown
is neither won nor lost. A finished bet opens its receipt.

`/portfolio/activity/[betId]` is one bet: where it stands and what can be done about it (refund,
settle, void, claim) on paper, then what happened and its proof on chain.

## 8. `/portfolio/claims`

Purpose: claim returned stakes, rewards and randomness fee refunds.

Must show:

- each claimable amount with its own button, which claims all of it;
- rewards that are not claimable yet, apart from those that are;
- why nothing can be sent, when the wallet or the site cannot;
- what each line is, behind the tip beside it.

## 9. `/liquidity`

Purpose: the entry for liquidity providers. Details in
[`liquidity-page-spec.md`](./liquidity-page-spec.md).

Must show:

- the house pool per asset: cash, reserved payouts and free capital;
- what a deposit funds and the worst case, before the deposit form;
- deposit and withdraw, with the 24-hour lock and its deadline;
- a clear reason when a rule blocks an action.

Order: the three answers (earn, lose, leave) and the slip on carbon; the pool's three figures, with
every balance and contract under one disclosure; what the games have made, stated as the whole
pool's result and never a deposit's return; the rules and the scheduled changes on carbon; and the
connected wallet's history. Phones read the answers before the slip, and nothing is docked.

## 10. `/rewards`

Purpose: referral and rebate rewards, paid in USDC.

Must show:

- the wallet's referral link, to copy or share, and who referred the wallet;
- the live rates and one worked example, read from the contracts and never written into copy;
- where a reward's money comes from, that a rebate needs a referrer, and that a referrer is final;
- with a wallet: what is claimable, vesting and locked, with the action that unlocks it, and the bets
  it referred, without who won them;
- the way to claims, which is where everything is claimed.

Order: the offer and the link slip on carbon; the wallet's rewards and referred bets; the three
steps; the terms beside the example sheet on carbon.

## 11. `/status` and `/ops`

`/status` is public proof for the active chain: whether things work, in one sentence and on a printed
slip; what each check (settling bets, bet records, the contract list) means for a bet; every contract
with its explorer page; the governance queue. It reads `/api/healthz` every minute and never shows a
check's own message, which is written for operators.

`/ops` answers an operator's one question first: what needs a person now, worst first and in words,
or nothing. Beside it is the keeper's last report on a printed slip. Below are the keeper, the house
pools and how far each scan has read, then every governance change ever scheduled, newest first. A
paused pool is not a fault: pausing is how betting is kept closed. Contract addresses stay on
`/status`, and a service's own error text stays in the raw report
(`/ops/casino-keeper-health.json`).

## 12. `/legal/*` and `/support`

Static pages: a simple text layout, no wallet requirement, no marketing claims the protocol does
not support.

- `/support` groups its questions by the moment a player asks them, each answer folded under its
  question. How to start follows the site state; the faucets appear on a test network only. Its only
  contacts are the support address and the official channels.
- `/legal/*` sets the key points on carbon beside the title and the full text on paper. The date
  under the title is `TERMS_VERSION` (`config/legal.ts`); moving it asks every player to accept the
  terms again.

## 13. Cross-Page Requirements

- Every CTA points to a real current route.
- Every page has a loading and degraded state.
- Product copy is localized.
- Chain/release facts come from release artifacts or SDK reads, not guesses.
- Error states tell the user what to do next.
- Explanations are folded: a term's behind its tip (`components/tip.tsx`), a rule's or an answer's
  under its heading, a slip's small print under its name (`components/fold.tsx`). Never folded,
  because the player signs on it: that a deposit can fall to zero, the 24-hour lock, and the most
  the randomness fee can be.

The entry gate opens on `/casino`, the pages under it and `/liquidity`, not on the rest of the site.
It asks for age, location and the terms, and opens again for anyone who accepted an earlier
`TERMS_VERSION`. Taking money out never depends on it: on `/liquidity`, "Withdraw only" opens the
withdrawal slip without accepting, and choosing Deposit brings the gate back.
A running self-exclusion can be made longer from the responsible-gambling slip, never shorter.

## 14. Verification

```bash
pnpm -C frontend/apps/web test
pnpm -C frontend/apps/web build
rg -n "BetNotFound|readContract|Contract Call|viem@" frontend/apps/web/src
rg -n "href=\\\"/(dice|roulette|games|bets|account|invest|pools|bankroll)" frontend/apps/web/src
```
