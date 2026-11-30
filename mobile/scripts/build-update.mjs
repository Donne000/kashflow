// Prépare une mise à jour « sans réinstallation » (protocole expo-updates v1).
// Usage : node scripts/build-update.mjs <dossier export> <dossier sortie> <url de base>
// Entrée : le résultat de `npx expo export --platform android`.
// Sortie : <sortie>/<runtime>/<updateId>/... (fichiers) et <sortie>/<runtime>/manifest.json.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const [exportDir, outDir, baseUrl] = process.argv.slice(2);
if (!exportDir || !outDir || !baseUrl) {
  console.error('Usage : build-update.mjs <export> <sortie> <url de base>');
  process.exit(1);
}

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  svg: 'image/svg+xml', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
  json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav',
};

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest();
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
const uuidFrom = (hex) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;

const expoConfig = JSON.parse(
  execFileSync('npx', ['expo', 'config', '--json', '--type', 'public'], { encoding: 'utf8' }),
);
const runtimeVersion =
  typeof expoConfig.runtimeVersion === 'string' ? expoConfig.runtimeVersion : expoConfig.version;

const metadataRaw = fs.readFileSync(path.join(exportDir, 'metadata.json'));
const metadata = JSON.parse(metadataRaw.toString());
const files = metadata.fileMetadata.android;
const updateId = uuidFrom(sha256(metadataRaw).toString('hex'));

const updateDir = path.join(outDir, runtimeVersion, updateId);
const urlBase = `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(runtimeVersion)}/${updateId}`;

function asset(relPath, ext, isLaunch) {
  const buf = fs.readFileSync(path.join(exportDir, relPath));
  const dest = path.join(updateDir, relPath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(exportDir, relPath), dest);
  return {
    hash: b64url(sha256(buf)),
    key: md5(buf),
    fileExtension: `.${isLaunch ? 'bundle' : ext}`,
    contentType: isLaunch ? 'application/javascript' : MIME[ext] ?? 'application/octet-stream',
    url: `${urlBase}/${relPath.split(path.sep).join('/')}`,
  };
}

const manifest = {
  id: updateId,
  createdAt: new Date().toISOString(),
  runtimeVersion,
  launchAsset: asset(files.bundle, 'bundle', true),
  assets: files.assets.map((a) => asset(a.path, a.ext, false)),
  metadata: {},
  extra: { expoClient: expoConfig },
};

fs.writeFileSync(path.join(outDir, runtimeVersion, 'manifest.json'), JSON.stringify(manifest));
console.log(`Mise à jour ${updateId} prête (version d'app ${runtimeVersion}, ${manifest.assets.length} fichiers).`);
