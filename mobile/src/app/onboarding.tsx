import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  GlobeIllustration,
  RateIllustration,
  ShieldIllustration,
} from '../components/Illustrations';
import { Button, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { colors, radius, space, type } from '../theme';

const SLIDES = [
  {
    title: "Envoyez de l'argent\npartout, simplement",
    text: "Vers le Bénin, la Côte d'Ivoire, le Sénégal\net d'autres pays, en quelques étapes.",
    Art: GlobeIllustration,
  },
  {
    title: 'Des frais clairs,\nun taux transparent',
    text: 'Vous voyez exactement ce que votre proche\nreçoit avant de valider. Aucun frais caché.',
    Art: RateIllustration,
  },
  {
    title: 'Vos envois\nprotégés',
    text: 'Vérification d’identité, code PIN et suivi\nen temps réel de chaque transfert.',
    Art: ShieldIllustration,
  },
];

/** 15 / 02 / 16 — Onboarding (3 écrans) */
export default function Onboarding() {
  const { setOnboarded } = useAuth();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;

  const finish = async () => {
    await setOnboarded();
    router.replace('/welcome');
  };

  return (
    <Screen
      scroll={false}
      footer={<Button title={last ? 'Commencer' : 'Suivant'} onPress={() => (last ? finish() : setI(i + 1))} />}
    >
      <View style={styles.top}>
        <Pressable onPress={finish} hitSlop={10} accessibilityRole="button">
          <Text style={styles.skip}>Passer</Text>
        </Pressable>
      </View>
      <View style={styles.art}>
        <slide.Art />
      </View>
      <View style={{ gap: space.md, marginTop: space.lg }}>
        <Text style={styles.title}>{slide.title}</Text>
        <Text style={styles.text}>{slide.text}</Text>
      </View>
      <View style={styles.dots}>
        {SLIDES.map((_, k) => (
          <View key={k} style={[styles.dot, k === i && styles.dotActive]} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-end', height: 32, justifyContent: 'center' },
  skip: { ...type.label, color: colors.muted },
  art: {
    marginTop: space.lg,
    aspectRatio: 1.1,
    borderRadius: radius.xxl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...type.h2, color: colors.text, textAlign: 'center' },
  text: { ...type.body, color: colors.muted, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 'auto', marginBottom: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 22, backgroundColor: colors.primary },
});
