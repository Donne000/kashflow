import { Controller, Get, Headers, Res } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Serveur de mises à jour de l'app mobile (protocole expo-updates v1).
 * Les fichiers sont publiés par GitHub Actions sur la branche « ota » du dépôt ;
 * cette route renvoie simplement le dernier manifeste de la version d'app demandée.
 */
const SOURCE = process.env.OTA_SOURCE_URL ?? 'https://raw.githubusercontent.com/Donne000/kashflow/ota';
const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; body: string | null }>();

async function latestManifest(runtime: string): Promise<string | null> {
  const hit = cache.get(runtime);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
  let body: string | null = null;
  try {
    const res = await fetch(`${SOURCE}/${encodeURIComponent(runtime)}/manifest.json`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) {
      const text = await res.text();
      const parsed = JSON.parse(text) as { runtimeVersion?: string };
      if (parsed.runtimeVersion === runtime) body = text;
    }
  } catch {
    body = hit?.body ?? null;
  }
  cache.set(runtime, { at: Date.now(), body });
  return body;
}

@Controller('updates')
export class UpdatesController {
  @Get('manifest')
  async manifest(
    @Headers('expo-runtime-version') runtime: string | undefined,
    @Headers('expo-platform') platform: string | undefined,
    @Res() res: Response,
  ) {
    res.set({
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'cache-control': 'private, max-age=0',
    });
    // Seule l'app Android est distribuée pour l'instant.
    if (platform !== 'android' || !runtime || !/^[\w.-]{1,40}$/.test(runtime)) {
      return res.status(204).end();
    }
    const body = await latestManifest(runtime);
    if (!body) return res.status(204).end();
    res.type('application/json').send(body);
  }
}
