create table if not exists todos (
  id uuid primary key,
  owner_sub text not null,
  title text not null,
  due_date date,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  area text not null default 'Life',
  completed_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_todos_owner_open on todos (owner_sub, completed_at, due_date);

create table if not exists push_subscriptions (
  id uuid primary key,
  owner_sub text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_owner on push_subscriptions (owner_sub);

create table if not exists push_vapid_keys (
  id integer primary key check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
