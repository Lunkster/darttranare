// Historik: spel man själv var med i (RLS), nyast först, med möjlighet att ta bort. Spel i offlinekön visas överst.
import { api, rpc, fraga, varna, arAdmin, jag, esc, fmt, proc, tid, ko, skickaKo, spelarLank, legLank, matchLank } from './lib.js?v=0.13.1';
import { TYPER, bobsVariant } from './spel.js?v=0.13.1';

export async function renderHistorik(el, alla) {
  const [x01, ovr] = await Promise.all([
    api('v_x01?select=spel_id,spelare_id,namn,start,kalla,match_id,startpoang,vinnare,mot,snitt,pilar,checkouts,pilar_dubbel&order=start.desc&limit=600'),
    api('v_resultat?select=spel_id,spelare_id,namn,typ,start,kalla,match_id,installningar,vinnare,pilar,traffar,rundor,poang,mpr&order=start.desc&limit=600'),
  ]);
  const spel = new Map();
  for (const r of [...x01.map((x) => ({ ...x, typ: 'x01' })), ...ovr]) {
    if (!spel.has(r.spel_id)) spel.set(r.spel_id, { id: r.spel_id, typ: r.typ, start: r.start, kalla: r.kalla, match_id: r.match_id, rader: [], r });
    spel.get(r.spel_id).rader.push(r);
  }
  const lista = [...spel.values()].sort((a, b) => (a.start < b.start ? 1 : -1));
  // Legs per match – en match med flera legs får en länk till matchsidan
  const iMatch = new Map();
  lista.forEach((s) => { if (s.match_id) iMatch.set(s.match_id, (iMatch.get(s.match_id) ?? 0) + 1); });
  const kon = ko(), mig = jag(alla)?.id;   // admin ser alla spel men tar bara bort sina egna
  const namn = (id) => alla.find((s) => s.id === id)?.namn ?? '?';

  const resultat = (s, r) => {
    if (s.typ === 'x01') return `snitt ${fmt(r.snitt, 1)}${r.pilar_dubbel ? ` · ut ${proc(r.checkouts, r.pilar_dubbel)}` : ''}`;
    if (s.typ === 'cricket') return `MPR ${fmt(r.mpr, 2)}`;
    if (s.typ === 'catch40') return `${r.poang} p · ${r.traffar}/${r.rundor} ut`;
    if (s.typ === 'treivarje') return `${r.pilar} pilar`;
    if (s.typ === 'dubbelrunda') return `${r.traffar} träff · ${proc(r.traffar, r.pilar)}`;
    return `${r.poang} p · ${proc(r.traffar, r.pilar)}`;
  };
  const rubrik = (s) => {
    const r = s.r;
    if (s.typ === 'x01') return `${r.startpoang}${r.mot ? ` mot ${esc(r.mot)}` : ''}`;
    if (s.typ === 'bobs27') return `${TYPER.bobs27.namn} <span class="muted">${bobsVariant(r.installningar)}</span>`;
    if (s.typ === 'scoring') return `${TYPER.scoring.namn} ${r.installningar?.mal === '25' ? 'bull' : esc(r.installningar?.mal ?? '')}`;
    return esc(TYPER[s.typ]?.namn ?? s.typ);
  };

  el.innerHTML = `<div class="card"><h1>Historik</h1>
    <p class="forklaring">${arAdmin() ? 'Alla spel – du är admin.' : 'Spel du själv var med i.'}</p>
    ${kon.length ? `<div class="kolista"><h3>Väntar på att skickas (${kon.length})</h3>
      ${kon.map((s) => `<div class="hrad"><span class="tid">${tid(s.start)}</span> ${esc(TYPER[s.typ].namn)} – ${esc(s.spelare.map((x) => namn(x.spelare_id)).join(', '))}</div>`).join('')}
      <button class="btn liten" id="skicka" type="button">Skicka nu</button> <span id="skickamsg" class="msg"></span></div>` : ''}
    ${lista.length ? '' : '<p class="muted">Inga spel än.</p>'}
    ${lista.map((s) => `<details class="hrad">
      <summary><span class="tid">${tid(s.start)}</span> <b>${legLank(s.id, `${s.typ === 'x01' ? 'X01 ' : ''}${rubrik(s)}`)}</b>${s.kalla === 'mdt' ? ' <span class="etikett">MDT</span>' : ''}
        ${iMatch.get(s.match_id) > 1 ? `<span class="hmatch">${matchLank(s.match_id, 'match')}</span>` : ''}
        <span class="hres">${s.rader.sort((a, b) => b.vinnare - a.vinnare).map((r) => `${r.vinnare && s.rader.length > 1 ? '🏆 ' : ''}${spelarLank(r.spelare_id, r.namn)} ${resultat(s, r)}`).join(' · ')}</span></summary>
      <p class="rad">${legLank(s.id, 'Visa leget')}${iMatch.get(s.match_id) > 1 ? ` · ${matchLank(s.match_id, 'Hela matchen')}` : ''}
        ${s.rader.some((r) => r.spelare_id === mig) ? `<button class="btn liten fara" data-tabort="${s.id}" type="button">Ta bort spelet</button>` : ''}</p></details>`).join('')}
  </div>`;

  el.querySelector('#skicka')?.addEventListener('click', async () => {
    const m = el.querySelector('#skickamsg'); m.textContent = 'Skickar …';
    const r = await skickaKo();
    if (r.fel) m.textContent = `Kunde inte skicka: ${r.fel.message}`; else renderHistorik(el, alla);
  });
  el.querySelectorAll('[data-tabort]').forEach((b) => b.onclick = async () => {
    if (!(await fraga('Ta bort spelet för alla spelare? Det går inte att ångra.', { ok: 'Ta bort', fara: true }))) return;
    try { await rpc('ta_bort_spel', { sid: b.dataset.tabort }); renderHistorik(el, alla); } catch (e) { varna(`Kunde inte ta bort: ${e.message}`); }
  });
}
