alter table user_settings
  add column if not exists gain_pace text not null default 'steady';
