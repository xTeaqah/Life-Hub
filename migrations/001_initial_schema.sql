create table if not exists user_settings (
  owner_sub text primary key,
  display_name text not null default '',
  currency text not null default 'GBP',
  weight_unit text not null default 'kg',
  default_hourly_rate numeric(10, 2) not null default 65.00,
  tax_rate_percent numeric(5, 2) not null default 25.00,
  weekly_work_hours_goal numeric(5, 2) not null default 35.00,
  monthly_income_goal numeric(12, 2) not null default 6500.00,
  calorie_goal integer not null default 2650,
  protein_goal integer not null default 185,
  carbs_goal integer not null default 290,
  fat_goal integer not null default 80,
  target_weight numeric(6, 2) not null default 82.00,
  weekly_gym_goal integer not null default 4,
  seeded_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists work_sessions (
  id uuid primary key,
  owner_sub text not null,
  client text not null default 'General',
  project text not null default '',
  notes text not null default '',
  hourly_rate numeric(10, 2) not null default 0,
  clock_in timestamptz not null,
  clock_out timestamptz,
  duration_minutes integer not null default 0,
  earnings numeric(12, 2) not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_work_sessions_owner_clock_in on work_sessions (owner_sub, clock_in desc);

create table if not exists finance_transactions (
  id uuid primary key,
  owner_sub text not null,
  type text not null check (type in ('income', 'expense')),
  source text not null default 'personal' check (source in ('work_session', 'work_expense', 'personal')),
  work_session_id uuid references work_sessions(id) on delete set null,
  category text not null,
  description text not null default '',
  amount numeric(12, 2) not null check (amount >= 0),
  tx_date date not null,
  tax_deductible boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_finance_transactions_owner_date on finance_transactions (owner_sub, tx_date desc);
create index if not exists idx_finance_transactions_work_session on finance_transactions (work_session_id);

create table if not exists finance_budgets (
  id uuid primary key,
  owner_sub text not null,
  category text not null,
  monthly_limit numeric(12, 2) not null check (monthly_limit > 0),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_sub, category)
);

create table if not exists wealth_goals (
  id uuid primary key,
  owner_sub text not null,
  name text not null,
  category text not null default 'Savings',
  current_amount numeric(12, 2) not null default 0,
  target_amount numeric(12, 2) not null check (target_amount > 0),
  monthly_contribution numeric(12, 2) not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_wealth_goals_owner on wealth_goals (owner_sub);

create table if not exists workout_routines (
  id uuid primary key,
  owner_sub text not null,
  name text not null,
  focus text not null default '',
  exercises jsonb not null default '[]'::jsonb,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_routines_owner on workout_routines (owner_sub);

create table if not exists workout_logs (
  id uuid primary key,
  owner_sub text not null,
  routine_id uuid references workout_routines(id) on delete set null,
  routine_name text not null,
  workout_date date not null,
  duration_minutes integer not null default 60,
  total_volume numeric(12, 2) not null default 0,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_logs_owner_date on workout_logs (owner_sub, workout_date desc);

create table if not exists workout_sets (
  id uuid primary key,
  owner_sub text not null,
  workout_log_id uuid not null references workout_logs(id) on delete cascade,
  exercise_name text not null,
  set_number integer not null,
  weight numeric(8, 2) not null default 0,
  reps integer not null default 0,
  rpe numeric(3, 1),
  estimated_1rm numeric(8, 2) not null default 0,
  is_pr boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_sets_owner_exercise on workout_sets (owner_sub, exercise_name);
create index if not exists idx_workout_sets_log on workout_sets (workout_log_id);

create table if not exists body_metrics (
  id uuid primary key,
  owner_sub text not null,
  log_date date not null,
  weight numeric(6, 2) not null,
  body_fat_percent numeric(4, 1),
  sleep_hours numeric(4, 1),
  water_liters numeric(4, 2),
  energy_level integer check (energy_level is null or (energy_level >= 1 and energy_level <= 5)),
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_sub, log_date)
);

create index if not exists idx_body_metrics_owner_date on body_metrics (owner_sub, log_date desc);

create table if not exists meal_logs (
  id uuid primary key,
  owner_sub text not null,
  log_date date not null,
  meal_type text not null default 'Meal',
  name text not null,
  calories integer not null default 0,
  protein integer not null default 0,
  carbs integer not null default 0,
  fat integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_meal_logs_owner_date on meal_logs (owner_sub, log_date desc);

create table if not exists supplements (
  id uuid primary key,
  owner_sub text not null,
  name text not null,
  dosage text not null default '',
  timing text not null default 'Morning',
  active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_supplements_owner on supplements (owner_sub);

create table if not exists supplement_logs (
  id uuid primary key,
  owner_sub text not null,
  supplement_id uuid not null references supplements(id) on delete cascade,
  log_date date not null,
  taken boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_sub, supplement_id, log_date)
);

create index if not exists idx_supplement_logs_owner_date on supplement_logs (owner_sub, log_date desc);
