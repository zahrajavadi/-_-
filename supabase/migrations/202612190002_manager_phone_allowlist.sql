-- Add the manager's verified phone number to the private allowlist.
alter table public.teacher_allowlist add column if not exists phone_e164 text unique;
insert into public.teacher_allowlist (email, phone_e164)
values ('phone-admin@hozor-ghiyab.invalid', '+989365933791')
on conflict (email) do update set phone_e164 = excluded.phone_e164;