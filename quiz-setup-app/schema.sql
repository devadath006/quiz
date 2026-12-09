-- Run in Supabase > SQL Editor
create table quizzes (id uuid primary key default gen_random_uuid(), title text not null, created_at timestamptz default now());
create table rounds (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid references quizzes on delete cascade,
  title text not null,
  type text not null check (type in ('mcq','hint','image','voice')),
  timer_seconds int not null default 30,
  position int not null default 0);
create table questions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references rounds on delete cascade,
  question text not null,
  options jsonb default '[]',   -- MCQ options
  answer text not null,
  hints jsonb default '[]',     -- hint round: shown one by one
  image_url text,
  position int not null default 0);

alter table quizzes enable row level security;
alter table rounds enable row level security;
alter table questions enable row level security;
-- OPEN policies for development. Restrict to authenticated admins before going live.
create policy "all" on quizzes for all using (true) with check (true);
create policy "all" on rounds for all using (true) with check (true);
create policy "all" on questions for all using (true) with check (true);

insert into storage.buckets (id, name, public) values ('quiz-images','quiz-images',true);
create policy "img read" on storage.objects for select using (bucket_id='quiz-images');
create policy "img write" on storage.objects for insert with check (bucket_id='quiz-images');
