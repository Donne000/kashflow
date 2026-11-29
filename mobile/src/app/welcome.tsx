import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogoMark } from '../components/Logo';
import { Button } from '../components/ui';
import { colors, space, type } from '../theme';

/** 17 — Bienvenue */
export default function Welcome() {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.circle} />
      <View style={styles.content}>
        <LogoMark size={44} background={colors.primary2} />
        <View style={{ marginTop: 'auto', gap: space.md }}>
          <Text style={styles.headline}>
            Envoyez.{'\n'}
            <Text style={{ color: colors.accent }}>Connectez</Text>
            {'\n'}des vies.
          </Text>
          <Text style={styles.sub}>Des transferts transparents entre l'Europe et l'Afrique.</Text>
        </View>
        <View style={{ gap: space.md, marginTop: space.xxxl }}>
          <Button title="Créer un compte" variant="accent" onPress={() => router.push('/register')} />
          <Button title="Se connecter" variant="outlineLight" onPress={() => router.push('/login')} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, overflow: 'hidden' },
  circle: {
    position: 'absolute',
    top: -60,
    right: -140,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: colors.primary2,
  },
  content: { flex: 1, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.lg },
  headline: { ...type.display, color: '#FFFFFF' },
  sub: { ...type.body, color: colors.onPrimaryMuted },
});
