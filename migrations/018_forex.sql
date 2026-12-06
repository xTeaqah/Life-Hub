create table if not exists forex_account (
  owner_sub text primary key,
  cash_balance numeric(14, 2) not null default 0 check (cash_balance >= 0),
  total_funded numeric(14, 2) not null default 0 check (total_funded >= 0),
  total_withdrawn numeric(14, 2) not null default 0 check (total_withdrawn >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists forex_bot (
  owner_sub text primary key,
  enabled boolean not null default false,
  strategy text not null default 'balanced'
    check (strategy in ('momentum', 'mean_reversion', 'balanced')),
  risk_percent numeric(5, 2) not null default 2
    check (risk_percent > 0 and risk_percent <= 10),
  max_positions integer not null default 3
    check (max_positions >= 1 and max_positions <= 8),
  last_tick_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists forex_quotes (
  pair text primary key,
  price numeric(18, 6) not null check (price > 0),
  change_percent numeric(10, 4),
  source text not null default 'twelve',
  fetched_at timestamptz not null default now()
);

create table if not exists forex_positions (
  id uuid primary key,
  owner_sub text not null,
  pair text not null,
  side text not null check (side in ('long', 'short')),
  notional numeric(14, 2) not null check (notional > 0),
  entry_price numeric(18, 6) not null check (entry_price > 0),
  stop_loss numeric(18, 6),
  take_profit numeric(18, 6),
  opened_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open', 'closed')),
  close_price numeric(18, 6),
  closed_at timestamptz,
  realized_pnl numeric(14, 2),
  close_reason text not null default ''
);

create index if not exists idx_forex_positions_owner_status
  on forex_positions (owner_sub, status, opened_at desc);

create table if not exists forex_trades (
  id uuid primary key,
  owner_sub text not null,
  position_id uuid,
  pair text not null,
  side text not null check (side in ('long', 'short')),
  action text not null check (action in ('open', 'close', 'fund', 'withdraw')),
  price numeric(18, 6),
  notional numeric(14, 2) not null default 0,
  pnl numeric(14, 2),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_forex_trades_owner
  on forex_trades (owner_sub, created_at desc);

create table if not exists forex_equity (
  id uuid primary key,
  owner_sub text not null,
  cash numeric(14, 2) not null,
  equity numeric(14, 2) not null,
  open_pnl numeric(14, 2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_forex_equity_owner
  on forex_equity (owner_sub, created_at desc);
