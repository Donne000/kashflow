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
| 2 | Bénéficiaires, devis, transfert, paiement SasPay (Mobile Money, carte, versements automatiques), wallet, historique, suivi, reçu | ✅ (clés SasPay à poser) |
| 3 | Vérification d'identité (KYC), notifications, API d'administration (statistiques, KYC, versements manuels) | ✅ — dashboard admin web ⏳ |
| 4 | APK Android, mise en production, documentation | ⏳ |

## En ligne

- API : **https://kashflow-api-j6nb.onrender.com/v1** (Render, offre gratuite : le serveur s'endort après 15 min sans visite, le premier appel peut prendre ~50 s).
- Paiements : mode test (`PAYMENT_PROVIDER=sandbox`) tant que les clés SasPay ne sont pas posées.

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
| GET / POST | `/beneficiaries` 🔒 | Liste / ajout de bénéficiaires (Mobile Money, banque, espèces) |
| DELETE | `/beneficiaries/:id` 🔒 | Suppression (logique) |
| GET / POST | `/transfers` 🔒 | Historique (filtres) / création avec devis figé |
| GET | `/transfers/:id` 🔒 | Détail et suivi |
| POST | `/transfers/:id/confirm` 🔒 | PIN + paiement (carte, Mobile Money ou wallet) |
| POST | `/transfers/:id/cancel` 🔒 | Annulation tant que non payé |
| GET | `/wallet` 🔒 | Solde et mouvements |
| POST | `/wallet/topup` 🔒 | Recharge |
| POST | `/webhooks/:provider` | Notifications signées du prestataire de paiement |
| GET / POST | `/kyc` 🔒 | État / envoi du dossier d'identité |
| GET | `/notifications` 🔒 | Notifications (+ `POST /notifications/read-all`) |
| GET | `/admin/stats`, `/admin/users`, `/admin/kyc`, `/admin/transfers` 👑 | Pilotage |
| POST | `/admin/kyc/:id/approve` · `/reject` 👑 | Décision sur un dossier d'identité |
| POST | `/admin/transfers/:id/delivered` · `/failed` 👑 | Clôture d'un versement fait à la main (échec = remboursement) |

👑 = compte administrateur (`npm run make-admin -- email@exemple.com`).

🔒 = en-tête `Authorization: Bearer <accessToken>`.

### Sécurité en place

- Mots de passe et PIN hachés (bcrypt, coût 12) ; codes SMS et jetons stockés uniquement sous forme d'empreinte (HMAC-SHA256).
- Codes SMS : 6 chiffres, 10 minutes de validité, 5 essais maximum, usage unique.
- Jeton d'accès 15 min ; jeton de rafraîchissement 30 jours, à usage unique (rotation).
- Limitation du nombre de requêtes par route (inscription, connexion, codes, PIN).
- Messages identiques que le compte existe ou non (connexion, mot de passe oublié).
- Code PIN bloqué 15 min après 5 erreurs.
- Montants stockés en centimes (entiers), devis figé à la création du transfert (valable 30 min).
- Wallet tenu en grand livre (le solde est la somme des écritures) ; débit sous verrou par utilisateur.
- Chaque notification de paiement est idempotente : un webhook reçu deux fois ne crédite jamais deux fois.
- Versement échoué → remboursement automatique sur le wallet.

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

## Paiements

`PAYMENT_PROVIDER` choisit le prestataire :

- `sandbox` (par défaut) : **mode test intégré**, aucun argent réel. Le paiement ouvre une page « Simuler un paiement réussi / un refus ». Le versement réussit automatiquement (un numéro finissant par `0000` simule un échec, remboursé sur le wallet).
- `saspay` : **SasPay** ([docs.saspay.me](https://docs.saspay.me)), prestataire principal.
  - Mobile Money : `POST /payments/softpay/` (push sur le téléphone ; redirection pour Wave / Orange Money).
  - Carte : page de paiement hébergée `POST /checkout-sessions/`.
  - Versement au bénéficiaire **automatique** : `POST /payouts/initialize/` (frais à la charge de KASHFLOW, le bénéficiaire reçoit le montant annoncé).
  - Webhooks signés (`X-Webhook-Signature` = HMAC-SHA256 de `timestamp.corps`, 5 min de tolérance) + vérification de statut en secours si un webhook se perd.
  - Montants encaissés en F CFA ; clé d'idempotence = identifiant du paiement KASHFLOW.
- `ikeepay` : module de réserve (accès API iKeePay non activé).

### Mettre SasPay en service

1. Dans SasPay, créer une application **KASHFLOW** (séparée de DDSTORE), passer en **mode Sandbox** et générer une clé `sk_test_…` de portée « Encaissement et décaissement ».
2. Sur Render, renseigner `PAYMENT_PROVIDER=saspay`, `SASPAY_SECRET_KEY`, `PUBLIC_API_URL`.
3. Dans SasPay → **Webhooks**, créer l'URL `https://<api>/v1/webhooks/saspay`, puis copier le secret affiché (une seule fois) dans `SASPAY_WEBHOOK_SECRET`.
4. Dans SasPay → **Développeur → IP Whitelist**, ajouter les IP sortantes du service Render (onglet *Connect → Outbound* du service) : obligatoire pour les versements.
5. Tester, puis remplacer la clé par une `sk_live_…`.

Variables optionnelles : `SASPAY_NETWORK_MAP` (JSON, ex. `{"TMONEY_TG":"tmoney_tg"}`) si un code réseau diffère de `opérateur_pays` ; `SASPAY_PAYOUTS_ENABLED=false` pour verser à la main.

Limite connue : Orange Money Côte d'Ivoire exige un code OTP composé avant le paiement, non géré dans l'app pour l'instant.

## Cadre légal

Faire circuler l'argent de tiers est une activité réglementée (agrément d'établissement de paiement en Europe, BCEAO en zone UEMOA). Avant une ouverture au public, prévoir le cadre légal ou un partenaire agréé.
