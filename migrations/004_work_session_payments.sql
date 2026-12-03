alter table work_sessions add column if not exists paid_at timestamptz;

create index if not exists idx_work_sessions_owner_unpaid on work_sessions (owner_sub, paid_at);
