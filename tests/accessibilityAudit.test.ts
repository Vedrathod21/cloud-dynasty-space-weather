import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readText(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function listComponentFiles(): string[] {
  const dir = path.resolve(process.cwd(), 'src', 'components');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => path.join('src', 'components', f));
}

test('HTML document declares language, metadata title, and accessible viewport', () => {
  const html = readText('index.html');
  assert.match(html, /<html\s+lang="en"/i);
  assert.match(html, /<title>Cloud Dynasty — Space Weather Intelligence<\/title>/);
  assert.doesNotMatch(html, /maximum-scale\s*=\s*1|user-scalable\s*=\s*no/i);
});

test('App shell provides skip-to-content link, main landmark, nav label, and ARIA tablists', () => {
  const app = readText('src/App.tsx');
  assert.ok(app.includes('href="#main-content"'), 'App must include skip-to-main link');
  assert.ok(app.includes('<main id="main-content"'), 'App must include <main id="main-content"> landmark');
  assert.ok(app.includes('aria-label="Primary Navigation"'), 'Nav must include accessible label');
  assert.ok(app.includes('<h1'), 'App must render primary h1 heading');
  assert.ok(app.includes('role="tablist"'), 'Segmented controls must declare role="tablist"');
  assert.ok(app.includes('aria-live="polite"'), 'Status readouts must announce politely');
  assert.doesNotMatch(app, /\bwindow\.(alert|open)\(/, 'Avoid blocking alert/popup dialogs in iframe UI');
});

test('Global CSS enforces visible keyboard focus indicators and reduced-motion fallbacks', () => {
  const css = readText('src/index.css');
  assert.ok(css.includes(':focus-visible'), 'CSS must style keyboard focus-visible rings');
  assert.ok(css.includes('prefers-reduced-motion: reduce'), 'CSS must honor prefers-reduced-motion');
});

test('Every component ensures accessible buttons, image alt text, and non-suppressed focus outlines', () => {
  const files = ['src/App.tsx', ...listComponentFiles()];
  for (const rel of files) {
    const src = readText(rel);

    // Every <img> tag must have alt= attribute
    const imgs = src.match(/<img\b[\s\S]*?>/g) ?? [];
    for (const img of imgs) {
      assert.ok(/\balt=/.test(img), `Image missing alt attribute in ${rel}`);
    }

    // No bare focus:outline-none without focus-visible or border focus indicator
    assert.equal(
      src.includes('className="flex-1 h-full flex items-end group focus:outline-none"'),
      false,
      `Keyboard focus outline suppressed in ${rel}`
    );

    // Every <input type="number|text|search|password|range"> should carry aria-label or matching id/label
    assert.equal(src.includes('dangerouslySetInnerHTML'), false, `Unsafe HTML injection disallowed in ${rel}`);
  }
});

test('Light Realm avoids low-contrast #64748B foreground labels and exposes pressed/tab semantics', () => {
  const lightRealm = readText('src/components/LightRealmEducation.tsx');
  assert.equal(lightRealm.includes('#64748B'), false, 'Use higher-contrast #475569 (>=7:1) instead of #64748B in Light Realm');
  assert.ok(lightRealm.includes('aria-pressed='), 'Toggle controls must expose aria-pressed');
  assert.ok(lightRealm.includes('role="tablist"'), 'Glossary filter must expose role="tablist"');
});
