import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import { buildDeliverablePackage } from '../server/packageBuilder.js';

const REQUIRED_REPRODUCIBLE_FILES = [
  'package.json',
  'index.html',
  'tsconfig.json',
  'vite.config.ts',
  '.env.example',
  'metadata.json',
  'Dockerfile',
  'cloudbuild.yaml',
  'deploy/cloud-run-service.yaml',
  '.github/workflows/ci.yml',
  'migrations/001_initial_schema.sql',
  'docs/SECURITY.md',
  'docs/reports/IMPLEMENTATION_TRACKER.md',
  'docs/reports/ARCHITECTURE_DECISIONS.md',
  'docs/reports/SCIENTIFIC_VALIDATION.md',
  'docs/reports/SECURITY_AUDIT.md',
  'docs/reports/TEST_EVIDENCE.md',
  'docs/reports/DEPLOYMENT_GUIDE.md',
  'docs/reports/CHANGELOG.md',
  'docs/reports/ENVIRONMENT_CAPABILITY_REPORT.md',
  'docs/reports/FINAL_ENGINEERING_REPORT.md',
  'docs/reports/FINAL_ENGINEERING_AUDIT.md',
  'docs/reports/FINAL_TEST_RESULTS.md',
  'docs/reports/SECURITY_VERIFICATION_REPORT.md',
  'docs/reports/GEMINI_INTEGRATION_REPORT.md',
  'docs/reports/DEPLOYMENT_VERIFICATION_REPORT.md',
  'docs/reports/FINAL_CHANGELOG.md',
  'docs/reports/REMAINING_BLOCKERS.md',
  'docs/reports/walkthrough.md',
  'server.ts',
  'server/scientificEngine.ts',
  'server/historyStore.ts',
  'server/spaceWeatherService.ts',
  'server/geminiExplainer.ts',
  'server/logicDesignEngine.ts',
  'server/packageBuilder.ts',
  'server/buildPackageCli.ts',
  'src/App.tsx',
  'src/main.tsx',
  'src/index.css',
  'src/types/spaceWeather.ts',
  'src/data/brandAssets.ts',
  'src/data/educationalContent.ts',
  'src/components/DatasetHealthPanel.tsx',
  'src/components/ObservatoryCharts.tsx',
  'src/components/EventTimeline.tsx',
  'src/components/AiExplainerPanel.tsx',
  'src/components/LightRealmEducation.tsx',
  'backend-fastapi/main.py',
  'backend-fastapi/models.py',
  'backend-fastapi/scientific_engine.py',
  'backend-fastapi/swpc_donki_client.py',
  'backend-fastapi/gemini_explainer.py',
  'backend-fastapi/logic_design_engine.py',
  'backend-fastapi/requirements.txt',
  'backend-fastapi/test_api.py',
  'hardware/space_weather_alert_fsm.v',
  'tests/scientificEngine.test.ts',
  'tests/logicDesignEngine.test.ts',
  'tests/historyStore.test.ts',
  'tests/ingestionResilience.test.ts',
  'tests/aiEvaluation.test.ts',
  'tests/apiIntegration.test.ts',
  'tests/spaceWeather.test.ts',
  'tests/packageIntegrity.test.ts',
  'docs/cloud-dynasty-architecture/00-BRAND-IDENTITY/CLOUD_DYNASTY_BRAND_CONSTITUTION.md',
  'docs/cloud-dynasty-architecture/00-BRAND-IDENTITY/design-tokens.css',
  'docs/cloud-dynasty-architecture/00-BRAND-IDENTITY/design-tokens.json',
  'docs/cloud-dynasty-architecture/01-DESIGN-ASSETS/svg/cloud-dynasty-emblem.svg',
  'docs/cloud-dynasty-architecture/02-TEAM-ARCHITECTURE/12_TEAM_CHARTER_AND_RACI.md',
  'docs/cloud-dynasty-architecture/04-DATA-AND-BACKEND/openapi-spec.yaml',
  'docs/cloud-dynasty-architecture/07-PRODUCT-AND-ROADMAP/ARCHITECTURE_AND_PROJECT_MASTERPLAN.md',
];

test('Deliverable ZIP archive includes complete runnable application, SQL migrations, FastAPI parity, engineering docs, and tests', async () => {
  const { buffer, manifest, outputPath } = await buildDeliverablePackage();

  assert.ok(fs.existsSync(outputPath), 'ZIP file must exist in build output directory');
  assert.equal(fs.existsSync('cloud-dynasty-space-weather-package-final.zip'), false, 'No committed ZIP artifact at workspace root');
  assert.ok(buffer.length > 40_000, 'ZIP archive must be non-trivial size');
  assert.equal(manifest.totalFiles, manifest.items.length);

  const zip = await JSZip.loadAsync(buffer);
  for (const entryName of Object.keys(zip.files)) {
    assert.ok(!entryName.endsWith('.zip'), `Recursive ZIP prohibited inside package: ${entryName}`);
    assert.ok(!entryName.endsWith('.sqlite') && !entryName.endsWith('.sqlite-wal'), `Runtime SQLite DB prohibited inside package: ${entryName}`);
    assert.ok(!entryName.startsWith('node_modules/') && !entryName.startsWith('dist/') && !entryName.startsWith('dist-server/'), `Build artifact prohibited inside package: ${entryName}`);
    assert.ok(entryName !== '.env', 'Secret .env file prohibited inside package');
  }

  for (const requiredPath of REQUIRED_REPRODUCIBLE_FILES) {
    const fileObj = zip.file(requiredPath);
    assert.ok(fileObj, `Missing required file in ZIP: ${requiredPath}`);
    const content = await fileObj.async('string');
    assert.ok(content.length > 0, `Empty file in ZIP: ${requiredPath}`);
    assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(content), `Potential hardcoded Google API key detected in ${requiredPath}`);
  }

  const pkg = JSON.parse(await zip.file('package.json')!.async('string')) as { scripts: Record<string, string> };
  const dockerfile = await zip.file('Dockerfile')!.async('string');
  assert.equal(pkg.scripts.start, 'node dist-server/server.mjs', 'package.json start script must match compiled runner CMD');
  assert.ok(dockerfile.includes('CMD ["node", "dist-server/server.mjs"]'));
  assert.ok(!/COPY --from=builder.*\/app\/(src|tests)/.test(dockerfile), 'Runner image must not copy raw src/ or tests/');
});
