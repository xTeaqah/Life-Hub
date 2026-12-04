alter table finance_transactions
  add column if not exists paid_from text;

alter table finance_transactions
  drop constraint if exists finance_transactions_paid_from_check;

alter table finance_transactions
  add constraint finance_transactions_paid_from_check
  check (paid_from is null or paid_from in ('bank', 'cash'));
