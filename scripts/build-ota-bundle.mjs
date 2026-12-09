#!/usr/bin/env node
// OTA bundle builder — www/ -> dist/rongin-motion-test-web-<version>.zip + dist/version.json
// ব্যবহার:
//   node scripts/build-ota-bundle.mjs 1.0.1
//   RM_RELEASE_NOTES="নতুন ফিচার..." node scripts/build-ota-bundle.mjs 1.0.1
//   RM_MIN_NATIVE_VERSION=1.0.0 node scripts/build-ota-bundle.mjs 1.0.1
// ভার্সন না দিলে package.json-এর version ধরা হয়।
// zip-এর রুটে index.html থাকে (Capgo updater-এর শর্ত) — www/ ফোল্ডারটা নিজে zip-এ যায় না।
// checksum = zip ফাইলের sha256, version.json-এ লেখা হয়; অ্যাপ ডাউনলোডের সময় মেলায়।
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { ZipArchive } from 'archiver';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

const version = process.argv[2] || process.env.RM_WEB_VERSION;
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('ERROR: ভার্সন দিন — যেমন: node scripts/build-ota-bundle.mjs 1.0.1');
  process.exit(1);
}
const minNativeVersion = process.env.RM_MIN_NATIVE_VERSION || '1.0.0';
const notes = process.env.RM_RELEASE_NOTES || '';
const repo = 'foysalahamad102-devAppQ/rongin-motion-test';
const zipName = `rongin-motion-test-web-${version}.zip`;
const zipUrl = `https://github.com/${repo}/releases/download/v${version}/${zipName}`;

// ১) www/ বানানো — patch স্ক্রিপ্টকে এই ভার্সনটা ধরিয়ে দেওয়া
const patch = spawnSync(
  'node',
  [join(here, 'patch-apk-html.mjs')],
  { cwd: projectRoot, stdio: 'inherit', env: { ...process.env, RM_WEB_VERSION: version } },
);
if (patch.status !== 0) {
  console.error('ERROR: patch স্ক্রিপ্ট ফেইল করেছে — bundle বানানো হয়নি');
  process.exit(patch.status || 1);
}
const wwwDir = join(projectRoot, 'www');
if (!existsSync(join(wwwDir, 'index.html'))) {
  console.error('ERROR: www/index.html পাওয়া যায়নি');
  process.exit(1);
}

// ২) zip বানানো
const distDir = join(projectRoot, 'dist');
mkdirSync(distDir, { recursive: true });
const zipPath = join(distDir, zipName);
await new Promise((resolvePromise, rejectPromise) => {
  const output = createWriteStream(zipPath);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  output.on('close', resolvePromise);
  output.on('error', rejectPromise);
  archive.on('error', rejectPromise);
  archive.pipe(output);
  archive.directory(wwwDir, false); // www/-এর ভেতরের ফাইল zip-এর রুটে
  archive.finalize();
});

// ৩) sha256 + version.json
const zipBuf = readFileSync(zipPath);
// Capgo প্লাগইন bare hex SHA-256 আশা করে — sha256 কোলন prefix থাকলে
// checksum মেলে না, ডাউনলোড চুপচাপ ফেইল করে (v1.0.2 ও v1.2.0 OTA
// এই কারণেই ফোনে আসেনি)। তাই prefix ছাড়া শুধু hex লেখা হয়।
const checksum = createHash('sha256').update(zipBuf).digest('hex');
const versionJson = {
  version,
  url: zipUrl,
  checksum,
  notes,
  minNativeVersion,
};
writeFileSync(join(distDir, 'version.json'), JSON.stringify(versionJson, null, 2) + '\n', 'utf8');

console.log(`bundle: ${zipPath} (${zipBuf.length} bytes)`);
console.log(`checksum: ${checksum}`);
console.log(`version.json -> ${join(distDir, 'version.json')}`);
console.log('পরের ধাপ: GitHub Release-এ zip আপলোড করুন, আর version.json রেপো রুটে বসান।');
console.log('  gh release create v' + version + ' dist/' + zipName + ' --title "v' + version + '"');
