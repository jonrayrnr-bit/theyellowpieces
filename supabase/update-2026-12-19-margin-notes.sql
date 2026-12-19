-- The Yellow Pieces: teacher's margin notes (run once). Safe to run again.
-- A short note from the site's admin shown in green pen beside a piece.
alter table public.pieces add column if not exists margin_note text;

create or replace function public.admin_set_margin_note(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only site admins can do that.'; end if;
  update public.pieces set margin_note = nullif(trim(coalesce(p_note, '')), ''), updated_at = now() where id = p_id;
end $$;
grant execute on function public.admin_set_margin_note(uuid, text) to authenticated;

-- Anyone can read a margin note on a piece they can already see.
create or replace function public.piece_margin_note(p_id uuid)
returns text language sql stable security invoker set search_path = public as $$
  select margin_note from public.pieces where id = p_id;
$$;
grant execute on function public.piece_margin_note(uuid) to anon, authenticated;
