-- The Yellow Pieces: phrase highlights, margin-note pen colors, "From the margins" (run once, after
-- update-2026-12-19-margin-notes.sql). Safe to run again.

-- 1) Readers' phrase highlights, saved to their account so they follow them across devices.
create table if not exists public.phrase_highlights (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  piece_id uuid not null references public.pieces (id) on delete cascade,
  a int not null check (a >= 0),
  b int not null check (b > a),
  t text not null check (char_length(t) between 3 and 400),
  color text not null default 'yellow' references public.colors (slug),
  created_at timestamptz not null default now(),
  unique (user_id, piece_id, a, b)
);
alter table public.phrase_highlights enable row level security;
drop policy if exists "see your phrase highlights" on public.phrase_highlights;
drop policy if exists "add your phrase highlights" on public.phrase_highlights;
drop policy if exists "remove your phrase highlights" on public.phrase_highlights;
create policy "see your phrase highlights" on public.phrase_highlights for select using (user_id = auth.uid());
create policy "add your phrase highlights" on public.phrase_highlights for insert with check (user_id = auth.uid());
create policy "remove your phrase highlights" on public.phrase_highlights for delete using (user_id = auth.uid());

-- Which phrases two or more readers highlighted (counts only, never who).
create or replace function public.phrase_highlight_counts(p_piece uuid)
returns table (a int, b int, t text, n bigint)
language sql stable security definer set search_path = public as $$
  select h.a, h.b, h.t, count(distinct h.user_id) as n
  from public.phrase_highlights h
  where h.piece_id = p_piece
    and exists (select 1 from public.pieces p where p.id = p_piece and public.can_view_piece(p))
  group by h.a, h.b, h.t
  having count(distinct h.user_id) >= 2;
$$;
grant execute on function public.phrase_highlight_counts(uuid) to anon, authenticated;

-- 2) Margin notes get a pen color (green = "true", red = "I'd argue with this", blue = a question).
alter table public.pieces add column if not exists margin_pen text not null default 'green';

drop function if exists public.admin_set_margin_note(uuid, text);
create or replace function public.admin_set_margin_note(p_id uuid, p_note text, p_pen text default 'green')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only site admins can do that.'; end if;
  update public.pieces set
    margin_note = nullif(trim(coalesce(p_note, '')), ''),
    margin_pen = case when p_pen in ('green', 'red', 'blue') then p_pen else 'green' end,
    updated_at = now()
  where id = p_id;
end $$;
grant execute on function public.admin_set_margin_note(uuid, text, text) to authenticated;

create or replace function public.piece_margin(p_id uuid)
returns table (note text, pen text) language sql stable security invoker set search_path = public as $$
  select margin_note, margin_pen from public.pieces where id = p_id;
$$;
grant execute on function public.piece_margin(uuid) to anon, authenticated;

-- 3) The homepage's "From the margins" row: the newest pieces that carry a note.
create or replace function public.margin_notes_recent(p_limit int default 6)
returns table (id uuid, note text, pen text, kind text, title text, body text, photo_path text, photo_has_text boolean)
language sql stable security invoker set search_path = public as $$
  select id, margin_note, margin_pen, kind, title, body, photo_path, photo_has_text
  from public.pieces
  where margin_note is not null and status = 'published' and visibility = 'public'
  order by updated_at desc
  limit greatest(1, least(coalesce(p_limit, 6), 20));
$$;
grant execute on function public.margin_notes_recent(int) to anon, authenticated;
