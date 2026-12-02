import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/**
 * Ouvre une page externe (paiement, reçu, relevé).
 *
 * Sur iPhone (version web), Safari bloque les onglets ouverts après une attente réseau.
 * On ouvre donc un onglet vide tout de suite, au moment du toucher, puis on y charge
 * l'adresse quand le serveur l'a renvoyée. Sur Android/iOS natif : navigateur intégré.
 */
export function prepareBrowser() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return {
      open: (url: string) => WebBrowser.openBrowserAsync(url).then(() => undefined).catch(() => undefined),
      cancel: () => undefined,
    };
  }
  let w: Window | null = null;
  try {
    w = window.open('about:blank', '_blank');
  } catch {
    w = null;
  }
  return {
    open: async (url: string) => {
      if (w && !w.closed) w.location.href = url;
      else window.location.href = url;
    },
    cancel: () => {
      try {
        w?.close();
      } catch {}
    },
  };
}

/** Confirmation oui/non qui marche aussi dans un navigateur (Alert.alert n'y fait rien). */
export function confirmWeb(message: string): boolean {
  return typeof window !== 'undefined' && window.confirm(message);
}
