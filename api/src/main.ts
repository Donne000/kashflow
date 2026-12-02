import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

/** Routes qui reçoivent des photos (KYC, photo de profil) : seules autorisées à envoyer de gros corps. */
const LARGE_BODY_ROUTES = [/^\/v1\/kyc\/?$/, /^\/v1\/me\/avatar\/?$/];
const SMALL_BODY_LIMIT = 100 * 1024;

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  // Render place l'API derrière un proxy : sans ça, toutes les requêtes auraient la même adresse IP
  // et la limite anti-abus bloquerait tout le monde (ou personne).
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // En-têtes de sécurité HTTP (HSTS, anti-clickjacking, anti-sniffing, politique de référent…)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // Les pages HTML servies par l'API (retour de paiement, page sandbox) utilisent un peu de style et de script en ligne.
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
          formAction: ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  // Refuse tôt les corps trop gros hors des routes qui transportent des photos (anti saturation mémoire).
  app.use((req: any, res: any, next: () => void) => {
    const len = Number(req.headers['content-length'] ?? 0);
    if (len > SMALL_BODY_LIMIT && !LARGE_BODY_ROUTES.some((r) => r.test(req.path))) {
      res.status(413).json({ statusCode: 413, message: 'Requête trop volumineuse' });
      return;
    }
    next();
  });

  app.setGlobalPrefix('v1');
  app.useBodyParser('json', { limit: '16mb' });

  // CORS : le tableau de bord admin, la version web pour iPhone (kashflow-app) et le développement local.
  // L'app Android n'est pas concernée (pas de navigateur).
  const allowed = (process.env.CORS_ORIGINS ?? 'https://kashflow-admin.onrender.com,https://kashflow-app.onrender.com')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const dev = process.env.NODE_ENV !== 'production';
  app.enableCors({
    origin: (origin, cb) => {
      if (!origin || allowed.includes(origin) || /^https:\/\/kashflow-app(-[a-z0-9]{2,8})?\.onrender\.com$/.test(origin) || (dev && /^http:\/\/localhost(:\d+)?$/.test(origin))) cb(null, true);
      else cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  console.log(`KASHFLOW API sur http://localhost:${port}/v1`);
}
bootstrap();
