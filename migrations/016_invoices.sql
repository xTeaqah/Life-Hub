create table if not exists invoice_profile (
  owner_sub text primary key,
  from_name text not null default '',
  from_email text not null default '',
  from_address text not null default '',
  payment_details text not null default '',
  next_number integer not null default 1 check (next_number >= 1),
  client_emails jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists invoices (
  id uuid primary key,
  owner_sub text not null,
  number text not null,
  client text not null,
  to_email text not null,
  currency text not null default 'GBP',
  issue_date date not null,
  due_date date not null,
  total numeric(12, 2) not null check (total >= 0),
  line_items jsonb not null default '[]'::jsonb,
  notes text not null default '',
  status text not null default 'sent' check (status in ('draft', 'sent')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create unique index if not exists idx_invoices_owner_number on invoices (owner_sub, number);
create index if not exists idx_invoices_owner_created on invoices (owner_sub, created_at desc);
