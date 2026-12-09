import { buildDeliverablePackage } from './packageBuilder.js';

async function main() {
  const { manifest, outputPath } = await buildDeliverablePackage();
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      event: 'package_built',
      outputPath,
      totalFiles: manifest.totalFiles,
      totalSizeBytes: manifest.totalSizeBytes,
    })
  );
}

main().catch((err) => {
  console.error('Failed to build deliverable package:', err);
  process.exit(1);
});
