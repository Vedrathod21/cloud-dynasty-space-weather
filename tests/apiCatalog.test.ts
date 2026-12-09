import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApiLibrary, buildCatalogReport, relevantEntries } from '../server/apiCatalog.js';

const lib = loadApiLibrary();
const report = buildCatalogReport(lib);

test('catalog: operator library loads all 490 rows', () => {
  assert.equal(report.total, 490);
  assert.equal(report.entries.length, 490);
});

test('catalog: data-quality findings are measured, not assumed', () => {
  assert.ok(report.blankNames > 0);
  assert.ok(report.duplicates > 0);
  assert.equal(report.withEndpoint, 7);
  assert.ok(report.healthUnknown > 400);
});

test('catalog: relevant slice contains NASA (in use) and Open-Meteo (adopted)', () => {
  const rel = relevantEntries(report);
  assert.ok(rel.some((e) => e.provider === 'NASA' && e.relevance === 'IN_USE'));
  assert.ok(rel.some((e) => e.provider === 'Open-Meteo' && e.relevance === 'ADOPTED' && e.usable));
  assert.ok(rel.some((e) => e.provider === 'amentum.space' && e.relevance === 'CANDIDATE' && !e.usable));
  assert.ok(rel.length < 20);
});

test('catalog: rejects non-array JSON', async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const p = path.join(os.tmpdir(), `bad-${Date.now()}.json`);
  fs.writeFileSync(p, '{"a":1}');
  assert.throws(() => loadApiLibrary(p), /array/);
});
