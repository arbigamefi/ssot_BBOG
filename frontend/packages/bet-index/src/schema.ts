import { GOVERNANCE_TIMELOCK_SCHEMA_SQL } from "./governance.js";

export const BET_INDEX_SCHEMA_SQL = `
create table if not exists gamehub_events (
  chain_id integer not null,
  game_hub text not null,
  block_number bigint not null,
  block_timestamp timestamptz,
  tx_hash text not null,
  log_index integer not null,
  event_name text not null,
  args_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (chain_id, tx_hash, log_index)
);

create index if not exists gamehub_events_source_idx
  on gamehub_events (chain_id, game_hub, block_number, log_index);

create table if not exists bets (
  chain_id integer not null,
  game_hub text not null,
  bet_id text not null,
  state text not null,
  game_id text,
  asset text,
  player text,
  referrer_l1 text,
  referrer_l2 text,
  stake text,
  payout text,
  payout_gross text,
  refund_amount text,
  request_id text,
  random_hash text,
  terminal_tx_hash text,
  finalized_tx_hash text,
  refunded_tx_hash text,
  voided_tx_hash text,
  void_caller text,
  void_settlement_error_prefix text,
  placed_block bigint,
  placed_at timestamptz,
  refund_deadline timestamptz,
  updated_block bigint not null,
  last_tx_hash text not null,
  last_event_name text not null,
  updated_at timestamptz not null default now(),
  primary key (chain_id, game_hub, bet_id)
);

create index if not exists bets_recent_idx
  on bets (chain_id, updated_block desc, bet_id desc);

create index if not exists bets_hub_recent_idx
  on bets (chain_id, game_hub, updated_block desc, bet_id desc);

create index if not exists bets_player_idx
  on bets (chain_id, player, updated_block desc);

create index if not exists bets_affiliate_idx
  on bets (chain_id, referrer_l1, updated_block desc);

create index if not exists bets_game_idx
  on bets (chain_id, game_id, updated_block desc);

create index if not exists bets_asset_placed_at_idx
  on bets (chain_id, asset, placed_at desc);

create index if not exists bets_state_idx
  on bets (chain_id, state, updated_block desc);

create index if not exists gamehub_events_recovery_idx
  on gamehub_events (chain_id, game_hub, event_name,
    (coalesce(args_json->>'positionId', args_json->>'betId', '0')::numeric));

create table if not exists vault_provider_ledger (
  chain_id integer not null,
  pool_id text not null,
  owner text not null,
  bank text not null,
  vault text not null,
  asset text not null,
  action text not null check (action in ('deposit', 'withdraw', 'transfer')),
  deposit_id text not null,
  tx_hash text not null,
  block_number bigint not null,
  log_index integer not null,
  timestamp timestamptz,
  asset_amount text,
  percent text,
  withdraw_after text,
  receiver text,
  caller text,
  updated_at timestamptz not null default now(),
  primary key (chain_id, tx_hash, log_index)
);

create index if not exists vault_provider_ledger_owner_idx
  on vault_provider_ledger (chain_id, vault, owner, block_number desc, log_index desc);
create index if not exists vault_provider_ledger_receiver_idx
  on vault_provider_ledger (chain_id, vault, receiver, block_number desc, log_index desc);
create index if not exists vault_provider_ledger_payer_idx
  on vault_provider_ledger (chain_id, vault, caller, block_number desc, log_index desc)
  where action = 'deposit';

create table if not exists indexer_cursors (
  chain_id integer not null,
  source text not null,
  cursor_key text not null,
  block_number bigint not null,
  updated_at timestamptz not null default now(),
  primary key (chain_id, source, cursor_key)
);
${GOVERNANCE_TIMELOCK_SCHEMA_SQL}`;
