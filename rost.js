// Röst (prov, v0.13): tolka det man säger till kast, och en provsida (#/rostprov) för att se om webbläsarens
// taligenkänning fungerar på iPaden – i Safari och från hemskärmen (Henrik 2026-12-21).
import { esc } from './lib.js?v=0.14.0';

// ---------- tolka (testas i tests/logik.html) ----------
// Ordförrådet: de ord man väntas säga, med varianter och vanliga felhörningar från taligenkänningen.
// Hör iPaden något annat ofta (syns i loggen på provsidan) – lägg till det här.
// Talord upp till 180. Sammansatta ord delas upp bit för bit: "hundraåttio" = hundra + åttio.
const ORD = {
  noll: 0, en: 1, ett: 1, etta: 1, ettan: 1, två: 2, tvåa: 2, tvåan: 2, tre: 3, trea: 3, trean: 3, fyra: 4, fyran: 4, fem: 5, femma: 5, femman: 5,
  sex: 6, sexa: 6, sexan: 6, sju: 7, sjua: 7, sjuan: 7, åtta: 8, åttan: 8, nio: 9, nie: 9, nia: 9, nian: 9, tio: 10, tie: 10, tia: 10, tian: 10,
  elva: 11, elvan: 11, tolv: 12, tolvan: 12, tretton: 13, trettonde: 13, fjorton: 14, fjortonde: 14, femton: 15, femtonde: 15,
  sexton: 16, sextonde: 16, sjutton: 17, sjuttonde: 17, arton: 18, artonde: 18, aderton: 18, nitton: 19, nittonde: 19,
  tjugo: 20, tjugu: 20, tjuge: 20, tjogo: 20, tjugan: 20, tjugonde: 20,
  trettio: 30, tretti: 30, trätti: 30, fyrtio: 40, fyrti: 40, förti: 40, femtio: 50, femti: 50, sextio: 60, sexti: 60,
  sjuttio: 70, sjutti: 70, åttio: 80, åtti: 80, nittio: 90, nitti: 90, hundra: 100,
};
const BITAR = Object.keys(ORD).sort((a, b) => b.length - a.length);
// "hundraåttio" → 180, "tjugofem" → 25, "etthundra" → 100. null om ordet inte är ett tal.
export function talord(ord) {
  if (/^\d+$/.test(ord)) return Number(ord);
  let rest = ord, summa = 0, nu = 0, delar = 0;
  while (rest) {
    const bit = BITAR.find((b) => rest.startsWith(b));
    if (!bit) return null;
    const v = ORD[bit];
    if (v === 100) { summa += (nu || 1) * 100; nu = 0; } else nu += v;
    rest = rest.slice(bit.length); delar++;
  }
  return delar ? summa + nu : null;
}

const MULT = {
  trippel: 3, tripel: 3, trippeln: 3, trippla: 3, trippelt: 3, tripp: 3, trip: 3, triple: 3, tripple: 3,
  dubbel: 2, dubbeln: 2, dubbla: 2, dubbelt: 2, dobbel: 2, dubble: 2, double: 2,
  enkel: 1, enkeln: 1, enkelt: 1, singel: 1, singeln: 1, single: 1,
};
const BULLORD = ['bull', 'bulls', 'bullen', 'bullseye', 'bullseyen', 'boll', 'bollen', 'böll', 'bul', 'bulle'];
const MISSORD = ['miss', 'missen', 'mis', 'mist', 'missade', 'bom', 'nolla', 'utanför'];
const ANGRAORD = ['ångra', 'ångrar', 'ångre', 'backa', 'tillbaka', 'fel'];
const UTFYLLNAD = new Set(['och', 'sen', 'sedan', 'så', 'en', 'ett', 'på', 'i', 'eye', 'ai', 'öh', 'eh', 'ja', 'nej']);
const KANDA = [...Object.keys(ORD), ...Object.keys(MULT), ...BULLORD, ...MISSORD, ...ANGRAORD];

// Avstånd mellan två ord (antal bokstäver som skiljer)
function avstand(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let fore = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, fore + (a[i - 1] === b[j - 1] ? 0 : 1)); fore = t; }
  }
  return d[b.length];
}
// Okänt ord → närmaste kända ord om det bara skiljer en bokstav (två för långa ord). Korta ord rättas inte (för lätt att gissa fel).
export function ratta(w) {
  if (w.length < 5 || talord(w) !== null) return w;
  const max = w.length >= 8 ? 2 : 1;
  let bast = null, bastD = max + 1, lika = false;
  for (const k of KANDA) {
    if (Math.abs(k.length - w.length) > max) continue;
    const d = avstand(w, k);
    if (d < bastD) { bast = k; bastD = d; lika = false; } else if (d === bastD && ORD[k] !== ORD[bast] && MULT[k] !== MULT[bast]) lika = true;
  }
  return bast && !lika ? bast : w;
}

// Text från taligenkänningen → lista av {seg: 'T20'|'D16'|'S5'|'S25'|'D25'|'M'} eller {tal: 180} eller {kommando: 'angra'}.
// Ett tal utan trippel/dubbel/enkel som kan vara ett segment blir enkel (S5); större tal blir {tal} (summa i X01).
// ut.okanda = antal ord som inte gick att förstå (för att välja bland igenkänningens gissningar).
// ut.rest = 'trippel'/'dubbel'/'enkel' som sades sist utan nummer (numret kan komma i nästa yttrande), annars null.
export function tolka(text) {
  const ut = [];
  ut.okanda = 0;
  const ord = String(text).toLowerCase()
    .replace(/[.,!?;:"”]/g, ' ').replace(/-/g, '')
    .replace(/(trippel|tripel|dubbel|enkel|singel)(?=\S)/g, '$1 ')   // "trippeltjugo" → "trippel tjugo"
    .split(/\s+/).filter(Boolean).map(ratta);
  let mult = null;
  for (let i = 0; i < ord.length; i++) {
    const w = ord[i];
    const kort = w.match(/^([tds])(\d{1,2})$/);   // igenkänningen skriver ibland "T20"
    if (kort) { const n = Number(kort[2]); if ((n >= 1 && n <= 20) || n === 25) ut.push({ seg: `${kort[1].toUpperCase()}${n}` }); mult = null; continue; }
    if (MULT[w]) { mult = MULT[w]; continue; }
    if (BULLORD.includes(w)) { ut.push({ seg: mult === 1 ? 'S25' : 'D25' }); mult = null; continue; }
    if (MISSORD.includes(w)) { ut.push({ seg: 'M' }); mult = null; continue; }
    if (ANGRAORD.includes(w)) { ut.push({ kommando: 'angra' }); mult = null; continue; }
    if (!mult && (w === 'en' || w === 'ett') && MULT[ord[i + 1]]) continue;   // "en trippel tjugo" – artikel, inte talet 1
    let n = talord(w);
    if (n === null) { if (!UTFYLLNAD.has(w)) ut.okanda++; continue; }   // "och", "sen" … hoppas över
    // "tjugo fem" i två ord
    const nasta = ord[i + 1] !== undefined ? talord(ord[i + 1]) : null;
    if (n % 10 === 0 && n >= 20 && n < 100 && nasta !== null && nasta >= 1 && nasta <= 9 && !(mult && n === 20)) { n += nasta; i++; }
    if (mult) {
      if (n >= 1 && n <= 20) ut.push({ seg: `${{ 1: 'S', 2: 'D', 3: 'T' }[mult]}${n}` });
      else if (n === 25 && mult < 3) ut.push({ seg: mult === 2 ? 'D25' : 'S25' });
      else if (n === 50) ut.push({ seg: 'D25' });
      else ut.okanda++;
    } else if ((n >= 1 && n <= 20) || n === 25) ut.push({ seg: `S${n}` });
    else if (n === 50) ut.push({ seg: 'D25' });
    else ut.push({ tal: n });
    mult = null;
  }
  ut.rest = { 1: 'enkel', 2: 'dubbel', 3: 'trippel' }[mult] ?? null;
  return ut;
}
// Bland igenkänningens gissningar: den som ger flest kast och minst okänt (vid lika: den igenkänningen tror mest på, alltså först)
export function bastaGissning(gissningar) {
  let bast = null, bastP = -Infinity;
  gissningar.forEach((text, i) => {
    const t = tolka(text), p = t.length * 2 - t.okanda * 3 - i * 0.1;
    if (p > bastP) { bast = { text, tolkat: t, index: i }; bastP = p; }
  });
  return bast;
}
// Orden som grammatik till igenkänningen
const ORDFORRAD = [...new Set(['trippel', 'dubbel', 'enkel', 'bull', 'miss', 'ångra', 'tjugofem', 'hundra', ...Object.keys(ORD)])];
export const visaTolkat = (x) => (x.kommando ? 'Ångra' : x.tal !== undefined ? `${x.tal}` : x.seg === 'M' ? 'Miss' : x.seg === 'D25' ? 'Bull' : x.seg === 'S25' ? '25' : x.seg);

// ---------- provsidan ----------
const Igenkanning = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
let igenkanning = null;

export function renderRostprov(el) {
  const fristaende = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const logg = [];
  el.innerHTML = `<div class="card rostprov">
    <p class="tillbaka">← <a class="lank" href="#/jag">Min sida</a></p>
    <h1>Prova röst</h1>
    <p class="forklaring">Tryck på mikrofonen och säg några kast, t.ex. <i>trippel tjugo, dubbel sexton, miss</i>, <i>bull</i> eller en summa som <i>hundraåttio</i>. Inget sparas – det här är bara ett prov.</p>
    <p class="rostlage">${Igenkanning ? '✓ Webbläsaren har taligenkänning' : '✗ Webbläsaren saknar taligenkänning'} · ${fristaende ? 'öppnad från hemskärmen' : 'öppnad i webbläsaren'}</p>
    <label class="vaxel"><input type="checkbox" id="hela"><span><b>Lyssna hela tiden</b><small>Annars lyssnar den tills du tystnar.</small></span></label>
    <button class="btn primar stor mikrofon" id="mik" type="button"${Igenkanning ? '' : ' disabled'}>🎤 Tryck och prata</button>
    <p class="rosthort" id="hort"></p>
    <div class="rosttolkat" id="tolkat"></div>
    <details class="ordforrad"><summary>Ord som förstås</summary>
      <p class="forklaring"><b>Trippel</b>, <b>dubbel</b> eller <b>enkel</b> och ett nummer 1–20 (<i>trippel tjugo</i>, <i>dubbel sexton</i>, <i>T20</i>).
      <b>Bull</b> (50), <b>tjugofem</b> eller <i>enkel bull</i> (25), <b>miss</b>, <b>ångra</b>. Ett nummer utan trippel/dubbel är en enkel.
      En summa som <i>hundraåttio</i> eller <i>sextio</i> visas som ett tal (för X01). Ord som <i>och</i> och <i>sen</i> hoppas över, och ett ord
      som ligger en bokstav fel rättas till närmaste kända ord.</p></details>
    <h2>Logg</h2>
    <div class="rostlogg" id="logg"><p class="muted">Inget än.</p></div>
  </div>`;
  const $ = (s) => el.querySelector(s);
  const knapp = $('#mik'), hort = $('#hort'), tolkat = $('#tolkat');
  const skriv = (rad) => {
    logg.unshift(`${new Date().toLocaleTimeString('sv-SE')} ${rad}`);
    $('#logg').innerHTML = logg.slice(0, 30).map((r) => `<p>${esc(r)}</p>`).join('');
  };
  // gissningar = igenkänningens förslag (bäst först); appen väljer det som går bäst att tolka som kast
  const visa = (gissningar, slut) => {
    const b = bastaGissning(gissningar);
    if (!b) return;
    hort.textContent = b.text ? `”${b.text}”` : '';
    tolkat.innerHTML = b.tolkat.map((x) => `<span class="pil${x.seg && x.seg !== 'M' ? ' traff' : ''}">${esc(visaTolkat(x))}</span>`).join('');
    if (slut && b.text) {
      skriv(`hörde ”${b.text}”${b.index ? ` (gissning ${b.index + 1})` : ''} → ${b.tolkat.length ? b.tolkat.map(visaTolkat).join(' · ') : 'inget kast'}`);
      if (gissningar.length > 1) skriv(`  alla gissningar: ${gissningar.map((g) => `”${g}”`).join(', ')}`);
    }
  };
  if (!Igenkanning) { skriv('Ingen taligenkänning i den här webbläsaren.'); return; }

  const stoppa = () => { try { igenkanning?.stop(); } catch { /* redan stoppad */ } };
  knapp.onclick = () => {
    if (igenkanning) { stoppa(); return; }
    const r = new Igenkanning();
    r.lang = 'sv-SE';
    r.interimResults = true;
    r.continuous = $('#hela').checked;
    r.maxAlternatives = 5;
    // Ordförrådet som grammatik där webbläsaren tar emot en (Chrome; Safari saknar det) – skadar inte annars
    const Grammatik = globalThis.SpeechGrammarList ?? globalThis.webkitSpeechGrammarList;
    if (Grammatik) { try { const g = new Grammatik(); g.addFromString(`#JSGF V1.0; grammar dart; public <ord> = ${ORDFORRAD.join(' | ')} ;`, 1); r.grammars = g; } catch { /* stöds inte */ } }
    let sista = '';
    r.onstart = () => { knapp.textContent = '⏹ Lyssnar … tryck för att sluta'; knapp.classList.add('lyssnar'); skriv(`lyssnar (${r.continuous ? 'hela tiden' : 'tills tystnad'})`); };
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const gissningar = [...e.results[i]].map((a) => a.transcript.trim()).filter(Boolean);
        const text = gissningar[0] ?? '';
        visa(gissningar, e.results[i].isFinal);
        if (e.results[i].isFinal) sista = text;
      }
    };
    r.onerror = (e) => skriv(`fel: ${e.error}${{ 'not-allowed': ' – mikrofonen är inte tillåten', 'service-not-allowed': ' – taligenkänningen är avstängd här', 'no-speech': ' – hörde inget', network: ' – kräver nät', 'audio-capture': ' – ingen mikrofon' }[e.error] ?? ''}`);
    r.onend = () => { igenkanning = null; knapp.textContent = '🎤 Tryck och prata'; knapp.classList.remove('lyssnar'); skriv(`slutade lyssna${sista ? '' : ' (inget hört)'}`); };
    igenkanning = r;
    try { r.start(); } catch (e) { igenkanning = null; skriv(`kunde inte starta: ${e.message}`); }
  };
  // Sluta lyssna när man lämnar sidan
  window.addEventListener('hashchange', stoppa, { once: true });
}

// ---------- i spelet (v0.14: lyssnar hela omgången) ----------
// Ett tryck på mikrofonen startar ett pass som pågår tills spelet är slut, man lämnar spelvyn eller trycker igen.
// Chrome från 159 håller en session öppen över pauser och skickar varje yttrande för sig. Äldre Chrome på Android
// märker även halva gissningar som färdiga i det läget, och Safari är osäker – där startas en ny session efter varje yttrande.
export const harRost = !!Igenkanning;
const OPPEN_SESSION = Number(navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] ?? 0) >= 159;
const STOPPFEL = { 'not-allowed': 'Mikrofonen är inte tillåten', 'service-not-allowed': 'Taligenkänningen är avstängd', 'audio-capture': 'Ingen mikrofon', 'language-not-supported': 'Svenska stöds inte här' };
const MAX_MISSLYCKADE = 6;   // så många sessioner i rad som dör direkt innan vi ger upp
const REST_MS = 4000;        // "trippel" … paus … "tjugo" hör ihop om det kommer inom den tiden

// Mikrofonen hör också prat runt tavlan. Bara yttranden där varje ord går att förstå räknas, och bara
// "ångra"/"backa" tar bort en pil ("fel" och "tillbaka" sägs för ofta i vanligt prat).
export const arKast = (b) => b.tolkat.length > 0 && b.tolkat.okanda === 0
  && b.tolkat.some((x) => x.seg || x.kommando)
  && (!b.tolkat.some((x) => x.kommando) || /ångr|backa/i.test(b.text));

let pass = null;   // { cb, r, timer, paus, misslyckade, rest, restTid }
export const lyssnar = () => !!pass;

// Skärmen får inte släckas medan man bara pratar med appen
let vakenlas = null;
async function hallVaken() {
  if (vakenlas || !navigator.wakeLock) return;
  try {
    const las = await navigator.wakeLock.request('screen');
    if (!pass) { las.release(); return; }
    vakenlas = las;
    las.addEventListener('release', () => { if (vakenlas === las) vakenlas = null; });
  } catch { /* stöds inte eller nekas – rösten fungerar ändå */ }
}

function stangSession(p) {
  clearTimeout(p.timer);
  const { r } = p;
  p.r = null; p.rest = null;
  try { r?.abort(); } catch { /* redan stoppad */ }
}
export function slutaLyssna() {
  const p = pass;
  if (!p) return;
  pass = null;
  stangSession(p);
  vakenlas?.release().catch(() => {}); vakenlas = null;
  p.cb.narAv();
}
// Mellan två leg: mikrofonen vilar men passet lever kvar
export function pausaLyssna(paus) {
  if (!pass || pass.paus === paus) return;
  pass.paus = paus;
  if (paus) stangSession(pass); else startaSession();
}
export function lyssna(cb) {
  if (!Igenkanning || pass) return;
  pass = { cb, r: null, timer: null, paus: false, misslyckade: 0, rest: null, restTid: 0 };
  hallVaken();
  startaSession();
}
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/spel')) slutaLyssna(); });
document.addEventListener('visibilitychange', () => {
  if (!pass) return;
  if (document.hidden) stangSession(pass); else { hallVaken(); startaSession(); }
});

function startaSession() {
  const p = pass;
  if (!p || p.r || p.paus || document.hidden) return;
  clearTimeout(p.timer);
  const r = new Igenkanning(), start = Date.now(), klara = new Set();
  let fel = null, horde = false;
  r.lang = 'sv-SE'; r.interimResults = true; r.continuous = OPPEN_SESSION; r.maxAlternatives = 5;
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (p.r !== r) return;   // stoppad eller pausad, t.ex. av pilen som avslutade spelet
      if (klara.has(i)) continue;
      const rest = p.rest && Date.now() - p.restTid < REST_MS ? `${p.rest} ` : '';
      const gissningar = [...e.results[i]].map((a) => a.transcript.trim()).filter(Boolean).map((t) => rest + t);
      const b = bastaGissning(gissningar);
      if (!b) continue;
      horde = true;
      if (!e.results[i].isFinal) { if (arKast(b)) p.cb.narHor(b); continue; }
      klara.add(i);
      p.rest = b.tolkat.okanda === 0 ? b.tolkat.rest : null; p.restTid = Date.now();
      if (arKast(b)) p.cb.narKlar(b); else p.cb.narPrat(b);
    }
  };
  r.onerror = (e) => { fel = e.error; };
  r.onend = () => {
    if (p.r !== r) return;
    p.r = null;
    if (STOPPFEL[fel]) { slutaLyssna(); p.cb.narFel(STOPPFEL[fel]); return; }
    nasta(horde || fel === 'no-speech' || (fel !== 'network' && Date.now() - start > 2000));
  };
  const nasta = (gickBra) => {
    p.misslyckade = gickBra ? 0 : p.misslyckade + 1;
    if (p.misslyckade >= MAX_MISSLYCKADE) { slutaLyssna(); p.cb.narFel(fel === 'network' ? 'Rösten kräver nät' : 'Rösten stannade – tryck på 🎤 igen'); return; }
    p.timer = setTimeout(startaSession, p.misslyckade ? Math.min(250 * 2 ** p.misslyckade, 4000) : 150);
  };
  p.r = r;
  try { r.start(); } catch { p.r = null; nasta(false); }
}
