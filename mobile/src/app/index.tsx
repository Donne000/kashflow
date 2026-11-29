import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LogoMark } from '../components/Logo';
import { useAuth } from '../lib/auth';
import { colors, fonts, type } from '../theme';

/** 01 — Splash : affiché pendant la restauration de la session, puis redirection. */
export default function Splash() {
  const { ready, user, onboarded } = useAuth();
  const [minDelayDone, setMinDelayDone] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMinDelayDone(true), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!ready || !minDelayDone) return;
    if (user) router.replace('/(tabs)/home');
    else if (onboarded) router.replace('/welcome');
    else router.replace('/onboarding');
  }, [ready, minDelayDone, user, onboarded]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={[styles.circle, { top: -90, right: -110, width: 300, height: 300 }]} />
      <View style={[styles.circle, { bottom: -120, left: -120, width: 280, height: 280 }]} />
      <View style={styles.center}>
        <LogoMark size={84} background={colors.primary2} />
        <Text style={styles.brand}>kashflow</Text>
        <Text style={styles.tagline}>Envoyez. Connectez des vies.</Text>
      </View>
      <View style={styles.loader}>
        <View style={styles.loaderFill} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, overflow: 'hidden' },
  circle: { position: 'absolute', borderRadius: 999, backgroundColor: colors.primary2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  brand: { fontFamily: fonts.bold, fontSize: 30, color: '#FFFFFF', marginTop: 8 },
  tagline: { ...type.body, color: colors.onPrimaryMuted },
  loader: {
    position: 'absolute',
    bottom: 90,
    alignSelf: 'center',
    width: 56,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary2,
  },
  loaderFill: { width: 28, height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
