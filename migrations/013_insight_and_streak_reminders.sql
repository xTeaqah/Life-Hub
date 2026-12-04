alter table reminder_settings add column if not exists insights_enabled boolean not null default true;
alter table reminder_settings add column if not exists insights_weekday integer not null default 0
  check (insights_weekday between 0 and 6);
alter table reminder_settings add column if not exists insights_time text not null default '18:00';
alter table reminder_settings add column if not exists streak_enabled boolean not null default true;
alter table reminder_settings add column if not exists streak_time text not null default '19:00';

alter table reminder_log add column if not exists ref text not null default '';
