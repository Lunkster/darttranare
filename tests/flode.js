// Hela flödet mot attrappen: inloggning, X01 med bust och utgång, ogiltig poäng, Bob's 27, solocricket med ångra,
// offline-kö, historik med ta bort och statistik. Kör: tests/attrapp.html?flode – slutar med "fel: 0".
import { db, KOD, EPOST, klubb, rost } from './attrapp.js?v=0.14.0';
import { ko, minns } from '../lib.js?v=0.14.0';
import { rostMata } from '../spela.js?v=0.14.0';
import { tolka } from '../rost.js?v=0.14.0';

const ut = document.getElementById('testut');
let fel = 0;
const kolla = (namn, ok, extra = '') => { if (!ok) fel++; ut.innerHTML += `<span class="${ok ? 'ok' : 'fel'}">${ok ? 'OK ' : 'FEL'}</span> ${namn} ${extra}\n`; ut.scrollTop = 1e9; };
const vanta = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const text = (s) => $(s)?.textContent ?? '';
async function klick(sel) {
  const el = typeof sel === 'string' ? $(sel) : sel;
  if (!el) { kolla(`hittar ${sel}`, false); return; }
  el.click(); await vanta();
}
const knapp = (t, inom = '#app') => [...document.querySelectorAll(`${inom} button, ${inom} a.btn`)].find((b) => b.textContent.trim() === t);
async function poang(n) { for (const c of String(n)) await klick(`[data-siffra="${c}"]`); await klick('[data-siffra="ok"]'); }
async function ga(hash) { location.hash = hash; await vanta(300); }
window.confirm = () => true;
window.testSvar = () => true;   // appens egen fråga (lib.js fraga) svarar ja i testet

try {
  await vanta(300);
  // Inloggning
  $('#epost').value = EPOST; $('#kod').value = 'fel'; $('#loginform').requestSubmit(); await vanta(200);
  kolla('fel lösenord', text('#loginmsg').includes('Fel e-post eller lösenord'));
  $('#kod').value = KOD; $('#loginform').requestSubmit(); await vanta(400);
  kolla('startsidan hälsar', text('h1') === 'Hej, Anna!' && document.querySelectorAll('.ruta').length === 8, text('h1'));
  await klick('a.ruta[href="#/ny/x01"]'); await vanta(300);
  kolla('snabbstart öppnar X01', text('h1') === 'Spela' && $('[data-typ="x01"]').classList.contains('vald'));
  kolla('inloggad som Anna', text('#inloggad').includes('Anna'), text('#inloggad'));
  kolla('Anna förvald, Bo har konto', knapp('1 Anna') !== undefined && !knapp('Bo')?.textContent.includes('gäst'));

  // Ny spelare
  kolla('gäster dolda tills man trycker Gäst', !$('#nyspelare') && knapp('+ Gäst') !== undefined);
  await klick('#gaster');
  $('#nyspelare input').value = 'Cia'; $('#nyspelare').requestSubmit(); await vanta(300);
  kolla('ny gäst', db.spelare.some((s) => s.namn === 'Cia' && s.anvandare === null) && knapp('2 Cia gäst') !== undefined, [...document.querySelectorAll('[data-spelare]')].map((b) => b.textContent).join('|'));
  await klick(knapp('2 Cia gäst'));   // av igen
  kolla('befintlig gäst syns under Gäst', document.querySelector('#gastval')?.textContent.includes('Cia'));
  await klick('#gaster');
  kolla('gäster dolda igen', !text('#spelarval').includes('Cia') && !$('#gastval'), text('#spelarval'));

  // X01 501, Anna mot Bo
  await klick('[data-typ="x01"]'); await klick('#app [data-inst="start"] [data-v="501"]');
  await klick(knapp('Bo'));
  kolla('två spelare i ordning', knapp('1 Anna') && knapp('2 Bo'));
  await klick('#starta');
  kolla('X01 startat', $('.display') !== null && text('.tur-text').includes('Anna'));
  const ingenScroll = () => document.body.classList.contains('spelar') && document.documentElement.scrollHeight <= innerHeight + 1;
  kolla('X01 fyller skärmen utan scroll', ingenScroll(), `${document.documentElement.scrollHeight}/${innerHeight}`);
  await poang(179);
  kolla('179 avvisas', text('#msg').includes('179'), text('#msg'));
  await poang(100); await poang(60); await poang(180); await poang(26); await poang(180);
  kolla('Anna 41 kvar med förslag', text('.spelarkort.tur .kvar') === '' || text('.spelarkort .kvar') === '41', text('.tavla'));
  kolla('utgångsförslag visas för 41', [...document.querySelectorAll('.forslag')].some((f) => f.textContent.trim() === 'S1 D20' || f.textContent.includes('D20')), text('.tavla'));
  await poang(140);   // Bo
  await poang(45);    // Anna bust
  kolla('bust frågar dubbelpilar', text('.fraga').includes('Bust'));
  await klick('[data-dubbel="1"]');
  await poang(100);   // Bo
  await poang(41);    // Anna utgång
  kolla('utgång frågar pil', text('.fraga').includes('Utgång på 41'));
  kolla('1 pil omöjlig på 41', $('[data-ut="1"]').disabled && !$('[data-ut="2"]').disabled);
  await klick('[data-ut="2"]');
  kolla('dubbel 0 spärrad vid utgång', $('[data-dubbel="0"]').disabled && $('[data-dubbel="3"]').disabled);
  await klick('[data-dubbel="1"]'); await vanta(300);
  kolla('Anna vann', text('h1').includes('Anna vann'));
  const x = db.spel.find((s) => s.typ === 'x01');
  kolla('leget sparat', x && x.rundor.length === 9 && x.spelare.find((s) => s.spelare_id === 1).vinnare, JSON.stringify(x?.rundor.filter((r) => r.spelare_id === 1)));
  const a = x.rundor.filter((r) => r.spelare_id === 1);
  kolla('bust = 0 poäng, 1 dubbelpil', a[3].poang === 0 && a[3].pilar_dubbel === 1 && a[3].pilar === 3);
  kolla('utgång 2 pilar, checkout', a[4].poang === 41 && a[4].pilar === 2 && a[4].checkout && a[4].pilar_dubbel === 1);
  kolla('match_id satt', !!x.match_id);
  await klick(knapp('Ångra sista besöket'));
  kolla('ångra utgång', text('.tur-text').includes('Anna') && text('.tur-text').includes('41'));
  await poang(41); await klick('[data-ut="3"]'); await klick('[data-dubbel="2"]'); await vanta(300);
  const x2 = db.spel.find((s) => s.typ === 'x01');
  kolla('samma leg sparas om (idempotent)', db.spel.filter((s) => s.typ === 'x01').length === 1 && x2.rundor.at(-1).pilar === 3 && x2.rundor.at(-1).pilar_dubbel === 2);
  await klick(knapp('Spara och avsluta')); await vanta(300); await ga('#/ny');

  // Bob's 27 – alla miss tills det tar slut
  await klick(knapp('2 Bo'));   // bara Anna
  await klick('[data-typ="bobs27"]');
  kolla("Bob's 27: fortsätt på minus är förvalt", $('[data-inst="minus"] .vald')?.dataset.v === '1');
  await klick('[data-inst="minus"] [data-v="0"]'); await klick('#starta');
  kolla("Bob's 27 startat", text('.malvy .mal') === 'D1');
  for (let i = 0; i < 15; i++) await klick('[data-seg="M"]');
  await vanta(200);
  const b = db.spel.find((s) => s.typ === 'bobs27');
  kolla("Bob's 27 slut vid minus", b && b.pilar.length === 15 && text('h2').includes('-3 p'), text('h2'));
  kolla('slutskärmen visar att omgången är sparad', text('#sparat').startsWith('✓ Sparat'), text('#sparat'));
  // Ett färdigt spel ligger inte kvar som pågående när man byter sida
  await ga('#/statistik'); await ga('#/ny');
  kolla('färdigt spel stängs när man byter sida', !minns('pagaende') && !$('.pagaende'));
  // Fortsätt på minus: alla miss på D1–D3 ger 27-2-4-6 = 15, sedan -1 på D4 … spelet fortsätter
  await klick('[data-inst="minus"] [data-v="1"]'); await klick('#starta');
  for (let i = 0; i < 15; i++) await klick('[data-seg="M"]');
  kolla("Bob's 27 fortsätter på minus", text('.malvy .mal') === 'D6' && text('.malvy .summa').startsWith('-3 poäng'), `${text('.malvy .mal')} ${text('.malvy .summa')}`);
  await klick('#avbryt'); await vanta(200);

  // Solocricket med ångra
  await ga('#/ny'); await klick('[data-typ="cricket"]'); await klick('#starta');
  for (const s of ['T20', 'T19', 'M', 'M']) await klick(`[data-seg="${s}"]`);
  kolla('cricket fyller skärmen utan scroll', ingenScroll(), `${document.documentElement.scrollHeight}/${innerHeight}`);
  await klick('#angra');
  kolla('ångra pil i cricket', text('.tur-text').includes('pil 1'), text('.tur-text'));
  for (const s of ['T18', 'T17', 'T16', 'T15', 'D25', 'S25']) await klick(`[data-seg="${s}"]`);
  await vanta(200);
  const c = db.spel.find((s) => s.typ === 'cricket');
  kolla('alla stängda', text('h1').includes('Alla stängda') && c?.pilar.length === 9, `${c?.pilar.length} pilar`);
  kolla('cricket-pilar har runda och nr', c.pilar[3].runda === 2 && c.pilar[3].nr === 1);

  // Pilar mot ett mål: singlar, dubblar och tripplar summeras
  await klick(knapp('Spara och avsluta')); await ga('#/ny'); await klick('[data-typ="scoring"]');
  await klick('[data-inst="mal"] [data-v="20"]'); await klick('[data-inst="pilar"] [data-v="30"]'); await klick('#starta');
  for (const seg of ['T20', 'D20', 'S20', 'S20']) await klick(`[data-seg="${seg}"]`);
  kolla('mål: S/D/T under spelet', text('.malvy .sdt') === 'S 2 · D 1 · T 1', text('.malvy .sdt'));
  for (let i = 0; i < 26; i++) await klick('[data-seg="M"]');
  kolla('mål: S/D/T på slutskärmen', text('.resultat .sdt') === '2 singlar · 1 dubblar · 1 tripplar', text('.resultat .sdt'));

  // Catch 40: antal pilar per utgång, 99 går inte på två pilar
  await klick(knapp('Spara och avsluta')); await ga('#/ny'); await klick('[data-typ="catch40"]'); await klick('#starta');
  kolla('Catch 40 startat på 61', text('.malvy .mal') === '61');
  kolla('Catch 40 fyller skärmen utan scroll', ingenScroll(), `${document.documentElement.scrollHeight}/${innerHeight}`);
  await klick('[data-catch="2"]'); await klick('[data-catch="3"]'); await klick('[data-catch="5"]'); await klick('[data-catch="0"]');
  kolla('Catch 40: 3 + 2 + 1 + 0 poäng', text('.malvy .mal') === '65' && text('.malvy .summa').startsWith('6 poäng'), text('.malvy .summa'));
  await klick('#angra');
  kolla('Catch 40: ångra', text('.malvy .mal') === '64');
  for (let i = 0; i < 37; i++) { if (text('.malvy .mal') === '99') kolla('99 går inte på 2 pilar', $('[data-catch="2"]').disabled); await klick('[data-catch="4"]'); }
  await vanta(200);
  const c40 = db.spel.find((s) => s.typ === 'catch40');
  kolla('Catch 40 sparat', c40?.rundor.length === 40 && c40.rundor[0].pilar === 2 && c40.rundor[3].pilar === 4 && c40.rundor[3].checkout && text('h2').includes('43 p · 40/40 ut'), text('h2'));

  // Tre i varje (v0.12): exakt tre träffar per nummer, nästa nummer direkt på nästa pil, över tre = fet
  await klick(knapp('Spara och avsluta')); await ga('#/ny'); await klick('[data-typ="treivarje"]'); await klick('#starta');
  kolla('Tre i varje startat på 1', text('.malvy .mal') === '1' && document.querySelectorAll('.treprickar .full').length === 0);
  kolla('Tre i varje fyller skärmen utan scroll', ingenScroll(), `${document.documentElement.scrollHeight}/${innerHeight}`);
  // Röst (v0.13.1): det som sägs trycks in på knapparna; fel nummer blir miss; högst rundans pilar
  kolla('ingen mikrofon utan tillvalet', !$('#mik'));
  const forreVal = minns('installningar');
  minns('installningar', { ...(forreVal ?? {}), rost: true }); await ga('#/'); await ga('#/spel');
  kolla('mikrofonknapp med tillvalet', !!$('#mik'));
  const rostUt = rostMata(tolka('trippel ett dubbel fem enkel två trippel tre')).join(' ');
  kolla('röst: inmatat', rostUt === 'T1 D5=miss S2', rostUt);
  kolla('röst: på 2 med en träff, fjärde pilen ej inmatad', text('.malvy .mal') === '2' && document.querySelectorAll('.treprickar .full').length === 1 && text('.malvy .summa') === '3 pilar', `${text('.malvy .mal')} ${document.querySelectorAll('.treprickar .full').length} ${text('.malvy .summa')}`);
  kolla('röst: ångra', rostMata(tolka('ångra ångra ångra')).length === 3 && text('.malvy .mal') === '1' && text('.malvy .summa') === '0 pilar', text('.malvy .summa'));
  kolla('röst: mikrofonen ryms utan scroll', ingenScroll());
  // Lyssnar hela omgången (v0.14): ett tryck, flera yttranden och sessioner, prat räknas inte
  const summa = () => text('.malvy .summa');
  await klick('#mik');
  kolla('lyssnar: ett tryck startar', !!rost.aktiv && $('#mik').classList.contains('lyssnar'));
  rost.sag('trippel ett'); await vanta(); rost.sag('enkel två'); await vanta();
  kolla('lyssnar: två yttranden utan nytt tryck', summa() === '2 pilar' && text('.malvy .mal') === '2' && $('#mik').classList.contains('lyssnar'), summa());
  rost.sag('ska vi ta en öl efter fem'); await vanta();
  kolla('lyssnar: prat matas inte in', summa() === '2 pilar' && text('#rostkvitto').includes('räknas inte'), text('#rostkvitto'));
  rost.sag('det var fel'); rost.sag('fel'); await vanta();
  kolla('lyssnar: "fel" ångrar inte', summa() === '2 pilar', summa());
  let starter = rost.starter; rost.slut('no-speech'); await vanta(400);
  kolla('lyssnar: startar om efter tystnad', rost.starter === starter + 1 && !!rost.aktiv && $('#mik').classList.contains('lyssnar'));
  rost.sag('dubbel'); rost.slut(); await vanta(400); rost.sag('två'); await vanta();
  kolla('lyssnar: "dubbel" paus "två" blir D2', summa() === '3 pilar' && text('.malvy .mal') === '3', `${summa()} ${text('.malvy .mal')}`);
  rost.sag('ångra ångra ångra'); await vanta();
  kolla('lyssnar: ångra', summa() === '0 pilar', summa());
  await klick('#mik'); await vanta(400);
  kolla('lyssnar: nytt tryck stänger av', !rost.aktiv && !$('#mik').classList.contains('lyssnar'));
  await klick('#mik'); rost.slut('not-allowed'); await vanta(400);
  kolla('lyssnar: nekad mikrofon stänger av', !rost.aktiv && !$('#mik').classList.contains('lyssnar') && text('#rostkvitto').includes('inte tillåten'));
  await klick('#mik'); await ga('#/');
  kolla('lyssnar: slutar när man lämnar spelet', !rost.aktiv); await ga('#/spel');
  kolla('lyssnar: startar inte själv igen', !rost.aktiv && !$('#mik').classList.contains('lyssnar'));
  minns('installningar', forreVal); await ga('#/'); await ga('#/spel');
  await klick('[data-seg="T1"]');
  kolla('T1 → nästa pil på 2', text('.malvy .mal') === '2', text('.malvy .mal'));
  await klick('[data-seg="D2"]');
  kolla('2 av 3: knapparna visar klar och fet', text('[data-seg="S2"] small') === 'klar → 3' && $('[data-seg="D2"]').classList.contains('fet') && document.querySelectorAll('.treprickar .full').length === 2,
    `${text('[data-seg="S2"] small')} | ${text('[data-seg="D2"] small')}`);
  await klick('[data-seg="S2"]');
  kolla('T1 D2 S2 → nästa pil på 3', text('.malvy .mal') === '3' && text('.malvy .summa') === '3 pilar', text('.malvy .summa'));
  await klick('[data-seg="S3"]'); await klick('[data-seg="M"]'); await klick('[data-seg="S3"]'); await klick('[data-seg="T3"]');
  kolla('fet: börja om på samma nummer', text('.malvy .mal') === '3' && document.querySelectorAll('.treprickar .full').length === 0 && text('.malvy .summa') === '7 pilar · fet 1', text('.malvy .summa'));
  await klick('#angra');
  kolla('ångra feta pilen', document.querySelectorAll('.treprickar .full').length === 2 && text('.malvy .summa') === '6 pilar');
  await klick('[data-seg="S3"]');
  for (let n = 4; n <= 20; n++) await klick(`[data-seg="T${n}"]`);
  kolla('bull sist', text('.malvy .mal') === 'Bull' && !!$('[data-seg="D25"]') && !$('[data-seg="T25"]'), text('.malvy .mal'));
  await klick('[data-seg="D25"]'); await klick('[data-seg="S25"]'); await vanta(200);
  const tre = db.spel.find((s) => s.typ === 'treivarje');
  kolla('Tre i varje sparat: 26 pilar', tre?.pilar.length === 26 && tre.pilar[1].mal === '2' && tre.pilar[25].mal === '25' && tre.pilar[3].runda === 2 && text('h2').includes('26 pilar'), text('h2'));

  // Lyssnar hela omgången: cricket först till 2 legs – vilar mellan legen, slutar när matchen är slut
  await klick(knapp('Spara och avsluta')); minns('installningar', { ...(forreVal ?? {}), rost: true });
  await ga('#/ny'); await klick('[data-typ="cricket"]'); await klick('[data-inst="forst_till"] [data-v="2"]'); await klick('#starta');
  const setBo = document.querySelectorAll('table.cricket th.tur').length;
  const sagLeg = async () => { for (const r of ['trippel tjugo trippel nitton trippel arton', 'trippel sjutton trippel sexton trippel femton', 'bull bull']) { rost.sag(r); await vanta(); } };
  await klick('#mik'); await sagLeg();
  kolla('lyssnar: vilar mellan legen', setBo === 1 && !!$('#nasta') && !rost.aktiv, text('h1'));
  await klick('#nasta'); await vanta(200);
  kolla('lyssnar: fortsätter i nästa leg', !!rost.aktiv && $('#mik').classList.contains('lyssnar'));
  await sagLeg(); await vanta(300);
  kolla('lyssnar: slutar när matchen är slut', !!$('#tillstart') && !rost.aktiv, text('h1'));
  minns('installningar', forreVal);

  // Offline: spel hamnar i kön och skickas när nätet kommer tillbaka
  await klick(knapp('Spara och avsluta')); await ga('#/ny'); await klick('[data-typ="dubbelrunda"]'); await klick('#starta');
  db.offline = true;
  for (let i = 0; i < 63; i++) await klick(`[data-seg="${i % 3 === 0 ? $('[data-seg]:not([data-seg="M"])')?.dataset.seg : 'M'}"]`);
  await vanta(300);
  kolla('offline: spelet ligger i kön', ko().length === 1 && text('#kostatus').includes('1 spel väntar'), text('#kostatus'));
  db.offline = false; window.dispatchEvent(new Event('online')); await vanta(400);
  const d = db.spel.find((s) => s.typ === 'dubbelrunda');
  kolla('kön skickad när nätet kom', ko().length === 0 && d?.pilar.length === 63 && d.pilar.filter((p) => p.segment !== 'M').length === 21);

  // Historik och ta bort
  await ga('#/historik');
  kolla('admin ser alla spel, även Bos – men kan inte ta bort det', document.querySelectorAll('details.hrad').length === 10 && $('a[href="#/leg/bo-spel-1"]') && !$('[data-tabort="bo-spel-1"]') && text('#app').includes('du är admin'), String(document.querySelectorAll('details.hrad').length));
  kolla('historik visar snitt', text('#app').includes('snitt'));
  await klick(`[data-tabort="${b.id}"]`); await vanta(300);
  kolla('ta bort eget spel', !db.spel.some((s) => s.id === b.id) && document.querySelectorAll('details.hrad').length === 9);
  const { rpc } = await import('../lib.js?v=0.14.0');
  let nekad = false; try { await rpc('ta_bort_spel', { sid: 'bo-spel-1' }); } catch { nekad = true; }
  kolla('servern nekar att ta bort Bos spel', nekad && db.spel.some((s) => s.id === 'bo-spel-1'));
  kolla('Annas spel är skapade av Anna', db.spel.filter((s) => s.id !== 'bo-spel-1').every((s) => s.skapad_av === 'u-anna'));

  // Statistik
  await ga('#/statistik');
  kolla('statistiken visar Anna som förval', $('[data-spelare].vald')?.textContent === 'Anna');
  kolla('statistiken döljer gäster', !text('#app .val').includes('Cia'), text('#app .val'));
  // Bob's 27 på minus och slut vid 0 i var sitt kort (v0.13.1) – ett påhittat minusvarv läggs till en stund
  const minusvarv = { id: 'bobs-minus', typ: 'bobs27', installningar: { minus: true }, start: '2026-12-01T10:00:00Z', slut: '2026-12-01T10:10:00Z', match_id: null, kalla: 'app',
    skapad_av: 'u-anna', spelare: [{ spelare_id: 1, ordning: 1, vinnare: false }], rundor: [],
    pilar: Array.from({ length: 63 }, (_, i) => ({ spelare_id: 1, runda: Math.floor(i / 3) + 1, nr: (i % 3) + 1, mal: i < 60 ? `D${Math.floor(i / 3) + 1}` : 'D25', segment: 'M' })) };
  const nollvarv = { ...minusvarv, id: 'bobs-noll', installningar: { minus: false }, pilar: minusvarv.pilar.slice(0, 15) };   // tar slut på D5: 27-2-4-6-8-10 = -3
  db.spel.push(minusvarv, nollvarv); await ga('#/'); await ga('#/statistik');
  const bobsKort = [...document.querySelectorAll('section.card h2')].filter((h) => h.textContent.startsWith("Bob's 27")).map((h) => h.textContent);
  kolla("Bob's 27: på minus och slut vid 0 var för sig", bobsKort.join('|') === "Bob's 27 på minus|Bob's 27 slut vid 0" && text('#app').includes('-443') && text('#app').includes('0/1'), bobsKort.join('|'));
  db.spel = db.spel.filter((s) => !s.id.startsWith('bobs-'));
  await klick(knapp('Bo')); await vanta(300);
  { // Bo är inte admin: han ser bara spel han själv var med i
    const { api } = await import('../lib.js?v=0.14.0'), fore = db.inloggad;
    db.inloggad = 'u-bo'; const bos = await api('v_resultat?select=spel_id,spelare_id'); db.inloggad = fore;
    kolla('vanlig spelare ser bara sina egna spel', bos.length > 0 && bos.every((r) => db.spel.find((x) => x.id === r.spel_id)?.spelare.some((p) => p.spelare_id === 2)), String(bos.length));
  }
  kolla('admin ser Bos statistik med Bos egna spel', text('#app').includes('Pilar mot ett mål') && !text('#app').includes('bara spel där du själv var med'));
  await klick(knapp('Anna')); await vanta(300);
  kolla('statistik X01', text('#app').includes('X01') && document.querySelectorAll('svg.diagram').length >= 2, String(document.querySelectorAll('svg.diagram').length));
  kolla('cricket-MPR 7', text('#app').includes('7,00'));
  kolla('träff per dubbel', text('#app').includes('Bull') && text('#app').includes('33 %'));
  kolla('inget amerikanskt format', !/\b(AM|PM)\b|\d{1,2}\/\d{1,2}\/\d{4}/.test(document.body.innerText));

  // Turnering: Anna (admin) skapar en serie med Bo och gästen Cia, spelar sin match mot Bo
  await ga('#/turneringar');
  await klick(knapp('Ny turnering')); await vanta(200);
  $('#tnamn').value = 'Testcupen';
  for (const x of ['[data-falt="format"] [data-v="serie"]', '[data-falt="typ"] [data-v="x01"]', '[data-falt="start"] [data-v="501"]', '[data-falt="forst_till"] [data-v="1"]']) await klick(x);
  for (const namn of ['Anna', 'Bo', 'Cia gäst']) await klick([...document.querySelectorAll('#deltagarval button')].find((b) => b.textContent.trim().endsWith(namn)));
  kolla('seedordning', [...document.querySelectorAll('#deltagarval .vald')].map((b) => b.textContent.trim()).join('|') === '1 Anna|2 Bo|3 Cia gäst');
  $('#nyform').requestSubmit(); await vanta(500);
  kolla('turneringen skapad', text('h1') === 'Testcupen' && db.turnering_match.length === 3 && document.querySelectorAll('.turneringstabell tr').length === 4, location.hash);
  kolla('dina två matcher', document.querySelectorAll('.card:first-child .matchrad').length === 2);
  await klick([...document.querySelectorAll('.card:first-child .matchrad')].find((r) => r.textContent.includes('Bo')).querySelector('[data-spela]')); await vanta(100);
  kolla('båda har konto: fråga hur ni spelar', !!knapp('På distans – var sin telefon'));
  await klick(knapp('På den här skärmen')); await vanta(300);
  kolla('turneringsmatch startad', location.hash === '#/spel' && text('.spelhuvud').includes('Testcupen'), text('.spelhuvud'));
  const motst = text('.spelarkort:nth-child(2) .namn');
  const annas = [180, 180, 141];
  for (let i = 0; i < 8 && annas.length; i++) await poang(text('.tur-text').startsWith('Anna') ? annas.shift() : 0);
  await klick('[data-ut="3"]'); await klick('[data-dubbel="1"]'); await vanta(400);
  const leg = db.spel.find((x) => x.turnering_match);
  kolla('legget sparat i turneringen', leg && leg.match_id === leg.turnering_match && leg.spelare.find((x) => x.spelare_id === 1).vinnare, motst);
  await klick(knapp('Spara och avsluta')); await vanta(500);
  kolla('tabellen räknar: Anna etta med 2 p', text('.turneringstabell tr:nth-child(2) td:first-child').includes('Anna') && text('.turneringstabell tr:nth-child(2) td:nth-child(6)') === '2', text('.turneringstabell tr:nth-child(2)'));
  kolla('matchen klar med Anna som vinnare', [...document.querySelectorAll('.matchrad.klar')].some((r) => ['1–0', '0–1'].includes(r.querySelector('.res').textContent) && r.querySelector('.vann')?.textContent === 'Anna'));
  // Klicka sig vidare: resultat → match → leg → spelare → turnering
  await klick([...document.querySelectorAll('.matchrad.klar .res a')].find((a) => a.closest('.matchrad').textContent.includes('Bo'))); await vanta(400);
  kolla('resultatet leder till matchen', location.hash.startsWith('#/match/') && text('h1') === 'Match' && !!$('.tillbaka a[href^="#/turnering/"]') && document.querySelectorAll('a.legrad').length === 1, location.hash + ' ' + text('h1'));
  await klick('a.legrad'); await vanta(400);
  kolla('leget med besök och spelarlänkar', location.hash.startsWith('#/leg/') && document.querySelectorAll('.protokoll tr').length > 2 && !!$('#app a[href="#/spelare/1"]') && text('.protokoll').includes('141'), location.hash + ' ' + text('h1'));
  await klick('#app table a[href="#/spelare/2"]'); await vanta(400);
  kolla('namnet leder till spelarens statistik', location.hash === '#/spelare/2' && $('[data-spelare].vald')?.textContent === 'Bo' && $('.tabs a.active')?.dataset.route === 'statistik', location.hash);
  await ga('#/historik');
  kolla('historiken: rubriken och namnen är länkar', !!$('details.hrad summary a[href^="#/leg/"]') && !!$('details.hrad summary a[href="#/spelare/1"]'));
  await ga('#/');
  kolla('startsidan: senaste spel leder till leget', !!$('a.senrad[href^="#/leg/"]'));
  kolla('startsidan visar turneringen', text('#turneringar').includes('Testcupen') && text('#turneringar').includes('Din nästa match'), text('#turneringar'));
  kolla('startsidan visar formen', text('#form').includes('X01-snitt'), text('#form'));

  // Löpande serie: Anna mot Bo, 10 matcher, 301, först till 2 set à 1 leg
  await ga('#/turnering/ny');
  $('#tnamn').value = 'Annas och Bos serie';
  for (const x of ['[data-falt="format"] [data-v="lopande"]', '[data-falt="antal"] [data-v="10"]', '[data-falt="typ"] [data-v="x01"]', '[data-falt="start"] [data-v="301"]', '[data-falt="set"] [data-v="2"]', '[data-falt="forst_till"] [data-v="1"]']) await klick(x);
  for (const b of [...document.querySelectorAll('#deltagarval .vald')]) await klick(b);
  for (const namn of ['Anna', 'Bo']) await klick([...document.querySelectorAll('#deltagarval button')].find((b) => b.textContent.trim().endsWith(namn)));
  $('#nyform').requestSubmit(); await vanta(500);
  const lopT = db.turnering.find((x) => x.format === 'lopande'), lopM = db.turnering_match.filter((m) => m.turnering_id === lopT?.id).sort((a, b) => a.runda - b.runda);
  kolla('löpande serie skapad', text('h1') === 'Annas och Bos serie' && lopM.length === 10 && lopT.installningar.set === 2 && lopM[1].spelare1 === 2 && document.querySelectorAll('[data-spela]').length === 1, `${lopM.length} ${JSON.stringify(lopT?.installningar)}`);
  for (let set = 1; set <= 2; set++) {
    if (set === 1) { await klick('[data-spela]'); await klick(knapp('På den här skärmen')); await vanta(300); }
    else await klick(knapp('Nästa set'));
    if (set === 1) kolla('set i spelhuvudet', text('.spelhuvud').includes('Set 0–0'), text('.spelhuvud'));
    const kast = [180, 121];
    for (let i = 0; i < 6 && kast.length; i++) await poang(text('.tur-text').startsWith('Anna') ? kast.shift() : 0);
    await klick('[data-ut="3"]'); await klick('[data-dubbel="1"]'); await vanta(400);
    if (set === 1) kolla('Anna vann setet', text('h1') === 'Anna vann setet!' && !!knapp('Nästa set'), text('h1'));
  }
  kolla('Anna vann matchen 2–0 i set', text('h1') === 'Anna vann matchen!' && text('.stallning').includes('2'), text('h1') + ' ' + text('.stallning'));
  await klick(knapp('Spara och avsluta')); await vanta(500);
  kolla('löpande: ställning 1–0 och nästa match', text('.lopstallning b') === '1–0' && text('#app').includes('Match 2 av 10') && text('#app').includes('1 av 10 matcher') && [...document.querySelectorAll('.matchrad.klar .res')].some((r) => r.textContent === '2–0'), text('.lopstallning') + ' | ' + text('#app').slice(0, 200));

  // Spel på distans: Anna och Bo på var sin telefon. Bo:s telefon spelas genom att ändra attrappens live_match.
  await ga('#/turnering/ny');
  $('#tnamn').value = 'Distanscupen';
  for (const x of ['[data-falt="format"] [data-v="serie"]', '[data-falt="typ"] [data-v="x01"]', '[data-falt="start"] [data-v="501"]', '[data-falt="forst_till"] [data-v="1"]']) await klick(x);
  for (const b of [...document.querySelectorAll('#deltagarval .vald')]) await klick(b);
  for (const namn of ['Anna', 'Bo']) await klick([...document.querySelectorAll('#deltagarval button')].find((b) => b.textContent.trim().endsWith(namn)));
  $('#nyform').requestSubmit(); await vanta(500);
  await klick('.card:first-child [data-spela]'); await klick(knapp('På distans – var sin telefon')); await vanta(400);
  const live = () => db.live_match[0];
  kolla('distansmatch startad', location.hash === '#/spel' && db.live_match.length === 1 && live().version === 1 && text('.spelhuvud').includes('på distans'), JSON.stringify(db.live_match.map((l) => l.version)));
  const boKastar = (poang) => { const l = live(); const nr = l.tillstand.leg.rundor.filter((x) => x.spelare_id === 2).length + 1;
    l.tillstand.leg.rundor.push({ spelare_id: 2, nr, poang, pilar: 3, pilar_dubbel: 0, checkout: false }); l.version++; };
  if (text('.tur-text').startsWith('Bo')) {
    kolla('väntar på Bo', text('.vantar').includes('Väntar på Bo') && !$('[data-siffra]'));
    boKastar(60); await vanta(1800);
    kolla('Bo:s kast syns live', [...document.querySelectorAll('.spelarkort .kvar')].some((k) => k.textContent === '441') && !!$('[data-siffra]'), text('.tavla'));
  }
  await poang(180); await vanta(300);
  kolla('Annas kast skickat', live().tillstand.leg.rundor.some((x) => x.spelare_id === 1 && x.poang === 180) && !live().tillstand.distans, `v${live().version}`);
  kolla('nu väntar Anna på Bo', text('.vantar').includes('Väntar på Bo') && !$('#angra').disabled);
  // Två ändringar i rad från samma telefon (som pilarna i cricket) får inte krocka med varandra (v0.13.1)
  const fore = live().version;
  await klick('#angra'); await vanta(300);
  kolla('ändring efter eget kast går fram direkt', live().version === fore + 1 && live().tillstand.leg.rundor.every((x) => x.poang !== 180)
    && !text('#app').includes('hann före') && !!$('[data-siffra]'), `v${fore}→v${live().version} ${text('.msg')}`);
  await poang(180); await vanta(300);
  boKastar(100); await vanta(1800);
  kolla('Annas tur igen efter Bo', !!$('[data-siffra]') && $('#angra').disabled, text('.tur-text'));
  // Gå med från startsidan (t.ex. från en annan telefon eller efter omstart)
  localStorage.removeItem('dart-pagaende');
  await ga('#/'); await vanta(300);
  kolla('startsidan: gå med i matchen', text('#live').includes('Gå med i matchen') && text('#live').includes('mot Bo'), text('#live'));
  await klick('#live [data-gamed]'); await vanta(300);
  kolla('med i matchen igen', location.hash === '#/spel' && [...document.querySelectorAll('.spelarkort .kvar')].some((k) => k.textContent === '321'), text('.tavla'));
  // Motspelaren hann före: Annas besök kommer inte med, Bo:s ändring vinner
  live().version += 5;
  await poang(60); await vanta(1800);
  kolla('konflikt: motspelarens läge vinner', live().tillstand.leg.rundor.every((x) => x.poang !== 60) && JSON.parse(localStorage.getItem('dart-pagaende')).distans.version === live().version);
  db.live_match = []; await vanta(1800);
  kolla('motspelaren avbröt', text('h1') === 'Matchen avbröts' && !localStorage.getItem('dart-pagaende'), text('h1'));

  // Fristående match på distans (v0.11): cricket Anna mot Bo från startsidan, utan turnering
  const valFore = minns('val'), gast = db.spelare.find((x) => !x.anvandare);
  minns('val', { typ: 'cricket', spelare: [1, gast.id], inst: {} }); await ga('#/'); await ga('#/ny/cricket');
  kolla('fristående distans: inte med gäst', !!$('#starta') && !$('#distans'));
  minns('val', { typ: 'cricket', spelare: [1, 2], inst: {} }); await ga('#/'); await ga('#/ny/cricket');
  await klick('#distans'); await vanta(400);
  const fri = () => db.live_match.find((l) => !l.turnering_match);
  const lokal = () => JSON.parse(localStorage.getItem('dart-pagaende'));
  kolla('fristående distans startad', location.hash === '#/spel' && db.live_match.length === 1 && fri()?.id === lokal()?.match_id
    && !lokal().turnering && text('.spelhuvud').includes('på distans'), JSON.stringify(db.live_match.map((l) => [l.id, l.turnering_match])));
  const boPilar = () => { const l = fri(); const r = l.tillstand.leg.pilar.filter((x) => x.spelare_id === 2).length / 3 + 1;
    for (let nr = 1; nr <= 3; nr++) l.tillstand.leg.pilar.push({ spelare_id: 2, runda: r, nr, mal: null, segment: 'M' }); l.version++; };
  const annaRunda = async (seg) => { for (const x of seg) { await klick(`[data-seg="${x}"]`); await vanta(250); } };
  await annaRunda(['T20', 'T19', 'T18']);
  kolla('tre pilar i rad går fram', fri().tillstand.leg.pilar.length === 3 && !text('#app').includes('hann före') && text('.vantar').includes('Väntar på Bo'),
    `${fri().tillstand.leg.pilar.length} pilar ${text('.msg')}`);
  // Gå med från startsidan
  localStorage.removeItem('dart-pagaende'); await ga('#/'); await vanta(300);
  kolla('startsidan: gå med i fristående match', text('#live').includes('Gå med i matchen · Cricket') && text('#live').includes('mot Bo'), text('#live'));
  await klick('#live [data-gamed]'); await vanta(300);
  boPilar(); await vanta(1800);
  kolla('Annas tur efter Bo', !!$('[data-seg]') && text('.tur-text').startsWith('Anna'), text('.tur-text'));
  await annaRunda(['T17', 'T16', 'T15']); boPilar(); await vanta(1800);
  await annaRunda(['D25', 'S25']); await vanta(300);
  const sparad = db.spel.find((x) => x.match_id === fri()?.id);
  kolla('fristående distans: leget sparat utan turnering', !!sparad && sparad.turnering_match === null && sparad.spelare.length === 2 && text('h1') === 'Anna vann leget!'
    && !knapp('Spela igen'), JSON.stringify(sparad && { tm: sparad.turnering_match, sp: sparad.spelare.length }) + ' ' + text('h1'));
  await klick(knapp('Spara och avsluta')); await vanta(300);
  kolla('fristående distans avslutad', db.live_match.length === 0 && !localStorage.getItem('dart-pagaende') && location.hash === '#/', location.hash);
  minns('val', valFore);   // spelvalet som följande tester bygger på

  // Min sida: alias och val under spelet
  await klick('#minsida'); await vanta(300);
  kolla('min sida via knappen i menyn', text('h1') === 'Min sida' && $('#alias').value === 'Anna' && $('#minsida').classList.contains('active'));
  $('#alias').value = 'bo'; $('#aliasform').requestSubmit(); await vanta(300);
  kolla('alias som används nekas', text('#aliasmsg').includes('används redan') && db.spelare[0].namn === 'Anna', text('#aliasmsg'));
  $('#alias').value = 'Annie'; $('#aliasform').requestSubmit(); await vanta(300);
  kolla('nytt alias sparat', db.spelare[0].namn === 'Annie' && text('#inloggad').includes('Annie'), text('#inloggad'));
  for (const k of ['forslag', 'dubbelfraga']) { const c = $(`[data-val="${k}"]`); c.checked = false; c.dispatchEvent(new Event('change')); }
  kolla('val sparade', JSON.stringify(JSON.parse(localStorage.getItem('dart-installningar'))) === '{"forslag":false,"dubbelfraga":false}');
  await ga('#/ny'); await klick('[data-typ="x01"]'); await klick('#app [data-inst="start"] [data-v="501"]');
  await klick('#starta');
  await poang(180); await poang(180); await poang(100);
  kolla('inga utgångsförslag när de är avstängda', !$('.forslag') && text('.spelarkort .kvar') === '41');
  kolla('ingen snittrad som standard', !text('.spelarkort').includes('snitt'));
  await poang(45);
  kolla('bust utan dubbelfråga', !$('.fraga') && text('.spelarkort .kvar') === '41');
  await poang(41);
  kolla('utgång frågar bara pil', text('.fraga').includes('Med vilken pil'));
  await klick('[data-ut="2"]'); await vanta(300);
  const ny = db.spel.filter((x) => x.typ === 'x01').sort((a2, b2) => (a2.start < b2.start ? 1 : -1))[0];
  kolla('utgång utan dubbelfråga sparad', text('h1').includes('vann') && ny.rundor.at(-1).pilar === 2 && ny.rundor.at(-1).pilar_dubbel === 1 && ny.rundor[3].pilar_dubbel === 0, JSON.stringify(ny.rundor.slice(-2)));

  // Klubbappen: inloggad där (samma webbadress) → koppla spelare på Min sida → tävlingar i statistiken
  localStorage.removeItem('bdc-session');
  await ga('#/jag');
  kolla('klubb: be om inloggning i klubbappen', text('#klubbval').includes('Logga in i klubbappen') && $('#klubbval a').href.startsWith('https://lunkster.github.io/bdc-statistik/'));
  localStorage.setItem('bdc-session', JSON.stringify({ access_token: 'klubbtoken', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600 }));
  await ga('#/x'); await ga('#/jag'); await vanta(200);
  kolla('klubb: spelarna i klubbappen', $('#bdc')?.options.length === 3, text('#klubbval'));
  $('#bdc').value = '7'; $('#bdc').dispatchEvent(new Event('change')); await vanta(300);
  kolla('klubb: kopplad', db.spelare[0].bdc_id === 7 && text('#bdcmsg').includes('Kopplad'), text('#bdcmsg'));
  minns('statspelare', 1);
  await ga('#/statistik'); await vanta(400);
  const tavlLankar = [...document.querySelectorAll('#klubblistor .klubbtabell a')];
  kolla('klubb: tävlingarna i X01-kortet', text('#x01kort #klubbnycklar').includes('tävlingar') && document.querySelectorAll('#klubblistor .klubbtabell tr').length >= 9, text('#klubbnycklar').slice(0, 120));
  kolla('klubb: länk till rätt tävling', tavlLankar[0]?.href === 'https://lunkster.github.io/bdc-statistik/#/tavling/td9' && tavlLankar[0].target === '_blank' && text('#klubblistor .klubbtabell tr:nth-child(2) small') === '2026-10-19', tavlLankar[0]?.href);
  kolla('klubb: serien med länk', [...document.querySelectorAll('#klubblistor a')].some((a) => a.href.endsWith('#/serien/ds1')) && text('#klubblistor').includes('Bankeryd B'));
  const rosa = document.querySelectorAll('#x01graf .punkt.klubb'), grona = document.querySelectorAll('#x01graf .punkt:not(.klubb)');
  kolla('klubb: rosa punkter i X01-grafen', rosa.length === 10 && grona.length > 0 && !!$('#x01graf .prick.klubb'), `${rosa.length} rosa, ${grona.length} gröna`);
  kolla('klubb: källan dold bakom i-knappen', $('#x01kort .klubbinfo')?.hidden === true && !text('#klubblistor').includes('hämtas'));
  await klick('#x01kort [data-klubbinfo]');
  kolla('klubb: i-knappen visar källan', !$('#x01kort .klubbinfo').hidden && $('#x01kort .klubbinfo a')?.href.endsWith('#/spelare/7') && text('#x01kort .klubbinfo').includes('torsdag och söndag'));
  await klick('#klubblistor [data-fler]');
  kolla('klubb: visa alla tävlingar', !$('#klubblistor .fler').hidden);
  localStorage.setItem('bdc-session', JSON.stringify({ access_token: 'gammal', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600 }));
  await ga('#/x'); await ga('#/statistik'); await vanta(400);
  kolla('klubb: utgången inloggning', text('#klubbnycklar').includes('Logga in i klubbappen') && !localStorage.getItem('bdc-session') && !$('#x01graf .punkt.klubb'), text('#klubbnycklar'));

  // Nytt i appen (i-knappen) – går också utan inloggning
  await klick('#info'); await vanta(400);
  kolla('nytt i appen', text('h1') === 'Nytt i appen' && document.querySelectorAll('.ny-lista li').length > 0 && !!$('.ny-lista strong') && !!$('.ny-ver'), String(document.querySelectorAll('.ny-lista li').length));
  kolla('ingen prick efter läsning', !$('#info').classList.contains('osedd'));
  await ga('#/loggaut'); await ga('#/nyheter');
  kolla('nyheterna syns utloggad', text('h1') === 'Nytt i appen');
} catch (e) { kolla('undantag', false, e.stack); }

ut.innerHTML += `\n<b class="${fel ? 'fel' : 'ok'}">fel: ${fel}</b>\n`;
document.title = `fel: ${fel}`;
