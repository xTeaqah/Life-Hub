create table if not exists reminder_settings (
  owner_sub text primary key,
  time_zone text not null default 'Europe/London',
  tasks_enabled boolean not null default true,
  tasks_time text not null default '08:00',
  tablets_enabled boolean not null default true,
  tablets_morning_time text not null default '09:00',
  tablets_evening_time text not null default '20:00',
  shift_enabled boolean not null default true,
  shift_after_hours integer not null default 10 check (shift_after_hours between 2 and 20),
  owed_enabled boolean not null default true,
  owed_weekday integer not null default 5 check (owed_weekday between 0 and 6),
  owed_time text not null default '17:00',
  quiet_enabled boolean not null default true,
  quiet_start text not null default '22:00',
  quiet_end text not null default '07:00',
  snoozed_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists reminder_log (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  owner_sub text not null,
  kind text not null,
  slot text not null,
  local_date date not null,
  title text not null default '',
  body text not null default '',
  delivered integer not null default 0,
  sent_at timestamptz not null default now(),
  unique (owner_sub, kind, local_date, slot)
);

create index if not exists idx_reminder_log_owner_seq on reminder_log (owner_sub, seq desc);
