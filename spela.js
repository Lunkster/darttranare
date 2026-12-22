// Starta och spela: X01, cricket och övningar. Pågående spel sparas lokalt efter varje kast,
// färdiga legs/övningar läggs i offlinekön och skickas med spara_spel.
import { esc, fmt, proc, minns, fraga as fragaRuta, uuid, write, rpc, api, laggIKo, skickaKo, ko, tid, jag, val } from './lib.js?v=0.14.0';
import {
  TYPER, besok, fragaDubbel, utgang, kanGaUt, x01Snitt, plan, knappar, ovningSumma, ovningSlut,
  cricketLage, CRICKET, marksText, segText, malText, traff, sdtText, CATCH_MAL, catchPoang, catchSumma, TRE_MAL, treLage, treUtfall, nummer,
} from './spel.js?v=0.14.0';
import { harRost, lyssnar, lyssna, slutaLyssna, pausaLyssna, visaTolkat } from './rost.js?v=0.14.0';

let app = null;
let inmatning = '';      // X01: siffror som skrivits in
let fraga = null;        // X01: fråga om utgång/dubbelpilar efter ett besök
let tangent = null;      // aktiv tangentbordshanterare
let meddelande = '';
let visaGaster = false;  // startsidan: gästerna syns först när man trycker på Gäst (Henrik 2026-11-25)
document.addEventListener('keydown', (e) => { if (tangent && !e.target.closest?.('input, textarea, select')) tangent(e); });

// Spel på distans: varje ändring skickas till live_match och motspelarens ändringar hämtas (se Distans nedan)
// Versionen hämtas alltid ur det lagrade läget: vyns objekt lästes vid ritningen och kan ha en version
// som synken redan räknat upp – annars krockar nästa pil med vårt eget förra kast (Henrik 2026-12-20).
const pagaende = (v) => {
  if (v?.distans) {
    const lagrat = minns('pagaende');
    if (lagrat?.distans && liveId(lagrat) === liveId(v)) v.distans.version = lagrat.distans.version;
    v.distans.osynkat = true;
  }
  const r = minns('pagaende', v);
  if (v?.distans) startaSynk();
  return r;
};
const nu = () => new Date().toISOString();

// ============================================================ start
export function renderStart(el, alla, typFranLank) {
  app = el; tangent = null;
  const aktiva = alla.filter((s) => s.aktiv);
  const forst = jag(alla) ?? aktiva[0];
  const val = minns('val') ?? { typ: 'x01', spelare: forst ? [forst.id] : [], inst: {} };
  if (typFranLank && TYPER[typFranLank] && typFranLank !== val.typ) { val.typ = typFranLank; minns('val', val); }
  val.spelare = val.spelare.filter((id) => aktiva.some((s) => s.id === id));
  const p = pagaende();
  const namnPa = (ids) => ids.map((id) => alla.find((s) => s.id === id)?.namn ?? '?').join(', ');

  const inst = val.inst[val.typ] ?? {};
  // På distans (v0.11): X01 eller cricket, jag och en motspelare med konto – var och en på sin telefon
  const mig = jag(alla);
  const distansMot = ['x01', 'cricket'].includes(val.typ) && val.spelare.length === 2 && mig && val.spelare.includes(mig.id)
    && val.spelare.every((id) => alla.find((x) => x.id === id)?.anvandare) ? val.spelare.find((id) => id !== mig.id) : null;
  const chip = (s) => { const i = val.spelare.indexOf(s.id);
    return `<button type="button" class="chip${i >= 0 ? ' vald' : ''}" data-spelare="${s.id}">${i >= 0 ? `<b>${i + 1}</b> ` : ''}${esc(s.namn)}${s.anvandare ? '' : ' <span class="gast">gäst</span>'}</button>`; };
  const gaster = aktiva.filter((s) => !s.anvandare && !val.spelare.includes(s.id));
  const radio = (namn, alt, varde) => `<div class="val" data-inst="${namn}">${alt.map(([v, t]) =>
    `<button type="button" class="chip${String(v) === String(varde) ? ' vald' : ''}" data-v="${v}">${t}</button>`).join('')}</div>`;
  let installningar = '';
  if (val.typ === 'x01') installningar = `<h3>Start</h3>${radio('start', [[301, '301'], [501, '501']], inst.start ?? 501)}
      <h3>Först till</h3>${radio('forst_till', [[1, '1 leg'], [2, '2 legs'], [3, '3 legs'], [5, '5 legs']], inst.forst_till ?? 1)}`;
  if (val.typ === 'cricket') installningar = `<h3>Först till</h3>${radio('forst_till', [[1, '1 leg'], [2, '2 legs'], [3, '3 legs']], inst.forst_till ?? 1)}`;
  if (val.typ === 'scoring') installningar = `<h3>Mål</h3>${radio('mal', [...Array.from({ length: 20 }, (_, i) => [20 - i, String(20 - i)]), [25, 'Bull']], inst.mal ?? 20)}
      <h3>Antal pilar</h3>${radio('pilar', [[30, '30'], [60, '60'], [99, '99'], [100, '100']], inst.pilar ?? 100)}`;
  if (val.typ === 'bobs27') installningar = `<h3>Under noll</h3>${radio('minus', [[1, 'Fortsätt på minus'], [0, 'Slut vid 0']], inst.minus ?? 1)}`;
  const beskr = {
    x01: 'Besöket skrivs in som summa. Dubbel ut. Nära utgång frågar appen hur många pilar som kastades på dubbel.',
    cricket: '15–20 och bull. Stäng med tre träffar, ta poäng på det som motståndaren inte stängt. MPR = marks per runda.',
    bobs27: 'Börja på 27. Tre pilar på varje dubbel D1–D20 och bull: träff ger dubbelns värde, alla miss drar av det. Välj om det tar slut vid 0 eller om man fortsätter på minus.',
    dubbelrunda: 'Tre pilar på varje dubbel D1–D20 och bull. Träffprocent per dubbel.',
    jdc: '10–15 (3 pilar, shanghai +100), en pil per dubbel D1–D20 och bull (50 per träff), sedan 15–20.',
    scoring: 'Pilar mot ett mål. Singel, dubbel, trippel eller miss för varje pil.',
    catch40: 'Utgångarna 61–100, högst 6 pilar på varje. Ut på 2 pilar ger 3 p, på 3 pilar 2 p och på 4–6 pilar 1 p. Högst 120 p.',
    treivarje: 'Exakt tre träffar på varje nummer 1–20 och sist bull. Enkel = 1, dubbel = 2, trippel = 3. Över tre är fet – börja om på samma nummer. Resultatet är antalet pilar.',
  }[val.typ];

  el.innerHTML = `
    ${p ? `<div class="card pagaende"><h2>Pågående: ${esc(TYPER[p.typ].namn)}${p.inst.start ? ` ${p.inst.start}` : ''}</h2>
      <p class="muted">${esc(namnPa(p.spelare))} · startat ${tid(p.leg.start)}</p>
      <p class="rad"><a class="btn primar" href="#/spel">Fortsätt</a> <button class="btn" id="slangpag" type="button">Avbryt spelet</button></p></div>` : ''}
    <div class="card">
      <h1>Spela</h1>
      <div class="val typval">${Object.entries(TYPER).map(([k, t]) => `<button type="button" class="chip${k === val.typ ? ' vald' : ''}" data-typ="${k}">${esc(t.namn)}</button>`).join('')}</div>
      <p class="muted">${esc(beskr)}</p>
      <h3>Spelare <span class="muted liten">i kastordning</span></h3>
      <div class="val" id="spelarval">${aktiva.filter((s) => s.anvandare || val.spelare.includes(s.id)).map(chip).join('')}
        <button type="button" class="chip gastknapp${visaGaster ? ' vald' : ''}" id="gaster" aria-expanded="${visaGaster}">${visaGaster ? '− Gäst' : '+ Gäst'}</button></div>
      ${visaGaster ? `${gaster.length ? `<div class="val" id="gastval">${gaster.map(chip).join('')}</div>` : ''}
      <form id="nyspelare" class="rad"><input name="namn" placeholder="Ny gäst" maxlength="40" autocomplete="off"><button class="btn" type="submit">Lägg till</button></form>
      <p class="forklaring">Gäster är bara namn – spelare med eget konto ser spelet i sin statistik.</p>` : ''}
      ${installningar}
      <p class="msg" id="startmsg">${esc(meddelande)}</p>
      <button class="btn primar stor" id="starta" type="button"${val.spelare.length ? '' : ' disabled'}>Starta</button>
      ${distansMot ? `<button class="btn stor" id="distans" type="button">På distans – var sin telefon</button>
      <p class="forklaring">${esc(namnPa([distansMot]))} går med från sin startsida och ser kasten medan du spelar.</p>` : ''}
    </div>`;
  meddelande = '';

  const spara = () => { minns('val', val); renderStart(el, alla); };
  el.querySelectorAll('[data-typ]').forEach((b) => b.onclick = () => { val.typ = b.dataset.typ; spara(); });
  el.querySelectorAll('[data-spelare]').forEach((b) => b.onclick = () => {
    const id = Number(b.dataset.spelare), i = val.spelare.indexOf(id);
    if (i >= 0) val.spelare.splice(i, 1); else val.spelare.push(id);
    spara();
  });
  el.querySelectorAll('[data-inst]').forEach((g) => g.querySelectorAll('button').forEach((b) => b.onclick = () => {
    val.inst[val.typ] = { ...(val.inst[val.typ] ?? {}), [g.dataset.inst]: Number(b.dataset.v) };
    spara();
  }));
  el.querySelector('#gaster').onclick = () => { visaGaster = !visaGaster; renderStart(el, alla); };
  if (el.querySelector('#nyspelare')) el.querySelector('#nyspelare').onsubmit = async (e) => {
    e.preventDefault();
    const namn = e.target.namn.value.trim();
    if (!namn) return;
    try {
      const [s] = await write('POST', 'spelare', { namn, ordning: 10 });
      alla.push(s); minns('spelare', alla); val.spelare.push(s.id); spara();
    } catch (err) {
      el.querySelector('#startmsg').textContent = err.code === '23505' ? 'Det namnet finns redan.' : 'Ny spelare kräver nät.';
    }
  };
  el.querySelector('#slangpag')?.addEventListener('click', async () => {
    if (await fragaRuta('Avbryta det pågående spelet? Det som inte är färdigspelat sparas inte.', { ok: 'Avbryt spelet', avbryt: 'Behåll', fara: true })) { pagaende(null); renderStart(el, alla); }
  });
  const starta = async (distans) => {
    if (p && !(await fragaRuta('Det finns ett pågående spel. Avbryta det och starta ett nytt?', { ok: 'Starta nytt', avbryt: 'Behåll', fara: true }))) return;
    const i = val.inst[val.typ] ?? {};
    const installningar = val.typ === 'x01' ? { start: i.start ?? 501, forst_till: i.forst_till ?? 1 }
      : val.typ === 'cricket' ? { forst_till: i.forst_till ?? 1 }
        : val.typ === 'scoring' ? { mal: String(i.mal ?? 20), pilar: i.pilar ?? 100 }
          : val.typ === 'bobs27' ? { minus: (i.minus ?? 1) === 1 } : {};
    const namn = Object.fromEntries(alla.map((s) => [s.id, s.namn]));
    if (!distans) { nyttSpel(val.typ, installningar, val.spelare, namn); location.hash = '#/spel'; return; }
    try { await startaDistans(val.typ, installningar, val.spelare, namn, null, mig.id); } catch (e) {
      pagaende(null);
      el.querySelector('#startmsg').textContent = /Failed to fetch|NetworkError|nät/i.test(e.message) ? 'Spel på distans kräver nät.' : e.message;
    }
  };
  el.querySelector('#starta').onclick = () => starta(false);
  el.querySelector('#distans')?.addEventListener('click', () => starta(true));
}

function nyttSpel(typ, inst, spelare, namn, turnering = null) {
  inmatning = ''; fraga = null;
  // turnering = {match, id, namn, vunna:{spelare_id: legs i pågående set}, set:{spelare_id: vunna set}, spelade: legs hittills}
  // legsen i matchen får match_id = turneringsmatchens id
  const vunna = Object.fromEntries(spelare.map((id) => [id, turnering?.vunna?.[id] ?? 0]));
  const setVunna = (inst.set ?? 1) > 1 ? Object.fromEntries(spelare.map((id) => [id, turnering?.set?.[id] ?? 0])) : null;
  pagaende({
    typ, inst, spelare: [...spelare], namn, turnering,
    match_id: turnering ? turnering.match : (spelare.length > 1 || inst.forst_till > 1 ? uuid() : null),
    vunna, setVunna, legNr: (turnering?.spelade ?? Object.values(vunna).reduce((a, v) => a + v, 0)) + 1,
    leg: { id: uuid(), start: nu(), rundor: [], pilar: [] }, klar: null,
  });
}
export function startaTurneringsmatch(typ, inst, spelare, namn, turnering) {
  nyttSpel(typ, inst, spelare, namn, turnering);
  location.hash = '#/spel';
}

// ============================================================ distans
// Två spelare i samma match, var och en på sin telefon – i en turnering eller fristående (v0.11). Läget (samma objekt som pagaende)
// ligger i live_match med ett versionsnummer. Den som har turen skriver; den andra ser och väntar.
// Avstämning var 1,5 s – ett besök tar längre tid än så, och det kräver ingen öppen anslutning.
const LIVE = 1500;
let synkTimer = null, synkar = false;
// Matchens nyckel i live_match: turneringsmatchens id, annars matchens eget id (fristående match)
export const liveId = (s) => s?.turnering?.match ?? s?.match_id ?? null;
const utanDistans = ({ distans, ...lage }) => lage;   // eslint-disable-line no-unused-vars
const taEmot = (rad, mig) => minns('pagaende', { ...rad.tillstand, distans: { version: rad.version, mig, osynkat: false } });

export async function startaDistans(typ, inst, spelare, namn, turnering, mig) {
  nyttSpel(typ, inst, spelare, namn, turnering);
  const s = minns('pagaende');
  const v = await rpc('live_skicka', { tm: liveId(s), ver: 0, lage: s }, true);
  if (v === null) return gaMed(liveId(s), mig);   // motspelaren hann starta – gå med i den
  s.distans = { version: v, mig, osynkat: false };
  minns('pagaende', s);
  location.hash = '#/spel';
}
export async function gaMed(tm, mig) {
  const [rad] = await api(`live_match?id=eq.${tm}&select=version,tillstand`);
  if (!rad) throw new Error('Matchen är inte startad på distans längre.');
  inmatning = ''; fraga = null;
  taEmot(rad, mig);
  location.hash = '#/spel';
}
function avslutaDistans(s) {
  if (s?.distans) rpc('live_avsluta', { tm: liveId(s) }).catch(() => {});
}

function startaSynk() {
  if (!synkTimer) synkTimer = setInterval(synkSteg, LIVE);
  synkSteg();
}
async function synkSteg() {
  const s = minns('pagaende');
  if (!s?.distans || !location.hash.startsWith('#/spel')) { clearInterval(synkTimer); synkTimer = null; return; }
  if (synkar || document.hidden) return;
  synkar = true;
  try {
    if (s.distans.osynkat) {
      const lage = utanDistans(s), skickat = JSON.stringify(lage);
      const v = await rpc('live_skicka', { tm: liveId(s), ver: s.distans.version, lage }, true);
      if (v !== null) {
        const nu2 = minns('pagaende');
        if (!nu2?.distans) return;
        nu2.distans.version = v;
        if (JSON.stringify(utanDistans(nu2)) === skickat) nu2.distans.osynkat = false;   // annars ändrat under tiden – skickas nästa varv
        minns('pagaende', nu2);
        return;
      }
      meddelande = 'Motspelaren hann före – ditt senaste kast kom inte med.';
    }
    const [rad] = await api(`live_match?id=eq.${liveId(s)}&select=version,tillstand`);
    const nu2 = minns('pagaende');
    if (!nu2?.distans || liveId(nu2) !== liveId(s)) return;
    if (!rad) {   // avbruten (eller avslutad) av motspelaren
      if (nu2.klar?.match) return;
      minns('pagaende', null);
      slutaLyssna();
      app.innerHTML = `<div class="card"><h1>Matchen avbröts</h1><p class="muted">Motspelaren avbröt matchen. Legs som spelats klart är sparade.</p>
        <p class="rad">${s.turnering ? `<a class="btn primar" href="#/turnering/${s.turnering.id}">Till ${esc(s.turnering.namn)}</a>` : '<a class="btn primar" href="#/">Till startsidan</a>'}</p></div>`;
      document.body.classList.remove('spelar');
      return;
    }
    if (rad.version !== nu2.distans.version) {   // motspelaren har kastat (eller hann före oss)
      inmatning = ''; fraga = null;
      taEmot(rad, nu2.distans.mig);
      rita();
    }
  } catch { /* nätet borta en stund – nästa varv försöker igen */ } finally { synkar = false; }
}
// Väntar den här telefonen på motspelaren? Och får den ångra (bara sitt eget senaste)?
const vantarPa = (s, tur) => (s.distans && tur !== s.distans.mig ? tur : null);
const egetSenast = (s, lista) => lista.length > 0 && (!s.distans || lista.at(-1).spelare_id === s.distans.mig);
const vantaPanel = (s, id) => `<div class="vantar"><p>Väntar på ${N(s, id)} …</p><p class="muted liten">Kasten syns här medan ${N(s, id)} spelar.</p></div>`;

// ============================================================ spela
export function renderSpel(el) {
  app = el ?? app;
  const s = pagaende();
  if (!s) { location.hash = '#/'; return; }
  if (s.distans) startaSynk();
  if (s.typ === 'x01') x01Vy(s);
  else if (s.typ === 'cricket') cricketVy(s);
  else if (s.typ === 'catch40') catchVy(s);
  else if (s.typ === 'treivarje') treVy(s);
  else ovningVy(s);
  // Pågående spel fyller skärmen utan scroll (Henrik 2026-11-22); resultatsidan scrollar som vanligt
  document.body.classList.toggle('spelar', !pagaende()?.klar);
  rostKnapp();
  // Rösten slutar själv när spelet är slut; mellan två leg i samma match vilar den bara
  const efter = pagaende();
  if (!efter || fardigt(efter)) slutaLyssna(); else pausaLyssna(!!efter.klar);
}

// ------------------------------------------------------------ Röst (v0.13.1, hela omgången v0.14, tillval på Min sida)
// Mikrofonknappen i spelhuvudet: ett tryck, sedan lyssnar appen tills spelet är slut. Det man säger trycks in på spelets egna knappar, så alla regler gäller som vanligt.
// Ett kast som inte finns bland knapparna (fel nummer) blir miss. Högst rundans återstående pilar matas in.
const ROSTSPEL = ['cricket', 'treivarje', 'scoring'];
const rostKan = (s) => val('rost') && harRost && s && !s.klar && ROSTSPEL.includes(s.typ);
function kvarIRundan(s) {
  if (s.typ === 'cricket') return 3 - (s.leg.pilar.length % 3);
  if (s.typ === 'treivarje') { const { per, tur } = treSpelLage(s); return tur === null ? 0 : 3 - (per.get(tur).mina.length % 3); }
  const { pl, per, tur } = ovningLage(s);
  return tur === null ? 0 : pl[per.get(tur).runda].length - per.get(tur).iRundan;
}
function rostKvitto(text, typ = '') {
  let el = document.getElementById('rostkvitto');
  if (!text) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'rostkvitto'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.className = `rostkvitto ${typ}`;
  el.textContent = text;
  clearTimeout(rostKvitto.t);
  if (typ !== 'hor') rostKvitto.t = setTimeout(() => el.remove(), typ === 'fel' ? 4000 : 3000);
}
export function rostMata(tolkat) {
  let kvar = kvarIRundan(pagaende()), inmatat = [];
  for (const x of tolkat) {
    if (x.kommando === 'angra') { const b = app.querySelector('#angra:not([disabled])'); if (b) { b.click(); kvar++; inmatat.push('Ångra'); } continue; }
    if (!x.seg || kvar <= 0) continue;
    const b = app.querySelector(`[data-seg="${x.seg}"]`) ?? app.querySelector('[data-seg="M"]');
    if (!b) break;   // inte min tur, eller spelet är slut
    const blevMiss = b.dataset.seg !== x.seg;
    b.click(); kvar--;
    inmatat.push(blevMiss ? `${visaTolkat(x)}=miss` : visaTolkat(x));
    if (!rostKan(pagaende())) break;
  }
  return inmatat;
}
const minTur = () => !!app.querySelector('[data-seg]');
function rostKnapp() {
  const s = pagaende(), h = app?.querySelector('.huvudknappar');
  if (!rostKan(s) || !h) return;
  h.insertAdjacentHTML('afterbegin', `<button class="btn liten mikknapp${lyssnar() ? ' lyssnar' : ''}" id="mik" type="button" aria-label="Lyssna hela omgången" aria-pressed="${lyssnar()}">🎤</button>`);
  app.querySelector('#mik').onclick = () => {
    if (lyssnar()) { slutaLyssna(); rostKvitto('Slutar lyssna'); return; }
    lyssna({
      narHor: (b) => minTur() && rostKvitto(`”${b.text}”`, 'hor'),
      narKlar: (b) => {
        if (!minTur()) return;   // på distans: motspelaren kastar
        const inmatat = rostMata(b.tolkat);
        rostKvitto(inmatat.length ? `”${b.text}” → ${inmatat.join(' · ')}` : `”${b.text}” – inga pilar`, inmatat.length ? 'ok' : 'fel');
      },
      // Prat runt tavlan matas inte in. Fanns det ett kast i det visas att det inte räknades, annars är appen tyst.
      narPrat: (b) => { if (minTur() && b.tolkat.some((x) => x.seg)) rostKvitto(`”${b.text}” – räknas inte, säg bara pilarna`, 'fel'); else if (document.querySelector('#rostkvitto.hor')) rostKvitto(''); },
      narFel: (t) => rostKvitto(t, 'fel'),
      narAv: () => { app.querySelector('#mik')?.classList.remove('lyssnar'); if (document.querySelector('#rostkvitto.hor')) rostKvitto(''); },
    });
    app.querySelector('#mik')?.classList.add('lyssnar');
    rostKvitto('Lyssnar hela omgången', 'ok');
  };
}
const rita = () => renderSpel(app);
const ordning = (s) => { const k = (s.legNr - 1) % s.spelare.length; return [...s.spelare.slice(k), ...s.spelare.slice(0, k)]; };
const N = (s, id) => esc(s.namn[id] ?? '?');
// Flera legs eller set i matchen – då visas ställningen
const flerLeg = (s) => s.spelare.length > 1 && (s.inst.forst_till > 1 || (s.inst.set ?? 1) > 1);
const legText = (s) => (s.setVunna ? `Set ${ordning(s).map((id) => s.setVunna[id]).join('–')} · leg ${Object.values(s.vunna).reduce((a, v) => a + v, 0) + (s.klar ? 0 : 1)}`
  : s.inst.forst_till > 1 ? `Leg ${s.legNr} · först till ${s.inst.forst_till}` : '');
const legInfo = (s) => [s.turnering ? esc(s.turnering.namn) + (s.turnering.omgang ? ` ${s.turnering.omgang}` : '') : '', legText(s),
  s.distans ? '<span class="distans">på distans</span>' : ''].filter(Boolean).join(' · ');
const avbrytKnapp = `<button class="btn liten" id="avbryt" type="button">Avbryt</button>`;
const huvudKnappar = (kanAngra) => `<span class="huvudknappar"><button class="btn liten" id="angra" type="button"${kanAngra ? '' : ' disabled'}>Ångra</button>${avbrytKnapp}</span>`;
function kopplaAvbryt() {
  app.querySelector('#avbryt')?.addEventListener('click', async () => {
    const s = minns('pagaende');
    if (!(await fragaRuta(s?.distans ? 'Avbryta matchen för er båda? Det pågående leget sparas inte, färdiga legs finns kvar.'
      : 'Avbryta spelet? Det pågående leget/övningen sparas inte.', { ok: 'Avbryt spelet', avbryt: 'Fortsätt spela', fara: true }))) return;
    avslutaDistans(s);
    pagaende(null); tangent = null; location.hash = s?.turnering ? `#/turnering/${s.turnering.id}` : '#/';
  });
}

// Färdigt leg/övning → offlinekön
function sparaLeg(s, spelarRader) {
  const inst = { ...s.inst };
  if (s.match_id) inst.leg = s.legNr;
  laggIKo({
    id: s.leg.id, typ: s.typ, installningar: inst, start: s.leg.start, slut: nu(), match_id: s.match_id, kalla: 'app', anteckning: null,
    turnering_match: s.turnering?.match ?? null,
    spelare: spelarRader, rundor: s.leg.rundor, pilar: s.leg.pilar,
  });
  skickaKo();
}

function legSlut(s, vinnare) {
  const fore = { vunna: { ...s.vunna }, setVunna: s.setVunna ? { ...s.setVunna } : null };
  s.vunna[vinnare]++;
  let matchKlar = s.vunna[vinnare] >= (s.inst.forst_till ?? 1), setKlar = false;
  if (matchKlar && s.setVunna) { s.setVunna[vinnare]++; setKlar = true; matchKlar = s.setVunna[vinnare] >= s.inst.set; }
  s.klar = { vinnare, match: matchKlar, set: setKlar, fore };
  sparaLeg(s, ordning(s).map((id, i) => ({ spelare_id: id, ordning: i + 1, vinnare: id === vinnare, resultat: null })));
}
function nastaLeg(s) {
  if (s.klar?.set) s.spelare.forEach((id) => { s.vunna[id] = 0; });   // nytt set
  s.legNr++; s.klar = null; s.leg = { id: uuid(), start: nu(), rundor: [], pilar: [] };
}
function igen(s) { nyttSpel(s.typ, s.inst, s.spelare, s.namn); }

// Är spelet helt färdigt (inte bara ett leg i en match)? Då sparas det och kan stängas.
const fardigt = (s) => !!s?.klar && (s.klar.match || s.klar.ovning);
// Ett färdigt spel ligger inte kvar som pågående när man går till en annan sida (Henrik 2026-11-25).
// Det är redan sparat (offlinekön) när det blev klart – det här stänger det bara.
export function stangFardigt() {
  const s = minns('pagaende');
  if (fardigt(s)) { avslutaDistans(s); pagaende(null); }
}
// Raden som visar att omgången är sparad – uppdateras när offlinekön har skickats
const sparatText = (id) => (ko().some((x) => x.id === id) ? '✓ Sparat på telefonen – skickas när nätet finns' : '✓ Sparat i historiken');
window.addEventListener('dart-ko', () => { const e = document.getElementById('sparat'); if (e) e.textContent = sparatText(e.dataset.id); });

function slutKnappar(s, angraText, kanAngra = true) {
  const match = !s.klar || s.klar.match || s.klar.ovning;
  const sparat = `<p class="sparat" id="sparat" data-id="${s.leg.id}">${sparatText(s.leg.id)}</p>`;
  if (s.turnering && match) return `${sparat}<p class="rad">
    <a class="btn primar" href="#/turnering/${s.turnering.id}" id="tillstart">Spara och avsluta</a>
    <button class="btn" id="angra" type="button"${kanAngra ? '' : ' disabled'}>${angraText}</button></p>`;
  return `${sparat}<p class="rad">
    ${match ? `<a class="btn primar" href="#/" id="tillstart">Spara och avsluta</a>${s.distans ? '' : '<button class="btn" id="igen" type="button">Spela igen</button>'}`
    : `<button class="btn primar" id="nasta" type="button">${s.klar.set ? 'Nästa set' : 'Nästa leg'}</button>`}
    <button class="btn" id="angra" type="button"${kanAngra ? '' : ' disabled'}>${angraText}</button></p>`;
}
function kopplaSlut(s, angra) {
  app.querySelector('#nasta')?.addEventListener('click', () => { nastaLeg(s); pagaende(s); rita(); });
  app.querySelector('#igen')?.addEventListener('click', () => { igen(s); rita(); });
  app.querySelector('#tillstart')?.addEventListener('click', () => { skickaKo(); avslutaDistans(s); pagaende(null); });
  app.querySelector('#angra')?.addEventListener('click', () => {
    if (s.klar.fore) { s.vunna = s.klar.fore.vunna; s.setVunna = s.klar.fore.setVunna; }
    else if (s.klar.vinnare !== undefined && s.klar.vinnare !== null) s.vunna[s.klar.vinnare]--;
    s.klar = null; angra(s); pagaende(s); rita();
  });
}
const stallning = (s) => (flerLeg(s)
  ? `<p class="stallning">${ordning(s).map((id) => `${N(s, id)} <b>${s.setVunna ? s.setVunna[id] : s.vunna[id]}</b>`).join(' – ')}${s.setVunna ? ' <small>set</small>' : ''}</p>` : '');
const vannText = (s) => (s.klar.match && flerLeg(s) ? 'matchen' : s.klar.set ? 'setet' : 'leget');

// ------------------------------------------------------------ X01
function x01Vy(s) {
  const ord = ordning(s), r = s.leg.rundor, start = s.inst.start;
  const kvar = (id) => start - r.filter((x) => x.spelare_id === id).reduce((a, x) => a + x.poang, 0);
  const tur = ord[r.length % ord.length];

  const kort = ord.map((id) => {
    const mina = r.filter((x) => x.spelare_id === id), k = kvar(id), forslag = val('forslag') && kanGaUt(k) ? utgang(k) : null;
    const senaste = mina.at(-1);
    return `<div class="spelarkort${id === tur && !s.klar ? ' tur' : ''}${s.klar?.vinnare === id ? ' vann' : ''}">
      <div class="namn">${N(s, id)}${flerLeg(s) ? ` <span class="legs">${s.vunna[id]}</span>` : ''}</div>
      <div class="kvar">${k}</div>
      ${val('detaljer') || s.klar ? `<div class="liten">snitt ${fmt(x01Snitt(mina), 1)} · ${mina.reduce((a, x) => a + x.pilar, 0)} pilar${senaste ? ` · senast ${senaste.poang}` : ''}</div>` : ''}
      ${forslag && !s.klar ? `<div class="forslag">${forslag.map(segText).join(' ')}</div>` : ''}
    </div>`;
  }).join('');

  if (s.klar) {
    tangent = null;
    const rad = (id) => { const m = r.filter((x) => x.spelare_id === id), d = m.reduce((a, x) => a + x.pilar_dubbel, 0);
      return `<tr><td>${N(s, id)}</td><td>${fmt(x01Snitt(m), 1)}</td><td>${fmt(x01Snitt(m.filter((x) => x.nr <= 3)), 1)}</td><td>${m.reduce((a, x) => a + x.pilar, 0)}</td><td>${d ? proc(m.filter((x) => x.checkout).length, d) : '–'}</td></tr>`; };
    app.innerHTML = `<div class="card">
      <h1>${N(s, s.klar.vinnare)} vann ${vannText(s)}!</h1>
      ${stallning(s)}
      <div class="tavla">${kort}</div>
      <table class="tabell"><tr><th></th><th>Snitt</th><th>Första 9</th><th>Pilar</th><th>Dubbel</th></tr>${ord.map(rad).join('')}</table>
      ${slutKnappar(s, 'Ångra sista besöket', egetSenast(s, r))}</div>`;
    return kopplaSlut(s, (x) => x.leg.rundor.pop());
  }

  const k = kvar(tur), vantar = vantarPa(s, tur);
  let panel;
  if (vantar !== null) {
    panel = vantaPanel(s, vantar);
  } else if (fraga?.steg === 'ut') {
    panel = `<p class="fraga">Utgång på ${fraga.kvar}! Med vilken pil?</p><div class="knappar tre">${[1, 2, 3].map((n) =>
      `<button class="btn stor" data-ut="${n}" type="button"${utgang(fraga.kvar, n) ? '' : ' disabled'}>${n}</button>`).join('')}</div>`;
  } else if (fraga?.steg === 'dubbel') {
    const min = fraga.res.ut ? 1 : 0;
    panel = `<p class="fraga">${fraga.res.bust ? 'Bust. ' : ''}Hur många pilar på dubbel?</p><div class="knappar fyra">${[0, 1, 2, 3].map((n) =>
      `<button class="btn stor" data-dubbel="${n}" type="button"${n < min || n > fraga.pilar ? ' disabled' : ''}>${n}</button>`).join('')}</div>`;
  } else {
    panel = `<div class="display${inmatning ? '' : ' tom'}">${inmatning || 'Poäng'}</div>
      <div class="knappar knappsats">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="btn" data-siffra="${n}" type="button">${n}</button>`).join('')}
        <button class="btn" data-siffra="radera" type="button" aria-label="Radera">⌫</button>
        <button class="btn" data-siffra="0" type="button">0</button>
        <button class="btn primar" data-siffra="ok" type="button">OK</button></div>`;
  }
  app.innerHTML = `<div class="spelyta">
    <div class="spelhuvud"><span>${start} · ${legInfo(s) || 'dubbel ut'}</span>${huvudKnappar(fraga || egetSenast(s, r))}</div>
    <div class="tavla">${kort}</div>
    <p class="tur-text">${N(s, tur)} kastar – ${k} kvar</p>
    ${panel}
    <p class="msg" id="msg">${esc(meddelande)}</p>
    
  </div>`;
  meddelande = '';
  kopplaAvbryt();

  const registrera = (poang, pilar, dubbel, ut) => {
    const mina = r.filter((x) => x.spelare_id === tur);
    r.push({ spelare_id: tur, nr: mina.length + 1, poang, pilar, pilar_dubbel: dubbel, checkout: ut });
    inmatning = ''; fraga = null;
    if (ut) legSlut(s, tur);
    pagaende(s); rita();
  };
  const ok = () => {
    if (!inmatning) return;
    const poang = Number(inmatning), res = besok(k, poang);
    if (res.fel) { meddelande = res.fel; inmatning = ''; return rita(); }
    if (fragaDubbel(k, res) && val('dubbelfraga')) { fraga = { poang, res, kvar: k, steg: res.ut ? 'ut' : 'dubbel', pilar: 3 }; return rita(); }
    if (res.ut) { fraga = { poang, res, kvar: k, steg: 'ut', pilar: 3, utanDubbel: true }; return rita(); }   // pilarna räknas i snittet
    registrera(res.bust ? 0 : poang, 3, 0, false);
  };
  const siffra = (v) => {
    if (v === 'ok') return ok();
    if (v === 'radera') inmatning = inmatning.slice(0, -1);
    else if (inmatning.length < 3) inmatning = (inmatning + v).replace(/^0(?=\d)/, '');
    rita();
  };
  app.querySelectorAll('[data-siffra]').forEach((b) => b.onclick = () => siffra(b.dataset.siffra));
  app.querySelectorAll('[data-ut]').forEach((b) => b.onclick = () => {
    fraga.pilar = Number(b.dataset.ut);
    if (fraga.utanDubbel) return registrera(fraga.poang, fraga.pilar, 1, true);
    fraga.steg = 'dubbel'; rita();
  });
  app.querySelectorAll('[data-dubbel]').forEach((b) => b.onclick = () => {
    const d = Number(b.dataset.dubbel);
    registrera(fraga.res.bust ? 0 : fraga.poang, fraga.pilar, d, fraga.res.ut);
  });
  app.querySelector('#angra').onclick = () => { if (fraga) fraga = null; else { r.pop(); } inmatning = ''; pagaende(s); rita(); };
  tangent = vantar !== null ? null : fraga ? (e) => {
    const n = Number(e.key);
    const b = app.querySelector(`[data-${fraga.steg === 'ut' ? 'ut' : 'dubbel'}="${n}"]`);
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
    if (e.key === 'Escape') { fraga = null; rita(); }
  } : (e) => {
    if (/^\d$/.test(e.key)) { e.preventDefault(); siffra(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); siffra('radera'); }
    else if (e.key === 'Enter') { e.preventDefault(); siffra('ok'); }
  };
}

// ------------------------------------------------------------ Cricket
function cricketVy(s) {
  tangent = null;
  const ord = ordning(s), p = s.leg.pilar;
  const { lage, vinnare } = cricketLage(ord, p);
  const tur = ord[Math.floor(p.length / 3) % ord.length];
  const iRundan = p.length % 3;
  const rundaPilar = p.slice(p.length - iRundan);
  const mpr = (id) => { const mina = p.filter((x) => x.spelare_id === id); return mina.length ? lage.get(id).allaMarks / Math.ceil(mina.length / 3) : null; };

  const tabell = `<table class="cricket"><tr><th></th>${ord.map((id) => `<th class="${id === tur && !s.klar ? 'tur' : ''}">${N(s, id)}${flerLeg(s) ? ` <span class="legs">${s.vunna[id]}</span>` : ''}</th>`).join('')}</tr>
    ${CRICKET.map((n) => `<tr><th>${n === 25 ? 'Bull' : n}</th>${ord.map((id) => `<td class="m${Math.min(3, lage.get(id).marks[n])}"><span class="marks">${marksText(lage.get(id).marks[n])}</span></td>`).join('')}</tr>`).join('')}
    ${ord.length > 1 ? `<tr class="poang"><th>Poäng</th>${ord.map((id) => `<td>${lage.get(id).poang}</td>`).join('')}</tr>` : ''}
    <tr><th>MPR</th>${ord.map((id) => `<td>${fmt(mpr(id), 2)}</td>`).join('')}</tr></table>`;

  if (s.klar) {
    app.innerHTML = `<div class="card"><h1>${ord.length > 1 ? `${N(s, s.klar.vinnare)} vann ${vannText(s)}!` : 'Alla stängda!'}</h1>
      ${stallning(s)}${tabell}${slutKnappar(s, 'Ångra sista pilen', egetSenast(s, p))}</div>`;
    return kopplaSlut(s, (x) => x.leg.pilar.pop());
  }

  app.innerHTML = `<div class="spelyta">
    <div class="spelhuvud"><span>Cricket${legInfo(s) ? ` · ${legInfo(s)}` : ''}</span>${huvudKnappar(egetSenast(s, p))}</div>
    ${tabell}
    <p class="tur-text">${N(s, tur)} – pil ${iRundan + 1}<span class="rundpilar">${[0, 1, 2].map((i) => `<span class="pil">${rundaPilar[i] ? segText(rundaPilar[i].segment) : '·'}</span>`).join('')}</span></p>
    ${meddelande ? `<p class="msg">${esc(meddelande)}</p>` : ''}
    ${vantarPa(s, tur) !== null ? vantaPanel(s, tur) : `<div class="knappar cricketknappar">${CRICKET.map((n) => (n === 25
      ? `<button class="btn" data-seg="S25" type="button">25</button><button class="btn" data-seg="D25" type="button">Bull</button><button class="btn miss" data-seg="M" type="button">Miss</button>`
      : ['S', 'D', 'T'].map((m) => `<button class="btn${m === 'T' ? ' trippel' : m === 'D' ? ' dubbel' : ''}" data-seg="${m}${n}" type="button">${m === 'S' ? n : `${m}${n}`}</button>`).join(''))).join('')}
</div>`}
    
  </div>`;
  meddelande = '';
  kopplaAvbryt();
  app.querySelectorAll('[data-seg]').forEach((b) => b.onclick = () => {
    const mina = p.filter((x) => x.spelare_id === tur).length;
    p.push({ spelare_id: tur, runda: Math.floor(mina / 3) + 1, nr: (mina % 3) + 1, mal: null, segment: b.dataset.seg });
    const v = cricketLage(ord, p).vinnare;
    if (v !== null) legSlut(s, v);
    pagaende(s); rita();
  });
  app.querySelector('#angra').onclick = () => { p.pop(); pagaende(s); rita(); };
  if (vinnare !== null && !s.klar) { legSlut(s, vinnare); pagaende(s); rita(); }
}

// ------------------------------------------------------------ Övningar (en rad per pil)
export function ovningLage(s) {
  const pl = plan(s.typ, s.inst), ord = s.spelare;
  const per = new Map(ord.map((id) => {
    const mina = s.leg.pilar.filter((x) => x.spelare_id === id);
    let k = mina.length, r = 0;
    while (r < pl.length && k >= pl[r].length) { k -= pl[r].length; r++; }
    const summa = ovningSumma(s.typ, mina);
    // färdiga rundor räknas för Bob's 27-slut: bara när rundan är klar (k === 0)
    const klar = r >= pl.length || (k === 0 && r > 0 && ovningSlut(s.typ, summa, s.inst));
    return [id, { mina, runda: r, iRundan: k, summa, klar }];
  }));
  const kvar = ord.filter((id) => !per.get(id).klar);
  const tur = kvar.length ? kvar.reduce((a, id) => (per.get(id).runda < per.get(a).runda ? id : a), kvar[0]) : null;
  return { pl, per, tur };
}

function ovningVy(s) {
  tangent = null;
  const { pl, per, tur } = ovningLage(s);
  const resultatText = (sm) => (s.typ === 'dubbelrunda' ? `${sm.traffar} träff · ${proc(sm.traffar, sm.pilar)}` : `${sm.poang} p · ${proc(sm.traffar, sm.pilar)}`);
  const titel = `${TYPER[s.typ].namn}${s.typ === 'scoring' ? ` – ${malText(s.inst.mal === '25' ? '25' : s.inst.mal)}, ${s.inst.pilar} pilar` : ''}`;

  if (s.klar || tur === null) {
    if (!s.klar) {
      const ord = s.spelare, best = s.typ === 'dubbelrunda' ? (id) => per.get(id).summa.traffar : (id) => per.get(id).summa.poang;
      const topp = Math.max(...ord.map(best));
      s.klar = { ovning: true, vinnare: null };
      sparaLeg(s, ord.map((id, i) => ({ spelare_id: id, ordning: i + 1, vinnare: ord.length > 1 && best(id) === topp, resultat: null })));
      pagaende(s);
    }
    const malTabell = (id) => {
      const m = new Map();
      per.get(id).mina.forEach((x) => { const t = m.get(x.mal) ?? [0, 0]; t[0] += traff(x.mal, x.segment) ? 1 : 0; t[1]++; m.set(x.mal, t); });
      return [...m].map(([mal, [t, n]]) => `<span class="malcell${t ? ' traff' : ''}" title="${t} av ${n}">${esc(malText(mal))}<small>${t}/${n}</small></span>`).join('');
    };
    app.innerHTML = `<div class="card"><h1>${esc(titel)}</h1>
      ${s.spelare.map((id) => `<div class="resultat"><h2>${N(s, id)}: ${resultatText(per.get(id).summa)}</h2>
        ${s.typ === 'scoring' ? `<p class="sdt">${sdtText(per.get(id).summa, s.inst.mal)}</p><p class="muted">${per.get(id).summa.marks} marks på ${per.get(id).summa.pilar} pilar</p>` : `<div class="malrutor">${malTabell(id)}</div>`}</div>`).join('')}
      ${slutKnappar(s, 'Ångra sista pilen')}</div>`;
    return kopplaSlut(s, (x) => x.leg.pilar.pop());
  }

  const mig = per.get(tur), mal = pl[mig.runda][mig.iRundan];
  const rundaPilar = mig.mina.slice(mig.mina.length - mig.iRundan);
  app.innerHTML = `<div class="spelyta">
    <div class="spelhuvud"><span>${esc(titel)}</span>${huvudKnappar(s.leg.pilar.length)}</div>
    ${s.spelare.length > 1 ? `<div class="tavla">${s.spelare.map((id) => `<div class="spelarkort liten${id === tur ? ' tur' : ''}"><div class="namn">${N(s, id)}</div><div class="liten">${resultatText(per.get(id).summa)}</div></div>`).join('')}</div>` : ''}
    <div class="malvy">
      <div class="liten muted">Runda ${mig.runda + 1} av ${pl.length}${s.spelare.length > 1 ? ` · ${N(s, tur)}` : ''}</div>
      <div class="mal">${esc(malText(mal))}</div>
      <div class="summa">${s.typ === 'dubbelrunda' ? `${mig.summa.traffar} träffar` : `${mig.summa.poang} poäng`} · ${proc(mig.summa.traffar, mig.summa.pilar)}</div>
      ${s.typ === 'scoring' ? `<div class="sdt">${sdtText(mig.summa, s.inst.mal, true)}</div>` : ''}
    </div>
    <div class="pilrad">${pl[mig.runda].map((m, i) => `<span class="pil${rundaPilar[i] && traff(rundaPilar[i].mal, rundaPilar[i].segment) ? ' traff' : ''}">${rundaPilar[i] ? segText(rundaPilar[i].segment) : (m !== mal || i > mig.iRundan ? esc(malText(m)) : '')}</span>`).join('')}</div>
    <div class="knappar ${knappar(mal).length === 2 ? 'tva' : knappar(mal).length === 3 ? 'tre' : 'fyra'}">${knappar(mal).map((k) =>
      `<button class="btn stor${k.seg === 'M' ? ' miss' : ' traffknapp'}" data-seg="${k.seg}" type="button">${k.text}</button>`).join('')}</div>
    
  </div>`;
  kopplaAvbryt();
  app.querySelectorAll('[data-seg]').forEach((b) => b.onclick = () => {
    s.leg.pilar.push({ spelare_id: tur, runda: mig.runda + 1, nr: mig.iRundan + 1, mal, segment: b.dataset.seg });
    pagaende(s); rita();
  });
  app.querySelector('#angra').onclick = () => { s.leg.pilar.pop(); pagaende(s); rita(); };
}

// ------------------------------------------------------------ Tre i varje (en rad i pil per pil)
const treNamn = (n) => (n === 25 ? 'Bull' : String(n));
export function treSpelLage(s) {
  const per = new Map(s.spelare.map((id) => {
    const mina = s.leg.pilar.filter((x) => x.spelare_id === id);
    return [id, { mina, lage: treLage(mina) }];
  }));
  // Tre pilar var i tur och ordning; den som är klar hoppas över
  const kvar = s.spelare.filter((id) => !per.get(id).lage.klar);
  const tur = kvar.length ? kvar.reduce((a, id) => (Math.floor(per.get(id).mina.length / 3) < Math.floor(per.get(a).mina.length / 3) ? id : a), kvar[0]) : null;
  return { per, tur };
}
// Pilar per nummer (för slutskärmen)
const trePerNummer = (mina) => {
  const ut = TRE_MAL.map(() => 0);
  mina.forEach((p, i) => { const l = treLage(mina.slice(0, i)); if (!l.klar) ut[l.index]++; });
  return ut;
};

function treVy(s) {
  const { per, tur } = treSpelLage(s);
  const resultatText = (l) => `${l.pilar} pilar${l.feta ? ` · fet ${l.feta}` : ''}`;

  if (s.klar || tur === null) {
    tangent = null;
    if (!s.klar) {
      const bast = Math.min(...s.spelare.map((id) => per.get(id).lage.pilar));
      s.klar = { ovning: true, vinnare: null };
      sparaLeg(s, s.spelare.map((id, i) => ({ spelare_id: id, ordning: i + 1, vinnare: s.spelare.length > 1 && per.get(id).lage.pilar === bast, resultat: null })));
      pagaende(s);
    }
    const rutor = (id) => trePerNummer(per.get(id).mina).map((n, i) => `<span class="malcell${n <= 3 ? ' traff' : ''}" title="${n} pilar">${treNamn(TRE_MAL[i])}<small>${n}</small></span>`).join('');
    app.innerHTML = `<div class="card"><h1>Tre i varje</h1>
      ${s.spelare.map((id) => `<div class="resultat"><h2>${N(s, id)}: ${resultatText(per.get(id).lage)}</h2>
        <p class="muted">Pilar per nummer</p><div class="malrutor">${rutor(id)}</div></div>`).join('')}
      ${slutKnappar(s, 'Ångra sista pilen')}</div>`;
    return kopplaSlut(s, (x) => x.leg.pilar.pop());
  }

  const mig = per.get(tur), l = mig.lage, mal = l.mal;
  const iRundan = mig.mina.length % 3, rundaPilar = mig.mina.slice(mig.mina.length - iRundan);
  const segs = mal === 25 ? [['S25', '25'], ['D25', 'Bull']] : [[`S${mal}`, 'Enkel'], [`D${mal}`, 'Dubbel'], [`T${mal}`, 'Trippel']];
  const utfallText = (seg) => { const u = treUtfall(l.traffar, seg);
    return u === 'klar' ? (l.index + 1 < TRE_MAL.length ? `klar → ${treNamn(TRE_MAL[l.index + 1])}` : 'klar!') : u === 'fet' ? 'fet – om' : `${u} av 3`; };
  app.innerHTML = `<div class="spelyta">
    <div class="spelhuvud"><span>Tre i varje</span>${huvudKnappar(egetSenast(s, s.leg.pilar))}</div>
    ${s.spelare.length > 1 ? `<div class="tavla">${s.spelare.map((id) => { const x = per.get(id).lage;
      return `<div class="spelarkort liten${id === tur ? ' tur' : ''}"><div class="namn">${N(s, id)}</div><div class="liten">${x.klar ? 'klar' : treNamn(x.mal)} · ${x.pilar} pilar</div></div>`; }).join('')}</div>` : ''}
    <div class="malvy">
      <div class="liten muted">Nummer ${l.index + 1} av ${TRE_MAL.length}${s.spelare.length > 1 ? ` · ${N(s, tur)}` : ''}</div>
      <div class="mal">${treNamn(mal)}</div>
      <div class="treprickar" aria-label="${l.traffar} av 3 träffar">${[0, 1, 2].map((i) => `<span class="${i < l.traffar ? 'full' : ''}"></span>`).join('')}</div>
      <div class="summa">${l.pilar} pilar${l.feta ? ` · fet ${l.feta}` : ''}</div>
    </div>
    <div class="pilrad">${[0, 1, 2].map((i) => `<span class="pil${rundaPilar[i] && rundaPilar[i].segment !== 'M' && nummer(rundaPilar[i].segment) === Number(rundaPilar[i].mal) ? ' traff' : ''}">${rundaPilar[i] ? segText(rundaPilar[i].segment) : ''}</span>`).join('')}</div>
    <div class="knappar fyra treknappar">${segs.map(([seg, text]) => { const u = treUtfall(l.traffar, seg);
      return `<button class="btn stor traffknapp${u === 'fet' ? ' fet' : u === 'klar' ? ' klar' : ''}" data-seg="${seg}" type="button"><span>${text}</span><small>${utfallText(seg)}</small></button>`; }).join('')}
      <button class="btn stor miss" data-seg="M" type="button"><span>Miss</span></button></div>
  </div>`;
  kopplaAvbryt();
  app.querySelectorAll('[data-seg]').forEach((b) => b.onclick = () => {
    const n = mig.mina.length;
    s.leg.pilar.push({ spelare_id: tur, runda: Math.floor(n / 3) + 1, nr: (n % 3) + 1, mal: String(mal), segment: b.dataset.seg });
    pagaende(s); rita();
  });
  app.querySelector('#angra').onclick = () => { s.leg.pilar.pop(); pagaende(s); rita(); };
  // Tangentbord: 1 enkel, 2 dubbel, 3 trippel, 0 miss
  tangent = (e) => {
    const seg = { 1: segs[0]?.[0], 2: segs[1]?.[0], 3: segs[2]?.[0], 0: 'M' }[e.key];
    const b = seg && app.querySelector(`[data-seg="${seg}"]`);
    if (b) { e.preventDefault(); b.click(); }
  };
}

// ------------------------------------------------------------ Catch 40 (en rad i runda per utgång)
export function catchLage(s) {
  const per = new Map(s.spelare.map((id) => {
    const mina = s.leg.rundor.filter((x) => x.spelare_id === id);
    return [id, { mina, summa: catchSumma(mina), klar: mina.length >= CATCH_MAL.length }];
  }));
  const kvar = s.spelare.filter((id) => !per.get(id).klar);
  const tur = kvar.length ? kvar.reduce((a, id) => (per.get(id).mina.length < per.get(a).mina.length ? id : a), kvar[0]) : null;
  return { per, tur };
}

function catchVy(s) {
  const { per, tur } = catchLage(s);
  const resultatText = (sm) => `${sm.poang} p · ${sm.utgangar}/${sm.rundor} ut`;

  if (s.klar || tur === null) {
    tangent = null;
    if (!s.klar) {
      const topp = Math.max(...s.spelare.map((id) => per.get(id).summa.poang));
      s.klar = { ovning: true, vinnare: null };
      sparaLeg(s, s.spelare.map((id, i) => ({ spelare_id: id, ordning: i + 1, vinnare: s.spelare.length > 1 && per.get(id).summa.poang === topp, resultat: null })));
      pagaende(s);
    }
    const rutor = (id) => per.get(id).mina.map((x) => `<span class="malcell${x.checkout ? ' traff' : ''}" title="${x.checkout ? `ut på ${x.pilar} pilar` : 'inte ut'}">${CATCH_MAL[x.nr - 1]}<small>${catchPoang(x.pilar, x.checkout)} p</small></span>`).join('');
    app.innerHTML = `<div class="card"><h1>Catch 40</h1>
      ${s.spelare.map((id) => { const sm = per.get(id).summa;
        return `<div class="resultat"><h2>${N(s, id)}: ${resultatText(sm)}</h2>
        <p class="muted">${sm.utgangar ? `${fmt(sm.pilarUt / sm.utgangar, 1)} pilar per utgång` : 'Ingen utgång'} · ${sm.pilar} pilar</p>
        <div class="malrutor">${rutor(id)}</div></div>`; }).join('')}
      ${slutKnappar(s, 'Ångra sista utgången')}</div>`;
    return kopplaSlut(s, (x) => x.leg.rundor.pop());
  }

  const mig = per.get(tur), nr = mig.mina.length + 1, mal = CATCH_MAL[nr - 1];
  const forslag = val('forslag') ? utgang(mal) : null;
  const knapp = (n) => (n
    ? `<button class="btn stor traffknapp" data-catch="${n}" type="button"${utgang(mal, Math.min(n, 3)) ? '' : ' disabled'}><span>${n}</span><small>pilar · ${catchPoang(n, true)} p</small></button>`
    : '<button class="btn stor miss" data-catch="0" type="button"><span class="inteut">Inte ut</span><small>0 p</small></button>');
  app.innerHTML = `<div class="spelyta">
    <div class="spelhuvud"><span>Catch 40</span>${huvudKnappar(s.leg.rundor.length)}</div>
    ${s.spelare.length > 1 ? `<div class="tavla">${s.spelare.map((id) => `<div class="spelarkort liten${id === tur ? ' tur' : ''}"><div class="namn">${N(s, id)}</div><div class="liten">${resultatText(per.get(id).summa)}</div></div>`).join('')}</div>` : ''}
    <div class="malvy">
      <div class="liten muted">Utgång ${nr} av ${CATCH_MAL.length}${s.spelare.length > 1 ? ` · ${N(s, tur)}` : ''}</div>
      <div class="mal">${mal}</div>
      <div class="summa">${mig.summa.poang} poäng · ${mig.summa.utgangar} ut</div>
      ${forslag ? `<div class="forslag">${forslag.map(segText).join(' ')}</div>` : ''}
    </div>
    <p class="tur-text">Hur många pilar gick åt?</p>
    <div class="knappar tre catchknappar">${[2, 3, 4, 5, 6, 0].map(knapp).join('')}</div>
  </div>`;
  kopplaAvbryt();
  const registrera = (n) => {
    s.leg.rundor.push({ spelare_id: tur, nr, poang: n ? mal : 0, pilar: n || 6, pilar_dubbel: 0, checkout: n > 0 });
    pagaende(s); rita();
  };
  app.querySelectorAll('[data-catch]').forEach((b) => b.onclick = () => registrera(Number(b.dataset.catch)));
  app.querySelector('#angra').onclick = () => { s.leg.rundor.pop(); pagaende(s); rita(); };
  tangent = (e) => {
    const b = app.querySelector(`[data-catch="${e.key}"]`);
    if (b && !b.disabled) { e.preventDefault(); b.click(); }
  };
}
