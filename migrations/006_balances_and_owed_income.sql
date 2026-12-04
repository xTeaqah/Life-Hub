alter table user_settings add column if not exists bank_balance numeric(12, 2) not null default 0;
alter table user_settings add column if not exists cash_balance numeric(12, 2) not null default 0;

alter table finance_transactions add column if not exists counts_toward_owed boolean not null default false;
