// Muestra humana de todos los lotes listos en una sola página para revisar en el navegador.
//   vite-node pipeline/sample-page.ts -- [--n 20] [--batch <lote>] [--reuse]
// --reuse vuelve a dibujar la misma muestra (p. ej. tras corregir contenido) sin perder las marcas.
// Selección: --select secciones.json ([{"title":"…","ids":["lectura-0004",…]}]) --out nombre.html [--before <commit>]
// dibuja sólo esos reactivos (sin publicar nada) y, con --before, muestra el enunciado anterior si cambió.
// Guarda .muestras/<lote>.json (lo que usa publish.ts) y .muestras/revision.html. En la página se marcan los
// reactivos con error (se recuerda en el navegador) y al final arma los comandos de publish por lote.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { md, esc } from '../app/md';
import { passageHtml } from '../app/components/passage';
import type { PassageData, SegmentData } from '../app/content';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k: string, d?: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const N = Number(arg('n', '20'));
const only = arg('batch');
const reuse = argv.includes('--reuse');
const select = arg('select');
const before = arg('before');
const outName = arg('out', select ? 'seleccion.html' : 'revision.html')!;

type Json = Record<string, any>;
const all: Json[] = [];
for (const dir of readdirSync(join(ROOT, 'content/items')))
  for (const f of readdirSync(join(ROOT, 'content/items', dir))) all.push(JSON.parse(readFileSync(join(ROOT, 'content/items', dir, f), 'utf8')));
const ready = (it: Json) => it.status === 'review' && it.source?.reviewer && !(it.flags ?? []).length;
const bank = JSON.parse(readFileSync(join(ROOT, 'public/content/bank.json'), 'utf8'));
const passages: Record<string, PassageData> = bank.passages;
const segments: Record<string, SegmentData> = bank.segments;
const skillName: Record<string, string> = Object.fromEntries(bank.skills.map((s: Json) => [s.id, s.name]));

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const byBatch = new Map<string, Json[]>();
for (const it of all.filter(ready)) {
  if (only && it.source.batch !== only) continue;
  byBatch.set(it.source.batch, [...(byBatch.get(it.source.batch) ?? []), it]);
}
const SAMPLES = join(ROOT, '.muestras');
mkdirSync(SAMPLES, { recursive: true });
const sections: { title: string; ids: string[] }[] | null = select ? JSON.parse(readFileSync(select, 'utf8')) : null;
const byId = new Map(all.map((it) => [it.id, it]));
const batches = sections
  ? sections.map((sec) => ({ batch: sec.title, pool: sec.ids.length, pick: sec.ids.map((id) => byId.get(id)).filter((x): x is Json => !!x) }))
  : [...byBatch].sort(([a], [b]) => a.localeCompare(b)).map(([batch, pool]) => {
  const saved = join(SAMPLES, `${batch}.json`);
  if (reuse && existsSync(saved)) {
    const ids: string[] = JSON.parse(readFileSync(saved, 'utf8'));
    return { batch, pool: pool.length, pick: ids.map((id) => pool.find((it) => it.id === id)).filter((x): x is Json => !!x) };
  }
  const pick = shuffle(pool).slice(0, N);
  writeFileSync(saved, JSON.stringify(pick.map((it) => it.id)));
  return { batch, pool: pool.length, pick };
});

/** Enunciados en el commit --before, para mostrar qué cambió. */
const oldStem = (it: Json, q: Json): string | undefined => {
  if (!before) return;
  try {
    const dir = it.passageId ? 'lecturas' : it.segmentId ? 'segmentos' : it.skills[0].id;
    const old = JSON.parse(execFileSync('git', ['show', `${before}:content/items/${dir}/${it.id}.json`], { cwd: ROOT, encoding: 'utf8' }));
    const prev = (old.questions ?? [old]).find((x: Json) => (x.qid ?? '') === (q.qid ?? ''));
    return prev && prev.stem !== q.stem ? prev.stem : undefined;
  } catch {
    return;
  }
};

const L = 'ABCD';
const question = (q: Json, it: Json) => `
  <div class="q">${q.qid ? `<p class="qid">${esc(q.qid)}${q.refs?.length ? ` · líneas ${esc(q.refs.join(', '))}` : ''}</p>` : ''}
    ${((o) => (o ? `<div class="before"><b>Antes:</b> ${md(o, { inline: true })}</div>` : ''))(oldStem(it, q))}
    <div class="stem">${md(q.stem)}</div>
    ${
      q.options
        ? `<ol class="opts">${q.options
            .map((o: string, i: number) => `<li class="${i === q.answer ? 'ok' : ''}"><b>${L[i]})</b> <span>${md(o, { inline: true })}</span>${i === q.answer ? ' <b class="tick">✓</b>' : ''}<div class="why">${md(q.explanations?.[i] ?? '')}</div></li>`)
            .join('')}</ol>`
        : `<p>Respuesta: <b>${md(String(q.answer), { inline: true })}</b></p>`
    }
    <details><summary>Solución</summary>${md(q.solution ?? '')}${q.hint ? `<p class="muted">Pista: ${md(q.hint, { inline: true })}</p>` : ''}</details>
  </div>`;
const source = (it: Json) => {
  if (it.passageId) return `<details class="src"><summary>Lectura: ${esc(passages[it.passageId]?.title ?? it.passageId)}</summary><div class="reading">${passageHtml(passages[it.passageId])}</div></details>`;
  if (it.segmentId) {
    const s = segments[it.segmentId];
    return `<details class="src" open><summary>Segmento: ${esc(s.title)}</summary><ol class="sentences">${s.sentences.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></details>`;
  }
  return '';
};
const card = (it: Json, batch: string) => `
  <article class="item" data-id="${esc(it.id)}" data-batch="${esc(batch)}">
    <header><h3>${esc(it.id)}</h3><span class="muted">${esc(it.skills.map((s: Json) => skillName[s.id] ?? s.id).join(', '))} · b ${it.b} · ${esc(it.source.model)} → ${esc(it.source.reviewer)}</span></header>
    ${source(it)}
    ${(it.questions ?? [it]).map((q: Json) => question(q, it)).join('')}
    ${it.source.notes ? `<details><summary>Notas del revisor</summary><p class="muted">${esc(it.source.notes)}</p></details>` : ''}
    <label class="mark"><input type="checkbox"> Tiene un error</label>
    <textarea class="note" rows="2" placeholder="Qué está mal (opcional)"></textarea>
  </article>`;

// Al reusar, la página conserva su llave de almacenamiento para no perder las marcas.
const PAGE = join(SAMPLES, outName);
const prevKey = reuse && existsSync(PAGE) ? /const KEY='([^']+)'/.exec(readFileSync(PAGE, 'utf8'))?.[1] : undefined;
const storeKey = prevKey ?? `muestra:${new Date().toISOString()}`;
const total = batches.reduce((s, b) => s + b.pick.length, 0);
const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Muestra humana</title>
<link rel="stylesheet" href="../node_modules/katex/dist/katex.min.css">
<style>
:root{--bg:#fbfaf7;--card:#fff;--text:#1d1d1b;--muted:#6b6a65;--line:#e4e1d9;--ok:#1d7a46;--bad:#b3261e;--hl:#fff3c4}
@media (prefers-color-scheme:dark){:root{--bg:#161614;--card:#1f1f1c;--text:#ecebe6;--muted:#a3a29b;--line:#34332e;--ok:#5cc98b;--bad:#f08a80;--hl:#4a4220}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,sans-serif}
main{max-width:820px;margin:0 auto;padding:16px}h1{font-size:1.5rem;margin:.5em 0}h2{margin:2em 0 .5em;font-size:1.15rem;border-bottom:2px solid var(--line);padding-bottom:4px}
.item{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:14px 0}.item.bad{border-color:var(--bad);box-shadow:0 0 0 2px var(--bad) inset}
.item header{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}.item h3{margin:0;font-size:1rem;font-family:ui-monospace,monospace}
.muted{color:var(--muted);font-size:.85rem}.qid{font-weight:700;margin:1em 0 .2em}.q+.q{border-top:1px dashed var(--line);margin-top:12px}
.opts{list-style:none;padding:0}.opts li{padding:6px 8px;border-radius:6px;margin:3px 0}.opts li.ok{background:color-mix(in srgb,var(--ok) 14%,transparent)}
.tick{color:var(--ok)}.why{font-size:.85rem;color:var(--muted)}.why p,.stem p{margin:.2em 0}
details{margin:8px 0}summary{cursor:pointer;color:var(--muted)}.src summary{font-weight:600;color:var(--text)}
.reading{max-height:60vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:10px;margin-top:6px;font-size:.95rem}
.numbered{position:relative;padding-left:2.8em}.ln[data-mark]::before{content:attr(data-mark);position:absolute;left:0;width:2.2em;text-align:right;font:.72rem/1.75rem ui-monospace,monospace;color:var(--muted)}
.ptable{overflow-x:auto}.ptable table{border-collapse:collapse;font-size:.88rem}.ptable th,.ptable td{padding:4px 8px;border-bottom:1px solid var(--line);text-align:right}.ptable th[scope=row]{text-align:left}.ptable__n{color:var(--muted);font-size:.72rem}
.notes{font-size:.85rem;color:var(--muted)}.notes div{display:flex;gap:6px}.notes dd{margin:0}
.mark{display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:600;min-height:44px}.mark input{width:22px;height:22px}
.note{width:100%;font:inherit;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px}
.bar{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);padding:8px 0;z-index:2;font-size:.9rem}
pre{white-space:pre-wrap;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px;font-size:.85rem}
button{font:inherit;padding:10px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer;min-height:44px}
.before{font-size:.85rem;color:var(--muted);border-left:3px solid var(--line);padding:2px 8px;margin:4px 0}.verdict-bad{color:var(--bad);font-weight:700}.verdict-ok{color:var(--ok);font-weight:700}
</style></head><body><main>
<h1>${sections ? 'Revisión de cambios' : 'Muestra humana'}</h1>
<p>${sections ? `${total} reactivos. Donde el enunciado cambió, arriba aparece el anterior.` : `${total} reactivos de ${batches.length} lotes (hasta ${N} por lote).`} La clave está en verde. Marca los que tengan cualquier error: clave equivocada, más de una respuesta defendible, distractor ambiguo, explicación o solución incorrecta, redacción confusa. Las marcas se guardan en este navegador. Un lote se publica si sus errores no pasan del 10 %.</p>
<div class="bar" id="bar"></div>
${batches.map((b) => `<h2 id="${esc(b.batch)}">${sections ? esc(b.batch) : `Lote ${esc(b.batch)}`} · ${b.pick.length}${sections ? '' : ` de ${b.pool}`}</h2>${b.pick.map((it) => card(it, b.batch)).join('')}`).join('')}
<h2>Resultado</h2>
<div id="verdicts"></div>
<p>${sections ? 'Lo que marcaste (pégamelo):' : 'Comandos para publicar (cópialos y córrelos, o pégamelos):'}</p>
<pre id="cmds"></pre><button type="button" id="copy">Copiar</button>
</main>
<script>
const KEY='${storeKey}';
const sizes=${JSON.stringify(sections ? {} : Object.fromEntries(batches.map((b) => [b.batch, b.pick.length])))};
let st={};try{st=JSON.parse(localStorage.getItem(KEY)||'{}')}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch{}};
const items=[...document.querySelectorAll('.item')];
function update(){
  const bad={};let marked=0;
  for(const el of items){const s=st[el.dataset.id];const on=!!(s&&s.bad);el.classList.toggle('bad',on);if(on){marked++;(bad[el.dataset.batch]??=[]).push(el.dataset.id)}}
  document.getElementById('bar').textContent=marked+' marcados con error de '+items.length;
  const v=[],c=[];
  for(const [b,n] of Object.entries(sizes)){const r=bad[b]||[];const ok=r.length/n<=0.1;
    v.push('<p>'+b+': '+r.length+' de '+n+' con error → <span class="'+(ok?'verdict-ok">se publica':'verdict-bad">no se publica')+'</span></p>');
    if(ok)c.push('npx vite-node pipeline/publish.ts -- publish --batch '+b+(r.length?' --reject '+r.join(','):''));}
  document.getElementById('verdicts').innerHTML=v.join('');
  const notes=items.filter(el=>st[el.dataset.id]?.bad&&st[el.dataset.id]?.note).map(el=>'# '+el.dataset.id+': '+st[el.dataset.id].note);
  const sel=Object.keys(sizes).length?[]:['# con error: '+(Object.values(bad).flat().join(', ')||'ninguno')];
  document.getElementById('cmds').textContent=[...sel,...c,...notes].join('\\n');
}
for(const el of items){const id=el.dataset.id,cb=el.querySelector('input'),ta=el.querySelector('textarea');const s=st[id]||{};cb.checked=!!s.bad;ta.value=s.note||'';
  cb.addEventListener('change',()=>{st[id]={...st[id],bad:cb.checked};save();update()});
  ta.addEventListener('input',()=>{st[id]={...st[id],note:ta.value};save();update()});}
document.getElementById('copy').addEventListener('click',()=>navigator.clipboard.writeText(document.getElementById('cmds').textContent));
update();
</script></body></html>`;
writeFileSync(PAGE, html);
console.log(`${sections ? 'selección' : 'muestra'}: ${total} reactivos de ${batches.length} grupos → .muestras/${outName}`);
for (const b of batches) console.log(`  ${b.batch}: ${b.pick.length} de ${b.pool}`);
