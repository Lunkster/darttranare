-- 15: Tre i varje (önskemål Henrik 2026-12-21)
--
-- Exakt tre träffar på varje nummer 1–20 och sist bull: enkel = 1, dubbel = 2, trippel = 3 (25 = 1, bull = 2).
-- Precis tre → nästa nummer redan på nästa pil. Över tre är "fet" – börja om på 0 på samma nummer. Miss kostar bara pilen.
-- En rad i dart.pil per pil: mal = numret man stod på ('1'–'20', '25'), segment = träffen.
-- Resultat = antal pilar (lägre är bättre): v_resultat.poang = pilar. Logiken för var man står finns i spel.js treLage.

alter table dart.spel drop constraint spel_typ_check;
alter table dart.spel add constraint spel_typ_check check (typ in ('x01', 'bobs27', 'dubbelrunda', 'jdc', 'scoring', 'cricket', 'catch40', 'treivarje'));

-- v_resultat: samma som i 12, plus poang = pilar för Tre i varje
create or replace view dart.v_resultat with (security_invoker = true) as
select s.id as spel_id, ss.spelare_id, sp.namn, s.typ, s.start, s.slut, s.match_id, s.kalla, s.installningar, ss.vinnare,
       coalesce(sum(r.pilar), 0) + coalesce(max(c.pilar), 0) as pilar,
       coalesce(sum(r.traffar), 0) + coalesce(max(c.utgangar), 0) as traffar,
       coalesce(sum(r.marks), 0) as marks,
       coalesce(count(r.runda), 0) + coalesce((ss.resultat ->> 'rundor')::int, 0) + coalesce(max(c.rundor), 0) as rundor,
       case s.typ
         when 'bobs27' then 27 + coalesce(sum(case when r.traffar > 0 then r.traffar * 2 * r.mal_nummer else -2 * r.mal_nummer end), 0)
         when 'jdc' then coalesce(sum(case when r.mal ~ '^D' then 50 * r.traffar
                                           else r.mal_nummer * r.marks + case when r.shanghai then 100 else 0 end end), 0)
         when 'scoring' then coalesce(sum(r.poang_traff), 0)
         when 'catch40' then coalesce(max(c.poang), 0)
         when 'treivarje' then coalesce(sum(r.pilar), 0)
       end as poang,
       case when s.typ = 'cricket' then
         round((coalesce(sum(r.cricket_marks), 0) + coalesce((ss.resultat ->> 'marks')::int, 0)) * 1.0
               / nullif(coalesce(count(r.runda), 0) + coalesce((ss.resultat ->> 'rundor')::int, 0), 0), 2)
       end as mpr,
       coalesce(sum(r.singlar), 0) as singlar,
       coalesce(sum(r.dubblar), 0) as dubblar,
       coalesce(sum(r.tripplar), 0) as tripplar
from dart.spel s
join dart.spel_spelare ss on ss.spel_id = s.id
join dart.spelare sp on sp.id = ss.spelare_id
left join dart.v_runda_pil r on r.spel_id = s.id and r.spelare_id = ss.spelare_id
left join lateral (
  select count(*) as rundor, sum(x.pilar) as pilar, count(*) filter (where x.checkout) as utgangar,
         sum(case when not x.checkout then 0 when x.pilar <= 2 then 3 when x.pilar = 3 then 2 else 1 end) as poang
  from dart.runda x where x.spel_id = s.id and x.spelare_id = ss.spelare_id
) c on s.typ = 'catch40'
where s.typ <> 'x01'
group by s.id, ss.spelare_id, sp.namn, ss.vinnare, ss.resultat;
