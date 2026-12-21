// Router, inloggning, spelarlistan och offlinekön.
import { api, login, logout, isLoggedIn, esc, minns, ko, skickaKo, jag } from './lib.js?v=0.13.0';
import { renderStart, renderSpel, stangFardigt } from './spela.js?v=0.13.0';
import { renderHistorik } from './historik.js?v=0.13.0';
import { renderStatistik } from './statistik.js?v=0.13.0';
import { renderJag } from './jag.js?v=0.13.0';
import { renderNyheter, markeraOsedda } from './nyheter.js?v=0.13.0';
import { renderHem } from './hem.js?v=0.13.0';
import { renderTurneringar, renderTurnering, renderNyTurnering } from './turnering.js?v=0.13.0';
import { renderMatch, renderLeg } from './sidor.js?v=0.13.0';
import { renderRostprov } from './rost.js?v=0.13.0';

const app = document.getElementById('app');

// Ny version (Henrik 2026-12-21: iPaden fastnade på gamla versioner). En app på hemskärmen startar sällan om –
// iPadOS väcker den gamla sidan. Därför jämförs versionen med den publicerade index.html varje gång appen
// kommer fram. Utanför ett pågående spel laddas den nya versionen direkt; mitt i ett spel visas en knapp
// (spelet ligger kvar i telefonen och fortsätter efter omladdningen).
const KOR = new URL(import.meta.url).searchParams.get('v');
async function kollaVersion() {
  if (!KOR || location.pathname.includes('/tests/') || !navigator.onLine) return;
  try {
    const html = await (await fetch(`index.html?nu=${Date.now()}`, { cache: 'no-store' })).text();
    const ny = html.match(/app\.js\?v=([\d.]+)/)?.[1];
    if (!ny || ny === KOR || sessionStorage.getItem('dart-laddade') === ny) return;   // laddar om högst en gång per version
    const s = minns('pagaende');
    if (location.hash.startsWith('#/spel') && s && !s.klar) {
      if (document.getElementById('nyversion')) return;
      const b = document.createElement('button');
      b.id = 'nyversion'; b.type = 'button'; b.className = 'nyversion';
      b.textContent = `Ny version ${ny} – tryck för att uppdatera`;
      b.onclick = () => { sessionStorage.setItem('dart-laddade', ny); location.reload(); };
      document.body.append(b);
      return;
    }
    sessionStorage.setItem('dart-laddade', ny);
    location.reload();
  } catch { /* utan nät: nästa gång */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) kollaVersion(); });
window.addEventListener('pageshow', (e) => { if (e.persisted) kollaVersion(); });
setTimeout(kollaVersion, 3000);

// Spelarna sparas lokalt så att ett spel kan startas utan nät.
export async function spelare(fresh = false) {
  const sparade = minns('spelare');
  if (sparade && !fresh && sparade.every((s) => 'anvandare' in s)) { hamtaSpelare().catch(() => {}); return sparade; }
  try { return await hamtaSpelare(); } catch (e) { if (sparade && (e.natfel || e instanceof TypeError)) return sparade; throw e; }
}
async function hamtaSpelare() {
  const s = await api('spelare?select=*&order=ordning,namn');
  minns('spelare', s);
  return s;
}

function visaKo() {
  const n = ko().length;
  document.getElementById('kostatus').textContent = n ? `${n} spel väntar på att skickas · ` : '';
}

async function route() {
  const [vy, ...arg] = location.hash.replace(/^#\/?/, '').split('/');
  const flik = { rostprov: 'jag', '': 'hem', ny: 'hem', spel: 'hem', turnering: 'turneringar', spelare: 'statistik', match: 'historik', leg: 'historik' }[vy] ?? vy;
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.route === flik));
  document.getElementById('loggaut').hidden = !isLoggedIn();
  visaKo();
  if (vy !== 'spel') { document.body.classList.remove('spelar'); stangFardigt(); }
  if (vy === 'loggaut') { logout(); location.hash = '#/'; return; }
  if (vy === 'nyheter') {   // går att läsa även utan inloggning
    try { return await renderNyheter(app); } catch { app.innerHTML = '<div class="card fel"><h2>Inget nät</h2><p>Nyheterna kräver nät.</p></div>'; return; }
  }
  if (!isLoggedIn()) return renderLogin();
  try {
    if (vy !== 'spel') spelare().then(visaInloggad).catch(() => {});
    if (vy === 'spel') return renderSpel(app);
    if (vy === 'historik') return await renderHistorik(app, await spelare());
    if (vy === 'statistik') return await renderStatistik(app, await spelare());
    if (vy === 'spelare' && arg[0]) return await renderStatistik(app, await spelare(), Number(arg[0]));
    if (vy === 'match' && arg[0]) return await renderMatch(app, await spelare(), arg[0]);
    if (vy === 'leg' && arg[0]) return await renderLeg(app, await spelare(), arg[0]);
    if (vy === 'jag') return renderJag(app, await spelare(), visaInloggad);
    if (vy === 'rostprov') return renderRostprov(app);
    if (vy === 'ny') return renderStart(app, await spelare(), arg[0]);
    if (vy === 'turneringar') return await renderTurneringar(app, await spelare());
    if (vy === 'turnering' && arg[0] === 'ny') return renderNyTurnering(app, await spelare());
    if (vy === 'turnering' && arg[0]) return await renderTurnering(app, await spelare(), arg[0]);
    return await renderHem(app, await spelare());
  } catch (e) {
    if (e.status === 401) return renderLogin('Logga in igen.');
    const natfel = e.natfel || e instanceof TypeError;
    app.innerHTML = `<div class="card fel"><h2>${natfel ? 'Inget nät' : 'Något gick fel'}</h2>
      <p>${natfel ? 'Statistik och historik kräver nät. Spel kan spelas offline och skickas när nätet är tillbaka.' : esc(e.message)}</p>
      <p><button class="btn" onclick="location.reload()">Ladda om</button></p></div>`;
  }
}

function visaInloggad(alla) {
  const j = jag(alla);
  document.getElementById('inloggad').innerHTML = j ? `<a href="#/jag">${esc(j.namn)}</a> · ` : '<a href="#/jag">Min sida</a> · ';
}

function renderLogin(msg = '') {
  document.getElementById('inloggad').textContent = '';
  document.querySelectorAll('.tabs a').forEach((a) => a.classList.remove('active'));
  app.innerHTML = `
    <form class="card login" id="loginform">
      <p class="appnamn"><img src="ikon.svg?v=0.13.0" alt="" aria-hidden="true">Pilgrym</p>
      <h1>Logga in</h1>
      <p class="muted">Med ditt eget konto. Konton delas ut av Henrik.</p>
      <label for="epost">E-post</label>
      <input id="epost" type="email" autocomplete="username" required value="${esc(minns('epost') ?? '')}">
      <label for="kod">Lösenord</label>
      <input id="kod" type="password" autocomplete="current-password" required>
      <button class="btn primar" type="submit">Logga in</button>
      <p id="loginmsg" class="msg">${esc(msg)}</p>
    </form>`;
  const f = document.getElementById('loginform');
  (f.epost.value ? f.kod : f.epost).focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const m = document.getElementById('loginmsg');
    m.textContent = 'Loggar in …';
    let ok = false;
    try { ok = await login(f.epost.value, f.kod.value); } catch { m.textContent = 'Inget nät – försök igen.'; return; }
    if (ok) { minns('spelare', null); minns('val', null); minns('statspelare', null); skickaKo(); route(); } else m.textContent = 'Fel e-post eller lösenord – försök igen.';
  });
}

window.addEventListener('hashchange', route);
window.addEventListener('online', () => skickaKo());
window.addEventListener('dart-ko', visaKo);
route();
markeraOsedda();
if (isLoggedIn() && ko().length) skickaKo();
