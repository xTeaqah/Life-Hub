create table if not exists recurring_todos (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  title text not null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  area text not null default 'Life',
  days integer[] not null check (cardinality(days) between 1 and 7),
  start_date date not null default current_date,
  generated_through date not null default current_date,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_recurring_todos_owner on recurring_todos (owner_sub, created_at);

alter table todos add column if not exists recurring_id uuid;

create unique index if not exists idx_todos_recurring_day
  on todos (recurring_id, due_date) where recurring_id is not null;
