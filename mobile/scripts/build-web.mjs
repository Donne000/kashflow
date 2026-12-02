// Version web de KASHFLOW pour iPhone : à ouvrir dans Safari puis « Sur l'écran d'accueil ».
// Usage : node scripts/build-web.mjs  →  dossier dist-web prêt à héberger (site statique).
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'dist-web';
execSync(`npx expo export --platform web --output-dir ${OUT} --clear`, { stdio: 'inherit' });

const THEME = '#0F3D3E';
copyFileSync('assets/icon.png', `${OUT}/apple-touch-icon.png`);
copyFileSync('assets/icon.png', `${OUT}/icon-512.png`);

writeFileSync(
  `${OUT}/manifest.webmanifest`,
  JSON.stringify(
    {
      name: 'KASHFLOW',
      short_name: 'KASHFLOW',
      description: "Envoyez de l'argent vers le Mobile Money, à petits frais.",
      lang: 'fr',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: THEME,
      theme_color: THEME,
      icons: [{ src: '/icon-512.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
    },
    null,
    2,
  ),
);

const head = `
    <meta name="theme-color" content="${THEME}" />
    <meta name="description" content="KASHFLOW : envoyez de l'argent vers le Mobile Money, à petits frais." />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="KASHFLOW" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="format-detection" content="telephone=no" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <style>html,body{background:${THEME}}#root{background:#F5F6F2}</style>
  `;

let html = readFileSync(`${OUT}/index.html`, 'utf8');
html = html
  .replace('<html lang="en">', '<html lang="fr">')
  .replace('<meta httpEquiv="X-UA-Compatible" content="IE=edge" />', '')
  .replace(
    'content="width=device-width, initial-scale=1, shrink-to-fit=no"',
    'content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover"',
  )
  .replace('</head>', `${head}</head>`)
  .replace('You need to enable JavaScript to run this app.', 'Activez JavaScript pour utiliser KASHFLOW.');
writeFileSync(`${OUT}/index.html`, html);
console.log(`\n✅ Version web prête dans ${OUT}/`);
