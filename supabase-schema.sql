-- DEFINE AURA — Supabase Production Schema
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text not null,
  handle text unique not null,
  goal text not null default 'Become a Millionaire',
  target_days int not null default 180,
  path text not null default 'business',
  reason text,
  plan text not null default 'free', -- 'free' | 'monthly' | 'lifetime'
  blue_tick boolean not null default false,
  streak int not null default 0,
  total_wins int not null default 0,
  focus_mins int not null default 0,
  active_club text not null default 'Millionaire Club',
  created_at timestamptz default now()
);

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

create policy "Public read profiles" on public.profiles for select using (true);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id);
create policy "Public read clubs" on public.clubs for select using (true);
create policy "Authenticated create clubs" on public.clubs for insert with check (auth.role() = 'authenticated');
create policy "Public read wins" on public.wins for select using (true);
create policy "Users insert own wins" on public.wins for insert with check (auth.uid() = user_id);
