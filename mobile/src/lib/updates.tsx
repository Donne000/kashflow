import * as Updates from 'expo-updates';
import { useEffect } from 'react';

/**
 * Mises à jour sans réinstallation : au démarrage, l'app demande au serveur
 * s'il existe une nouvelle version. Si elle arrive dans les premières secondes,
 * l'app redémarre tout de suite dessus ; sinon elle sera appliquée au prochain lancement.
 */
const STARTED_AT = Date.now();
const RELOAD_WINDOW_MS = 12_000;

export function UpdateWatcher() {
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable || cancelled) return;
        const result = await Updates.fetchUpdateAsync();
        if (result.isNew && !cancelled && Date.now() - STARTED_AT < RELOAD_WINDOW_MS) {
          await Updates.reloadAsync();
        }
      } catch {
        // Serveur endormi ou pas de réseau : on réessaiera au prochain lancement.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
