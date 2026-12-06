create table if not exists skin_profile (
  owner_sub text primary key,
  steam_id text not null default '',
  steam_label text not null default '',
  last_synced_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists skin_holdings (
  id uuid primary key,
  owner_sub text not null,
  market_hash_name text not null,
  name text not null,
  exterior text not null default '',
  quantity integer not null default 1 check (quantity > 0),
  avg_cost numeric(12, 2) not null default 0 check (avg_cost >= 0),
  manual_price numeric(12, 2),
  asset_id text not null default '',
  classid text not null default '',
  instanceid text not null default '',
  icon_url text not null default '',
  tradable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_skin_holdings_owner on skin_holdings (owner_sub, market_hash_name);
create unique index if not exists idx_skin_holdings_asset
  on skin_holdings (owner_sub, asset_id)
  where asset_id <> '';

create table if not exists skin_prices (
  market_hash_name text primary key,
  lowest_price numeric(12, 2),
  median_price numeric(12, 2),
  volume integer,
  currency text not null default 'GBP',
  source text not null default 'steam',
  fetched_at timestamptz not null default now()
);
