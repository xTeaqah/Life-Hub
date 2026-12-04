create table if not exists invest_profile (
  owner_sub text primary key,
  answers jsonb not null,
  score integer not null,
  profile text not null check (profile in ('cautious', 'balanced', 'growth')),
  target_equity integer not null,
  target_bonds integer not null,
  target_cash integer not null,
  monthly_contribution numeric(12, 2) not null default 0,
  high_interest_debt boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists invest_holdings (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  name text not null,
  symbol text not null default '',
  exchange text not null default '',
  kind text not null default 'fund' check (kind in ('fund', 'stock')),
  asset_class text not null default 'equity' check (asset_class in ('equity', 'bonds', 'cash', 'property', 'other')),
  region text not null default 'global',
  account text not null default 'isa' check (account in ('isa', 'lisa', 'sipp', 'gia')),
  units numeric(18, 6) not null check (units > 0),
  avg_cost numeric(14, 4) not null default 0 check (avg_cost >= 0),
  manual_price numeric(14, 4),
  created_at timestamptz not null default now()
);

create index if not exists idx_invest_holdings_owner on invest_holdings (owner_sub, created_at);

create table if not exists invest_contributions (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  account text not null check (account in ('isa', 'lisa', 'sipp', 'gia')),
  amount numeric(12, 2) not null check (amount > 0),
  contributed_on date not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_invest_contributions_owner on invest_contributions (owner_sub, contributed_on desc);

create table if not exists invest_watchlist (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  symbol text not null,
  exchange text not null default 'LSE',
  name text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists idx_invest_watchlist_unique on invest_watchlist (owner_sub, symbol, exchange);

create table if not exists invest_prices (
  symbol text not null,
  exchange text not null,
  price numeric(18, 6) not null,
  change_percent numeric(10, 4),
  fetched_at timestamptz not null default now(),
  primary key (symbol, exchange)
);
