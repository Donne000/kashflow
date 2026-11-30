import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { NotificationsApi } from './api';
import { useAuth } from './auth';

/**
 * Notifications sur le téléphone, avec son.
 * L'app vérifie régulièrement les nouvelles notifications du serveur (argent reçu, paiement confirmé,
 * identité validée…) et les affiche dans la barre de notifications avec la sonnerie du téléphone.
 */
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

const CHANNEL = 'kashflow';
const POLL_MS = 20_000;

async function prepare() {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Transferts et paiements',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#F5B841',
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** À placer une fois dans l'app : surveille les notifications tant qu'un utilisateur est connecté. */
export function NotificationWatcher() {
  const { user } = useAuth();
  const seen = useRef<Set<string> | null>(null);
  const allowed = useRef(false);

  useEffect(() => {
    if (!user) {
      seen.current = null;
      return;
    }
    let stopped = false;

    const check = async () => {
      try {
        const n = await NotificationsApi.list();
        // Premier passage : on mémorise l'existant sans faire sonner.
        if (!seen.current) {
          seen.current = new Set(n.items.map((i) => i.id));
          return;
        }
        const fresh = n.items.filter((i) => !i.readAt && !seen.current!.has(i.id));
        for (const item of fresh.reverse()) {
          seen.current.add(item.id);
          if (allowed.current) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: item.title,
                body: item.body,
                sound: 'default',
                data: { transferId: item.transferId },
                ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
              } as Notifications.NotificationContentInput,
              trigger: null,
            });
          }
        }
      } catch {
        // Hors ligne : on réessaiera au prochain tour.
      }
    };

    prepare()
      .then((ok) => (allowed.current = ok))
      .catch(() => undefined)
      .finally(check);
    const timer = setInterval(() => !stopped && check(), POLL_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());

    // Toucher la notification ouvre le transfert concerné
    const tap =
      Platform.OS === 'web'
        ? null
        : Notifications.addNotificationResponseReceivedListener((r) => {
            const id = r.notification.request.content.data?.transferId as string | undefined;
            router.push(id ? `/transfer/${id}` : '/notifications');
          });

    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
      tap?.remove();
    };
  }, [user]);

  return null;
}
