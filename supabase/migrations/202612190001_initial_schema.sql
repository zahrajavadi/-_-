-- Initial schema for Hozor-Ghiyab
create extension if not exists pgcrypto;
create table if not exists public.teacher_allowlist (email text primary key, created_at timestamptz not null default now());
create table if not exists public.attendance_sessions (
 id uuid primary key default gen_random_uuid(), owner_email text not null,
 title text not null default '', school_name text not null default '', class_name text not null default '', subject_name text not null default '',
 starts_at timestamptz not null, normal_until timestamptz not null, closes_at timestamptz not null,
 link_token_hash text not null unique, created_at timestamptz not null default now(),
 check (starts_at < normal_until and normal_until < closes_at)
);
create table if not exists public.attendance_records (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references public.attendance_sessions(id) on delete cascade,
 first_name text not null, last_name text not null, phone text not null, national_id_hash text not null, national_id_last4 text not null,
 status text not null check (status in ('present','late')), checked_in_at timestamptz not null default now(),
 unique (session_id, national_id_hash)
);
create index if not exists attendance_sessions_owner_created_idx on public.attendance_sessions(owner_email, created_at desc);
create index if not exists attendance_records_session_time_idx on public.attendance_records(session_id, checked_in_at);
alter table public.teacher_allowlist enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
revoke all on public.teacher_allowlist from anon, authenticated;
revoke all on public.attendance_sessions from anon, authenticated;
revoke all on public.attendance_records from anon, authenticated;
grant all on public.teacher_allowlist to service_role;
grant all on public.attendance_sessions to service_role;
grant all on public.attendance_records to service_role;