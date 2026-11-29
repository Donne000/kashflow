# KASHFLOW

Application de transfert d'argent Europe → Afrique, réalisée à partir des maquettes Figma « KASHFLOW — Maquettes mobile ».
Projet Blessmax Digital.

```
kashflow/
├── api/       API REST — NestJS + PostgreSQL (Drizzle ORM)
├── mobile/    Application mobile — React Native / Expo (Android, iOS, aperçu web)
└── render.yaml  Déploiement de l'API + base de données sur Render
```

## Avancement

| Étape | Contenu | État |
|---|---|---|
| 1 | Design system, onboarding, inscription, vérification SMS (OTP), connexion, mot de passe oublié, code PIN, accueil, profil | ✅ |
| 2 | Bénéficiaires, devis, transfert, paiement iKeePay (Mobile Money), wallet, historique, reçu | ⏳ |
| 3 | Vérification d'identité (KYC), notifications, statistiques, support, paramètres, dashboard admin | ⏳ |
| 4 | APK Android, mise en production, documentation | ⏳ |

## API (`api/`)

### Lancer en local

Prérequis : Node 22, PostgreSQL.

```bash
cd api
cp .env.example .env          # puis remplir DATABASE_URL et JWT_SECRET (openssl rand -hex 32)
npm install
npm run build
npm run migrate               # crée les tables
npm start                     # http://localhost:3000/v1
```

En développement, `SMS_PROVIDER=console` : les codes de vérification s'affichent dans les logs du serveur au lieu d'être envoyés par SMS.

### Tests

API lancée avec ses logs redirigés dans `api.log` :

```bash
node dist/main.js > api.log 2>&1 &
npm test
```

### Endpoints (préfixe `/v1`)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/health` | État du service |
| POST | `/auth/register` | Inscription → envoie un code SMS |
| POST | `/auth/verify-phone` | Valide le code → renvoie les jetons |
| POST | `/auth/resend-otp` | Renvoie un code (1 / minute) |
| POST | `/auth/login` | Connexion par email **ou** téléphone |
| POST | `/auth/forgot-password` | Code de réinitialisation par SMS |
| POST | `/auth/reset-password` | Nouveau mot de passe (révoque les sessions) |
| POST | `/auth/refresh` | Nouveau jeton d'accès (jeton de rafraîchissement à usage unique) |
| POST | `/auth/logout` | Révoque la session |
| POST | `/auth/pin` 🔒 | Définit le code PIN de confirmation |
| POST | `/auth/pin/verify` 🔒 | Vérifie le code PIN |
| GET | `/me` 🔒 | Profil de l'utilisateur connecté |
| GET | `/corridors` | Pays de destination et modes de réception |
| GET | `/quote?amount=100&currency=XOF` | Devis : taux, frais, montant reçu |

🔒 = en-tête `Authorization: Bearer <accessToken>`.

### Sécurité en place

- Mots de passe et PIN hachés (bcrypt, coût 12) ; codes SMS et jetons stockés uniquement sous forme d'empreinte (HMAC-SHA256).
- Codes SMS : 6 chiffres, 10 minutes de validité, 5 essais maximum, usage unique.
- Jeton d'accès 15 min ; jeton de rafraîchissement 30 jours, à usage unique (rotation).
- Limitation du nombre de requêtes par route (inscription, connexion, codes, PIN).
- Messages identiques que le compte existe ou non (connexion, mot de passe oublié).

### Déployer sur Render

1. Pousser ce dépôt sur GitHub.
2. Sur Render : **New → Blueprint**, choisir le dépôt. `render.yaml` crée la base PostgreSQL et l'API, génère `JWT_SECRET` et lance les migrations à chaque déploiement.
3. L'URL publique ressemble à `https://kashflow-api.onrender.com/v1`.

## Application mobile (`mobile/`)

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://<IP-de-ton-PC>:3000/v1 npx expo start
```

Scanner le QR code avec **Expo Go** sur Android. Sur téléphone, `localhost` ne marche pas : utiliser l'IP locale du PC ou l'URL Render.

Écrans de l'étape 1 (numéros de la maquette Figma) : 01 Splash · 15/02/16 Onboarding · 17 Bienvenue · 18 Inscription · 19 Vérification du téléphone · 03 Connexion · 20 Mot de passe oublié · 21 Nouveau mot de passe · Création du code PIN · 04 Accueil · Profil.

Le design system (`src/theme.ts`) reprend la page « 04 — Design System » : couleurs, typographie Inter, espacements et rayons.

## Paiements (étape 2)

Encaissement via **iKeePay** (Mobile Money, 50+ opérateurs africains). Les clés restent côté serveur (variables d'environnement Render), jamais dans l'application. Chaque paiement est confirmé par webhook signé avant tout crédit.

> Faire circuler l'argent de tiers est une activité réglementée (agrément d'établissement de paiement en Europe, BCEAO en zone UEMOA). Avant une ouverture au public, prévoir le cadre légal ou un partenaire agréé.
