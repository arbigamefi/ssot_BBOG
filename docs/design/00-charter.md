# 00 · Frontend Charter

What the website is for, what it leaves out, and the rules that hold it together. Where this
disagrees with `../strategy/fullstack-product-architecture.md`, that wins.

## 1. What It Is

A non-custodial casino a player can use without reading a manual and check without trusting us.
The table is for playing; the receipt is for proof ([01-brand.md](01-brand.md)).

- A player chooses a bet, stakes, signs once (twice when a token needs approval) and watches the
  table play the result. Settling is the keeper's work, never the player's.
- Every bet leaves a receipt whose amounts and proof come from the chain.
- A liquidity provider sees what the pool holds, owes and has earned, and how a deposit leaves.

## 2. What It Leaves Out

- a native app, a fiat on-ramp, chat;
- loyalty tiers, streaks, wheels of fortune, jackpot meters, promotional banners, mascots;
- white-label or operator versions, and themes.

## 3. Principles

1. **Proof before decoration.** Addresses, transactions and the release are one click away.
2. **One way to do a thing.** Fix the shared piece instead of adding a second one.
3. **Every state is designed.** Loading, empty, failed, closed and blocked are part of a page.
4. **Runtime before cleanup.** A correct bet matters more than tidy code.
5. **Delete what is replaced.** Git history is the archive.

## 4. Rules

| Rule                                                                                 | Held by                 |
| ------------------------------------------------------------------------------------ | ----------------------- |
| One source of design tokens, no colour literals, no per-game colours                 | `frontend-precheck.mjs` |
| Layers import downwards only ([11-component-library.md](11-component-library.md) §1) | ESLint                  |
| Wallet libraries only in `app-shell`; viem only there and on the server              | ESLint                  |
| No prototype routes; no `pageClient.tsx` over 600 lines                              | `frontend-precheck.mjs` |
| Every locale has every key                                                           | `i18n/config.test.ts`   |
| Every transaction is simulated before the wallet opens                               | the SDK's plan          |
| No raw RPC, viem or contract error on screen                                         | review                  |

Use an ADR for a decision that changes product direction, a runtime boundary, contract-facing
behaviour or launch risk. Otherwise change the nearest document in the same pull request.
