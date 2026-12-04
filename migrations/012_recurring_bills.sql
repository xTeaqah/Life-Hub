create table if not exists recurring_bills (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  name text not null,
  category text not null default 'Utilities & Bills',
  amount numeric(12, 2) not null check (amount > 0),
  day_of_month integer not null check (day_of_month between 1 and 31),
  paid_from text not null default 'bank' check (paid_from in ('bank', 'cash')),
  enabled boolean not null default true,
  last_applied date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_recurring_bills_owner on recurring_bills (owner_sub, created_at);

alter table finance_transactions add column if not exists bill_id uuid;
alter table finance_transactions add column if not exists bill_due date;

create unique index if not exists idx_finance_transactions_bill_due
  on finance_transactions (bill_id, bill_due);
