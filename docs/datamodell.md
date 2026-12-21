# Datamodell – schemat `dart`

Supabase-projektet `tht`, schemat `dart`. Originalet är `supabase/01_schema.sql` och `02_vyer.sql`; en kopia av den här sidan finns i Obsidian (`Darttränaren - Datamodell`).

```mermaid
erDiagram
  spelare ||--o{ spel_spelare : spelar
  spel ||--|{ spel_spelare : har
  spel_spelare ||--o{ runda : "X01-besök"
  spel_spelare ||--o{ pil : "en rad per pil"
  turnering ||--|{ turnering_deltagare : har
  turnering ||--|{ turnering_match : schema
  turnering_match ||--o{ spel : "legs"
  turnering_match ||--o| live_match : "spelas på distans"
  spelare ||--o{ turnering_deltagare : deltar
  spelare { smallint id PK
    text namn UK "alias, unikt oavsett stora/små bokstäver"
    boolean aktiv
    smallint ordning
    uuid anvandare UK "konto i auth.users – null = gäst"
    text mdt_namn UK "namnet i My Dart Training (import)"
    integer bdc_id "spelaren i klubbappen bdc-statistik" }
  spel { uuid id PK "sätts i appen (offline)"
    text typ "x01 bobs27 dubbelrunda jdc scoring cricket catch40"
    jsonb installningar "start, forst_till, leg, mal, pilar, mdt"
    timestamptz start
    timestamptz slut "null = ej färdigt"
    uuid match_id "legs i samma match"
    text kalla "app eller mdt"
    text anteckning
    timestamptz andrad
    uuid skapad_av "kontot som sparade spelet först"
    uuid turnering_match "leg i en turneringsmatch" }
  turnering { uuid id PK
    text namn
    text format "serie, utslag eller lopande"
    text typ "x01 eller cricket"
    jsonb installningar "start, forst_till, dubbelmote"
    timestamptz skapad
    uuid skapad_av
    timestamptz avslutad }
  turnering_deltagare { uuid turnering_id PK
    smallint spelare_id PK
    smallint seed }
  turnering_match { uuid id PK
    uuid turnering_id
    smallint runda
    smallint nr
    smallint spelare1 "null = vinnaren från fran1"
    smallint spelare2
    uuid fran1 "utslag: tidigare match"
    uuid fran2 }
  live_match { uuid id PK "matchens id – = turnering_match i turneringar"
    uuid turnering_match UK "null för fristående match (14)"
    jsonb tillstand "pågående leg, samma objekt som appen har lokalt"
    integer version "ökar vid varje skrivning"
    timestamptz andrad
    uuid andrad_av }
  spel_spelare { uuid spel_id PK
    smallint spelare_id PK
    smallint ordning
    boolean vinnare
    jsonb resultat "bara import utan pilar, t.ex. cricket marks/rundor, mot CPU" }
  runda { uuid spel_id PK
    smallint spelare_id PK
    smallint nr PK
    smallint poang "0 vid bust"
    smallint pilar "1-3, Catch 40: 2-6"
    smallint pilar_dubbel
    boolean checkout }
  pil { uuid spel_id PK
    smallint spelare_id PK
    smallint runda PK
    smallint nr PK "1-3"
    text mal "siktat mål: 20, D8, 25, D25 – null i cricket"
    text segment "träff: S20 D20 T20 S25 D25 M" }
```

## Konton och behörighet (04_konton.sql)
Var och en har ett eget konto med rollen `dart` i `app_metadata`, kopplat till sin rad i `spelare` (`anvandare`). Spelare utan konto är gäster.
- **Läsa spel:** bara spel man själv var med i eller har skapat (`ser_spel`, 06_synlighet.sql), och legs i turneringar man är med i (07). Admin ser alla spel (13_admin_ser_allt.sql, 2026-11-25) men tar bara bort sina egna.
- **Turneringar (07_turneringar.sql):** deltagare med konto (och admin) ser turneringen, schemat och alla dess matcher (`i_turnering`). Bara admin – `app_metadata.dart_admin` – skapar och tar bort (`skapa_turnering`, `ta_bort_turnering`). Matchresultat och tabell räknas i `spel.js` (`matchlagen`, `turneringstabell`) ur vyn `v_turnering_leg` – inget lagras.
- **Löpande serie och set (10_lopande.sql):** format `lopande` = två spelare möts i 10, 20 eller 30 matcher i tur och ordning (den som börjar växlar). `installningar.set` = set för att vinna matchen (saknas = inga set), `forst_till` = legs per set. Setställningen räknas i `spel.js` (`setLage`) ur vyn `v_turnering_legvinst` (legsens vinnare i tidsordning) – inget lagras. En löpande serie får skapas av vem som helst med konto som själv är en av de två; den som skapat en turnering får också ta bort den.
- **Spel på distans (08_distans.sql):** två spelare med konto i samma turneringsmatch, var och en på sin telefon. Läget för det pågående leget ligger tillfälligt i `live_match`; deltagarna i turneringen kan läsa det. Bara matchens två spelare (och admin) skriver, via `live_skicka(tm, ver, lage)`: `ver = 0` startar (nekas om matchen redan är startad), annars måste `ver` vara den senaste versionen – annars svarar funktionen null och appen hämtar motspelarens läge. `live_avsluta(tm)` tar bort raden när matchen är slut eller avbryts. Färdiga legs sparas som vanligt med `spara_spel`.
- **Distans utan turnering (14_distans_utan_turnering.sql, v0.11):** `live_match.id` är nyckeln – turneringsmatchens id, eller appens `match_id` för en fristående match (då är `turnering_match` null). En fristående match startas av en av två spelare som båda har konto; bara de två (och admin) läser och skriver den (`med_i_live`). Legsen sparas utan `turnering_match` och syns som en vanlig match. Fristående rader som inte ändrats på 12 timmar städas bort när någon startar en ny.
- **Klubbappen (09_klubb.sql):** `spelare.bdc_id` är ens spelare i Bankeryds dartklubbs app (Supabase-projektet `bdc-statistik`). Var och en sätter sin egen på Min sida. Inget av klubbens data kopieras hit: `klubb.js` läser vyerna `v_turnering_statistik`, `v_ds_spelare` och tabellerna `turnering`, `spelare` direkt i klubbprojektet med klubbappens inloggning (`bdc-session` i localStorage – samma webbadress).
- **Catch 40 (12_catch40.sql):** utgångarna 61–100, högst 6 pilar per utgång. En rad i `runda` per utgång: `nr` 1–40 (utgången = 60 + nr), `poang` = utgången om man gick ut annars 0, `pilar` = pilar som gick åt (2–6, 6 om man inte gick ut), `checkout`. Poäng 3/2/1/0 för ut på 2, 3, 4–6 pilar eller inte ut räknas i `v_resultat` (som `catchPoang` i `spel.js`). Därför tillåter `runda.pilar` 1–6.
- **Tre i varje (15_tre_i_varje.sql, v0.12):** exakt tre träffar på varje nummer 1–20 och sist bull (enkel 1, dubbel 2, trippel 3; 25 = 1, bull = 2). Precis tre → nästa nummer redan på nästa pil; över tre är fet och man börjar om på 0 på samma nummer; miss kostar bara pilen. En rad i `pil` per pil med `mal` = numret man stod på. Resultat = antal pilar: `v_resultat.poang` = `pilar`. Var man står räknas i appen (`treLage` i `spel.js`).
- **Bob's 27 på minus (v0.10):** `installningar.minus = true` – spelet tar inte slut vid 0. Poängen räknas som förut.
- **Läsa spelare:** alla i gruppen ser spelarlistan (behövs för att välja motståndare).
- **Spel:** ändras bara via `spara_spel`/`ta_bort_spel` (security definer). De släpper igenom nya spel, spel man själv skapat och spel där man själv är med (`far_andra`). Direkt skrivning i `spel`, `spel_spelare`, `runda` och `pil` är avstängd.
- **Spelare:** alla får lägga till gäster; en spelare med konto ändras bara av ägaren. Inloggade får bara ändra `namn` och `aktiv` (05_alias.sql) – ingen kan koppla om konton. Ingen tar bort spelare.
- **Alias:** `namn` får inte krocka med någon annans, oavsett stora/små bokstäver (index `spelare_namn_unik`). Importen hittar spelarna på `mdt_namn`, så alias kan bytas fritt.

## Funktioner
- `dart.spara_spel(p jsonb)` – sparar ett helt spel i en transaktion. Idempotent: samma id skriver över (offlinekön kan skicka flera gånger). Sätter `skapad_av` vid första sparandet.
- `dart.ta_bort_spel(sid uuid)` – tar bort spelet med spelare, rundor och pilar.
- `dart.far_andra(sid uuid)` – får den inloggade ändra spelet?
- `dart.ser_spel(sid uuid)` – får den inloggade se spelet? Används i läspolicyerna.
- `dart.ar_dart()` – sant när JWT:ns `app_metadata.roll` är `dart`. Används i alla RLS-policyer.

## Vyer (security_invoker, följer RLS)
| Vy | Innehåll |
| --- | --- |
| `v_pil` | Varje pil med nummer, multipel och om den träffade målet |
| `v_runda_pil` | Per runda: pilar, träffar, marks, poäng på träff, cricket-marks, shanghai, singlar/dubblar/tripplar (11) |
| `v_x01` | Per X01-leg och spelare: poäng, pilar, snitt, första 9, dubbelpilar, checkouts, högsta utgång, 100+/140+/180, kvar |
| `v_resultat` | Övningar och cricket per spel och spelare: pilar, träffar, marks, rundor, poäng (Bob's 27, JDC, scoring, Catch 40), MPR, singlar/dubblar/tripplar (11). Catch 40 räknas ur `runda` (12): träffar = utgångar, rundor = spelade utgångar |
| `v_mal` | Träff per mål och spelare (dubblar, bull m.m.) |
| `v_turnering_legvinst` | Vem som vann varje färdigt leg i en turneringsmatch, med starttid – för setställningen |
| `v_turnering_leg` | Per turneringsmatch och spelare: legs, vunna legs, poäng och pilar (X01), marks och rundor (cricket) |

## Import från My Dart Training
`import/mdt.py` läser `.mdt`-backupen (SQLite). Spel får fasta uuid (uuid5 av tabell och id), så en ny backup kan importeras om utan dubbletter. JDC, Bob's 27 och scoring sparar bara antal träffar per mål i backupen – pilarna återskapas, så ordningen inom ett mål är påhittad (summor och träffprocent stämmer). Cricket har bara summor → `spel_spelare.resultat`.
