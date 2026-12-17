-- 112: stored chat turns, capped. Keeping is on for everyone who has not switched it off, so the table
-- now grows with use. Each new turn prunes that reader's own: no more than the newest 200, and nothing
-- older than 90 days except the newest 8, which are what a returning reader's next chat starts from
-- (src/lib/twin/chat-memory.ts). The demand miner reads 30 days, well inside this.

-- Runs as the reader: chat_turns already lets an owner delete their own rows (036), and only those.
create or replace function public.prune_chat_turns() returns trigger
language plpgsql set search_path = public as $$
begin
  delete from public.chat_turns
   where id in (
     select id from (
       select id, created_at, row_number() over (order by created_at desc, id) as place
         from public.chat_turns
        where user_id = new.user_id
     ) mine
      where place > 200 or (place > 8 and created_at < now() - interval '90 days')
   );
  return null;
end;
$$;

drop trigger if exists chat_turns_prune on public.chat_turns;
create trigger chat_turns_prune after insert on public.chat_turns
  for each row execute function public.prune_chat_turns();
