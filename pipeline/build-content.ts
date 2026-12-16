// Valida content/ y emite public/content/bank.json para el sitio.
// Por defecto sólo entra lo publicado; --include-review agrega lo que pasó filtros automáticos
// (útil en desarrollo mientras el dueño hace su muestra humana).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContent } from './content-lib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const includeReview = process.argv.includes('--include-review') || process.env.INCLUDE_REVIEW === '1';
const c = loadContent(ROOT);

if (c.errors.length) {
  console.error(`✗ ${c.errors.length} errores de contenido:\n  ` + c.errors.join('\n  '));
  process.exit(1);
}

const statuses = new Set(includeReview ? ['published', 'review'] : ['published']);
for (const [id, errs] of c.renderErrors) console.warn(`⚠ ${id} excluido (en revisión): ${errs[0]}`);
const items = c.items.filter((it) => statuses.has(it.status) && !c.renderErrors.has(it.id));
const usedPassages = new Set(items.flatMap((it) => (it.type === 'passage-set' ? [it.passageId] : [])));
const usedSegments = new Set(items.flatMap((it) => (it.type === 'segment-set' ? [it.segmentId] : [])));

// La versión del contenido identifica el paquete de telemetría (v: "content@…").
const version = `content@${new Date().toISOString().slice(0, 10)}+${items.length}`;
const bank = {
  version,
  sections: c.skills.sections,
  subscores: c.skills.subscores,
  skills: c.skills.skills,
  exams: c.exams,
  items: items.map(({ source: _s, flags: _f, status, check: _c, ...rest }: any) => ({ ...rest, status })),
  passages: Object.fromEntries(Object.entries(c.passages).filter(([id]) => usedPassages.has(id)).map(([id, p]) => [id, { id, title: p.meta.title, topic: p.meta.topic, kind: p.meta.kind, notes: p.meta.notes, parts: p.parts }])),
  segments: Object.fromEntries(Object.entries(c.segments).filter(([id]) => usedSegments.has(id)).map(([id, s]) => [id, { id, title: s.meta.title, sentences: s.sentences }])),
};

mkdirSync(join(ROOT, 'public/content'), { recursive: true });
writeFileSync(join(ROOT, 'public/content/bank.json'), JSON.stringify(bank));
// Sin calibración todavía se publica una vacía: así el navegador no registra un 404 en cada visita.
if (existsSync(join(ROOT, 'content/calibration.json'))) copyFileSync(join(ROOT, 'content/calibration.json'), join(ROOT, 'public/content/calibration.json'));
else writeFileSync(join(ROOT, 'public/content/calibration.json'), JSON.stringify({ items: {} }));
const byStatus = c.items.reduce<Record<string, number>>((a, it) => ((a[it.status] = (a[it.status] ?? 0) + 1), a), {});
console.log(`✓ ${version} · ${items.length} reactivos en el banco (${[...statuses].join('+')}) · total por estado ${JSON.stringify(byStatus)}`);
