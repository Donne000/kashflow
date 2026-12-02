// Version web de KASHFLOW pour iPhone : à ouvrir dans Safari puis « Sur l'écran d'accueil ».
// Usage : node scripts/build-web.mjs  →  dossier dist-web prêt à héberger (site statique).
import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'dist-web';
execSync(`npx expo export --platform web --output-dir ${OUT} --clear`, { stdio: 'inherit' });

const THEME = '#0F3D3E';
copyFileSync('assets/icon.png', `${OUT}/apple-touch-icon.png`);
copyFileSync('assets/icon.png', `${OUT}/icon-512.png`);
// Drapeaux : Windows n'affiche pas les drapeaux emoji (il montre « BJ », « FR »…).
// Police Twemoji Country Flags (graphismes Twemoji, CC-BY 4.0) branchée sur les seuls caractères de drapeaux.
copyFileSync('scripts/web/TwemojiCountryFlags.woff2', `${OUT}/flags.woff2`);
const FLAG_FAMILIES = ['Inter_400Regular', 'Inter_500Medium', 'Inter_600SemiBold', 'Inter_700Bold', 'Inter_800ExtraBold', 'KashflowFlags'];
const flagFaces = FLAG_FAMILIES.map(
  (f) => `@font-face{font-family:"${f}";src:url(/flags.woff2) format("woff2");unicode-range:U+1F1E6-1F1FF,U+1F3F4,U+E0062-E007F;font-display:swap}`,
).join('');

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
    <style>${flagFaces}
      html,body{background:${THEME};-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;overscroll-behavior:none}
      #root{background:#F5F6F2;width:100%}
      body,input,textarea{font-family:KashflowFlags,system-ui,-apple-system,sans-serif}
      /* Tablette et ordinateur : l'app reste au format téléphone, centrée. */
      @media (min-width:600px){
        body{background:radial-gradient(circle at 30% 20%,#1d5a5b 0,${THEME} 55%,#0a2a2b 100%)}
        #root{max-width:480px;margin:0 auto;box-shadow:0 0 0 1px rgba(255,255,255,.08),0 30px 90px rgba(0,0,0,.45)}
      }
      @media (min-width:900px) and (min-height:720px){
        body{display:flex;align-items:center;justify-content:center}
        #root{flex:0 0 auto;height:min(calc(100vh - 48px),932px);border-radius:32px;overflow:hidden}
      }
    </style>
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
