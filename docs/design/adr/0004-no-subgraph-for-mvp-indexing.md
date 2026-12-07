# ADR-0004 · No Subgraph For Shared Indexing

| Status | Accepted |
| Date | 2026-05-17 |
| Owner | Frontend Lead + Protocol Lead |
| Reviewers | Product Lead |
| Supersedes | None |
| Superseded by | None |
| Affects | `docs/design/durable-bet-index.md`, `docs/design/14-data-and-state.md`, `frontend/apps/keeper/README.md` |

## 1. Context

The frontend needs shared recent-bet data for the home page and casino room
feeds. The repository has no The Graph subgraph implementation: no
`subgraph.yaml`, GraphQL schema, mapping handlers, or `@graphprotocol/*`
dependency.

The shared API uses the Postgres index described in
[ADR-0005](./0005-postgres-durable-bet-index.md).

## 2. Decision

Use the existing API, durable Postgres index, and RPC read paths for shared
casino indexing, without a The Graph subgraph.

## 3. Rationale

- Current query shapes are simple: recent bets, by-game feeds, by-player
  activity, and terminal proof lookup.
- A browser's own replay (removed 2026-12-07) made every visitor scan the
  public RPC for what the server already holds, and could not represent a
  global feed.
- Introducing GraphQL schemas and subgraph deployment before complex query
  requirements exist would add operating cost without improving protocol
  truth.
- Result amounts come from terminal contract state; transaction receipts supply
  payment evidence, as defined in [ADR-0006](./0006-casino-terminal-receipt-view.md).

## 4. Alternatives Considered

| Alternative | Pros | Cons | Why not chosen |
| --- | --- | --- | --- |
| The Graph subgraph | familiar indexed GraphQL API, third-party queryability | new schema, deployment, lag, fallback, and network/self-hosting operations | overbuilt for current query shapes |
| Browser replay only | replayable | not global, cold-start dependent, inconsistent across devices | cannot power product-wide feeds |
| Next.js API scanning logs | no database | covers minutes of chain, an RPC burst per reader | removed 2026-12-07 |
| Keeper-backed Postgres index | shared durable event ledger and feeds | database initialization and operations | adopted in ADR-0005 |

## 5. Consequences

Positive:

- No separate subgraph service to operate.
- No new third-party trust layer for settlement-facing UI.
- Shared feeds reuse the existing API and index package.

Negative:

- Durable history requires Postgres availability and complete index coverage.

Neutral:

- A future subgraph remains possible if query volume or third-party API needs
  justify it.

## 6. Current Implementation

- `/api/bets/recent` and `/api/bets/player/[address]` provide shared feeds.
- Keeper ingestion and public-read backfill populate the Postgres index.
- API reads use the configured durable store and answer 503 without it. A
  receipt the index lacks is read from the chain.
- Index freshness and coverage remain explicit; cache availability does not
  establish settlement or payment completion.

## 7. SSOT Documents Affected

- [Durable bet index](../durable-bet-index.md) — event storage and shared read paths.
- `docs/design/14-data-and-state.md` — should treat "indexer subgraph" as an
  optional source, not a required source.
- [Keeper](../../../frontend/apps/keeper/README.md) — durable aggregation reuses
  the keeper event stream.

## 8. Acceptance Criteria

- A durable-read failure is shown as a failure, never as an empty list.
- Current Postgres schema initialization follows ADR-0005.
- Missing terminal or payment evidence remains explicit under ADR-0006.

## 9. References

- [Shared bet lists](../../../frontend/apps/web/src/server/betting/bet-lists.ts)
- [Receipts from the chain](../../../frontend/apps/web/src/server/betting/receipt-chain.ts)
- [Durable store implementation](../../../frontend/packages/bet-index/src/postgres-store.ts)
