-- 14: Match på distans utan turnering (Henrik 2026-12-20)
--
-- live_match får en egen nyckel, id = matchens id. För turneringsmatcher är id samma som turnering_match
-- (som förut), för en fristående match är det appens match_id och turnering_match är null.
-- En fristående match får startas av en av de två spelarna, och båda måste ha konto (motspelaren ska kunna gå med).
-- Bara de två spelarna (och admin) ser och skriver läget. Färdiga legs sparas som vanligt med spara_spel
-- (utan turnering_match) och syns i historiken som en vanlig match.
-- Övergivna fristående matcher (inte ändrade på 12 timmar) städas bort när någon startar en ny.

alter table dart.live_match add column id uuid;
update dart.live_match set id = turnering_match;
alter table dart.live_match alter column id set not null;
alter table dart.live_match drop constraint live_match_pkey;
alter table dart.live_match add primary key (id);
alter table dart.live_match alter column turnering_match drop not null;
alter table dart.live_match add constraint live_match_turnering_match_key unique (turnering_match);
alter table dart.live_match add constraint live_match_id_tm check (turnering_match is null or turnering_match = id);

-- Är den inloggade med i matchens läge (en av spelarna i tillstand.spelare)?
create or replace function dart.med_i_live(lage jsonb) returns boolean
  language sql stable security definer set search_path = ''
  as $$
  select exists (select 1 from dart.spelare sp where sp.anvandare = auth.uid() and (lage -> 'spelare') @> to_jsonb(sp.id))
$$;

-- tm = live_match.id (turneringsmatchens id eller den fristående matchens id)
create or replace function dart.spelar_match(tm uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
  select dart.ar_dart() and auth.uid() is not null and (dart.ar_admin() or exists (
    select 1 from dart.turnering_match m join dart.spelare sp on sp.id in (m.spelare1, m.spelare2)
    where m.id = tm and sp.anvandare = auth.uid())
    -- utslag och fristående matcher: spelarna står i läget
    or exists (select 1 from dart.live_match l where l.id = tm and dart.med_i_live(l.tillstand)))
$$;

drop policy dart_las on dart.live_match;
create policy dart_las on dart.live_match for select to authenticated using (
  dart.ar_dart() and (
    (turnering_match is not null and exists (select 1 from dart.turnering_match m where m.id = turnering_match and dart.i_turnering(m.turnering_id)))
    or (turnering_match is null and (dart.ar_admin() or dart.med_i_live(tillstand)))));

-- ver = 0: starta (nekas om matchen redan är startad). Annars: ver måste vara den senaste versionen.
-- Svar: nya versionen, eller null om någon annan hann före.
create or replace function dart.live_skicka(tm uuid, ver integer, lage jsonb) returns integer
  language plpgsql security definer set search_path = ''
  as $$
declare ny integer;
        m dart.turnering_match;
begin
  select * into m from dart.turnering_match where id = tm;
  if ver = 0 then
    if m.id is not null then
      if not dart.i_turnering(m.turnering_id) then raise exception 'Ingen behörighet i turneringen'; end if;
      -- den som startar ska vara en av spelarna, och spelarna ska vara matchens (när de redan står i schemat)
      if not (dart.ar_admin() or dart.med_i_live(lage)) then raise exception 'Bara matchens spelare kan spela på distans'; end if;
      if m.spelare1 is not null and m.spelare2 is not null
         and not (lage -> 'spelare') @> jsonb_build_array(m.spelare1, m.spelare2) then
        raise exception 'Fel spelare för matchen';
      end if;
      insert into dart.live_match (id, turnering_match, tillstand, andrad_av) values (tm, tm, lage, auth.uid())
        on conflict (id) do nothing returning version into ny;
    else
      -- fristående match: två spelare med konto, den som startar är en av dem
      if not dart.ar_dart() or auth.uid() is null then raise exception 'Ingen behörighet'; end if;
      if jsonb_typeof(lage -> 'spelare') <> 'array' or jsonb_array_length(lage -> 'spelare') <> 2 then
        raise exception 'En match på distans har två spelare';
      end if;
      if not dart.med_i_live(lage) then raise exception 'Bara matchens spelare kan spela på distans'; end if;
      if (select count(*) from dart.spelare sp where (lage -> 'spelare') @> to_jsonb(sp.id) and sp.anvandare is not null) <> 2 then
        raise exception 'Båda spelarna behöver ett eget konto för att spela på distans';
      end if;
      delete from dart.live_match where turnering_match is null and andrad < now() - interval '12 hours';
      insert into dart.live_match (id, turnering_match, tillstand, andrad_av) values (tm, null, lage, auth.uid())
        on conflict (id) do nothing returning version into ny;
    end if;
  else
    if not dart.spelar_match(tm) then raise exception 'Bara matchens spelare kan spela på distans'; end if;
    update dart.live_match l set tillstand = lage, version = l.version + 1, andrad = now(), andrad_av = auth.uid()
      where l.id = tm and l.version = ver
      returning l.version into ny;
  end if;
  return ny;
end $$;

create or replace function dart.live_avsluta(tm uuid) returns void
  language plpgsql security definer set search_path = ''
  as $$
begin
  if not dart.spelar_match(tm) then raise exception 'Bara matchens spelare kan avsluta'; end if;
  delete from dart.live_match where id = tm;
end $$;

revoke execute on function dart.med_i_live(jsonb) from public, anon;
grant execute on function dart.med_i_live(jsonb) to authenticated;
