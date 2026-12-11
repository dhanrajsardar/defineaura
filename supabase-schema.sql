-- DEFINE AURA — Supabase Production Schema
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text not null,
  handle text unique not null,
  goal text not null default 'Become a Millionaire',
  target_days int not null default 180,
  path text not null default 'business',
  reason text,
  onboarded boolean not null default false,
  plan text not null default 'free', -- 'free' | 'monthly' | 'lifetime'
  blue_tick boolean not null default false,
  subscription_id text,
  streak int not null default 0,
  total_wins int not null default 0,
  focus_mins int not null default 0,
  active_club text not null default 'Millionaire Club',
  created_at timestamptz default now()
);

alter table public.profiles add column if not exists onboarded boolean not null default false;
alter table public.profiles add column if not exists subscription_id text;

create or replace function public.prevent_profile_entitlement_changes()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT'
      and (new.plan <> 'free' or new.blue_tick or new.subscription_id is not null) then
      raise exception 'Plan entitlements can only be changed by the payment webhook';
    end if;
    if tg_op = 'UPDATE' and (
      new.plan is distinct from old.plan or
      new.blue_tick is distinct from old.blue_tick or
      new.subscription_id is distinct from old.subscription_id
    ) then
      raise exception 'Plan entitlements can only be changed by the payment webhook';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists protect_profile_entitlements on public.profiles;
create trigger protect_profile_entitlements
before insert or update on public.profiles
for each row execute function public.prevent_profile_entitlement_changes();

create table if not exists public.clubs (
  id uuid default gen_random_uuid() primary key,
  name text unique not null,
  code text unique not null,
  weekly_goal int not null default 100,
  weekly_current int not null default 0,
  created_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

create table if not exists public.wins (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(id) on delete cascade not null,
  club_name text not null,
  path text not null,
  mission text not null,
  proof_text text not null,
  photo_url text,
  respects int not null default 0,
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.clubs enable row level security;
alter table public.wins enable row level security;

drop policy if exists "Public read profiles" on public.profiles;
drop policy if exists "Users create own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
drop policy if exists "Public read clubs" on public.clubs;
drop policy if exists "Authenticated create clubs" on public.clubs;
drop policy if exists "Public read wins" on public.wins;
drop policy if exists "Users insert own wins" on public.wins;
create policy "Public read profiles" on public.profiles for select using (true);
create policy "Users create own profile" on public.profiles for insert with check (auth.uid() = id);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id);
create policy "Public read clubs" on public.clubs for select using (true);
create policy "Authenticated create clubs" on public.clubs for insert with check (auth.role() = 'authenticated');
create policy "Public read wins" on public.wins for select using (true);
create policy "Users insert own wins" on public.wins for insert with check (auth.uid() = user_id);
