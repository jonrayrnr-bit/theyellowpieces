-- The Yellow Pieces: "the part that spoke to me" on shared quotes (run once; safe to run again).
alter table public.pieces
  add column if not exists spoke_to_me text not null default '' check (char_length(spoke_to_me) <= 300);
