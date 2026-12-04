create table if not exists balance_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  owner_sub text not null,
  account text not null check (account in ('bank', 'cash')),
  amount numeric(12, 2) not null,
  kind text not null check (
    kind in ('expense', 'income', 'payment', 'payment_undo', 'transfer', 'manual', 'reversal', 'move')
  ),
  note text not null default '',
  transaction_id uuid,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_balance_events_owner_seq on balance_events (owner_sub, seq desc);
create index if not exists idx_balance_events_owner_paid_at on balance_events (owner_sub, paid_at);
