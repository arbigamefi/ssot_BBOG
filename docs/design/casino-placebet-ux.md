# Casino Place Bet UX & Keeper Settlement

This document defines the production casino round flow. The user-facing promise
is simple:

> A player signs at most two wallet prompts for a normal casino round: ERC20
> approval when needed, then `placeBet`. VRF delivery and settlement happen
> automatically through protocol infrastructure.

The frontend may expose manual settlement only as a delayed fallback when the
keeper path is late.

## 1. Architecture Decision

### 1.1 VRF callback remains lightweight

`GameHub.onRandomWords` must only persist the random payload, mark the bet
`RandomReady`, detach the VRF request, and emit `BetRandomReady`.

It must not call `SettlementRouter.settlePosition` from inside the VRF callback.
This preserves the current invariant that fulfillment must not be coupled to game
settlement complexity.

### 1.2 Settlement is keeper driven

`GameHub.finalize(betId)` remains permissionless. A protocol keeper watches for
`RandomReady` bets and calls `finalize`. The frontend watches the same chain
state and renders a continuous round, but it does not make normal players sign a
settlement transaction.

Manual settlement is only a fallback after a visible delay.

## 2. User Round State Machine

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> placing: Place bet (approval first when the allowance is short)
  placing --> waiting: BetPlaced
  waiting --> slow: 60 s without a number
  waiting --> revealing: RandomReady
  slow --> revealing: RandomReady
  slow --> refundable: refund deadline passed, no number received
  revealing --> settling: the table has shown the number
  settling --> settleOffered: 30 s without a settlement
  settling --> done: BetFinalized
  settleOffered --> done: BetFinalized
  refundable --> done: BetRefunded
  waiting --> unbooked: the number came but GameHub could not book it
  settling --> unbooked: the settlement reverts
  done --> idle: Bet again or Change bet
```

The phases are `RoundPhase` in `features/casino/room/round-phase.ts`, their copy
`casino.table.print.<phase>`. A bet that settles while the table is still showing its number goes from
`revealing` to `done`. An `unbooked` bet leaves the room with a notice and its own page
(`/portfolio/activity/<bet>`), since it can take days; a bet that cannot be read is `failed`.

## 3. Timing

| Phase                            | Player can                              |
| -------------------------------- | --------------------------------------- |
| `waiting`, usually a few seconds | nothing                                 |
| `slow`, from 60 s                | nothing; the slip names the refund time |
| `settling`, the first 30 s       | nothing                                 |
| `settleOffered`                  | settle the bet                          |
| `refundable`                     | refund the stake                        |

## 4. Signing Rules

- Normal path: at most one ERC20 `approve` and one `placeBet`.
- `finalize` must not open a wallet prompt unless the player explicitly clicks
  `Settle result`.
- `refund` must not appear until the contract refund timeout is reached.
- The UI must not describe manual settlement as "claim winnings"; it is an
  operational fallback for delayed keeper settlement.

## 5. Keeper v1 Contract

### 5.1 Triggers

The keeper listens to:

- `GameHub.BetRandomReady(betId, requestId, randomHash)`
- `VRFHub.Fulfilled(requestId, hub, betId, randomHash)`
- periodic scan for `getBet(betId).state == RandomReady`

### 5.2 Redundancy

| Instance        | Delay | Purpose                                              |
| --------------- | ----- | ---------------------------------------------------- |
| primary         | 0s    | first finalize attempt                               |
| backup          | 5s    | separate region, keeper EOA and RPC account          |
| public fallback | 30s   | permissionless manual or future bounty-driven actors |

Duplicate finalization is harmless because `finalize` rejects non-`RandomReady`
state. Keepers must still avoid waste by reading `getBet` before broadcasting.

### 5.3 Failure Handling

| Failure                                    | Response                                      |
| ------------------------------------------ | --------------------------------------------- |
| `finalize` mined success                   | record `randomReady -> settled` latency       |
| estimate gas fails because already settled | mark as raced success                         |
| estimate gas fails for other reason        | retry once, then alert                        |
| tx reverted                                | classify revert, alert if still `RandomReady` |
| RPC timeout                                | switch RPC, backoff retry                     |
| nonce conflict                             | replace with bumped gas                       |

## 6. Frontend Implementation Contract

`useGameRoom` runs every room:

- reads the game's terms, the fee quote, the pool and the balance;
- plans and simulates the bet, then sends the approval and `placeBet` from one click;
- takes the bet's number from the receipt; if it cannot, offers to check the transaction and never
  to place the bet again;
- follows the bet with `GameHub.getBet` and the round's events, not the index, which lags;
- holds the receipt, the balance and the bet list back until the table has shown the number.

The refund is offered only while the bet is still `placed`, past its own `refundDeadline`, with no
number received. It is sent only when the player presses it.

## 7. Result Receipt Contract

The result is the receipt printed on the slip (`04-page-blueprints.md` §4), not a
modal. The slip prints it only after the frontend has a terminal chain read or
terminal receipt with enough facts to tell the player the outcome.

The receipt must show only chain-derived facts (rows in `04-page-blueprints.md` §1):

- `betId`
- `requestId`
- `randomHash`
- `placeBet` transaction hash
- `BetFinalized` or `BetRefunded` transaction hash when available
- payout or refund amount from terminal chain state
- explorer links

If the bet has ended but its amounts are not read yet, the slip keeps printing and the room keeps
asking. Nothing prints without its amounts.

## 8. Don'ts

- Do not settle inside `onRandomWords`.
- Do not make `finalize` part of the normal player signing path.
- Do not block the stage animation on the indexer.
- Do not show a payout the chain has not settled.
- Do not surface VRF/provider terminology without a short user-facing label.
