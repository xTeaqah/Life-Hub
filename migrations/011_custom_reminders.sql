create table if not exists custom_reminders (
  id uuid primary key default gen_random_uuid(),
  owner_sub text not null,
  title text not null,
  note text not null default '',
  remind_time text not null,
  days integer[] not null check (cardinality(days) between 1 and 7),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_custom_reminders_owner on custom_reminders (owner_sub, created_at);
