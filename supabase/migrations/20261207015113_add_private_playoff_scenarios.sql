create table public.playoff_scenarios (
  user_id uuid not null references auth.users(id) on delete cascade,
  season integer not null check (season between 2020 and 2100),
  probabilities jsonb not null default '{}'::jsonb check (
    jsonb_typeof(probabilities)='object' and octet_length(probabilities::text)<50000
    and not jsonb_path_exists(probabilities, '$.* ? (@.type() != "number" || @ < 0 || @ > 1)')
  ),
  updated_at timestamptz not null default now(),
  primary key(user_id,season)
);
alter table public.playoff_scenarios enable row level security;
revoke all on public.playoff_scenarios from anon;
grant select,insert,update,delete on public.playoff_scenarios to authenticated;
create policy "own scenarios" on public.playoff_scenarios for all to authenticated
using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
