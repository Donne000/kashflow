import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { isOnline, pingApi, subscribeOnline } from '../lib/api';
import { colors, space, type } from '../theme';
import { Button } from './ui';

/**
 * 51 — Hors connexion : s'affiche par-dessus l'app quand le serveur est injoignable,
 * et disparaît tout seul dès que la connexion revient.
 */
export function OfflineScreen() {
  const [offline, setOffline] = useState(!isOnline());
  const [checking, setChecking] = useState(false);

  useEffect(() => subscribeOnline((v) => setOffline(!v)), []);

  // Tant qu'on est hors ligne, on revérifie régulièrement et au retour dans l'app.
  useEffect(() => {
    if (!offline) return;
    const t = setInterval(() => void pingApi(), 8000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void pingApi());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [offline]);

  if (!offline) return null;
  return (
    <View style={styles.wrap}>
      <View style={styles.icon}>
        <Ionicons name="wifi-outline" size={40} color={colors.primary} />
        <View style={styles.slash} />
      </View>
      <Text style={[type.h2, { color: colors.text, textAlign: 'center' }]}>Pas de connexion</Text>
      <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>
        Vérifiez votre connexion internet (données mobiles ou Wi-Fi). Vos opérations en cours sont conservées.
      </Text>
      <Button
        title="Réessayer"
        loading={checking}
        onPress={async () => {
          setChecking(true);
          await pingApi();
          setChecking(false);
        }}
        style={{ alignSelf: 'stretch', marginTop: space.lg }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xxl,
    gap: space.md,
    zIndex: 100,
  },
  icon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.md,
  },
  slash: { position: 'absolute', width: 56, height: 3, backgroundColor: colors.error, transform: [{ rotate: '-45deg' }], borderRadius: 2 },
});
