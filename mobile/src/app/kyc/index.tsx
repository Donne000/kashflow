import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Header, IconBadge, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { colors, radius, space, type } from '../../theme';

const STEPS = [
  { n: 1, title: 'Informations personnelles', sub: 'Nom, date de naissance, adresse' },
  { n: 2, title: "Pièce d'identité", sub: 'Passeport ou carte d’identité' },
  { n: 3, title: 'Selfie', sub: "Pour confirmer que c'est bien vous" },
];

/** 22 — Vérification d'identité */
export default function KycIntro() {
  const { user, reloadUser } = useAuth();
  useFocusEffect(
    useCallback(() => {
      reloadUser().catch(() => undefined);
    }, [reloadUser]),
  );

  if (user && user.kycStatus !== 'NONE' && user.kycStatus !== 'REJECTED') {
    // Dossier déjà envoyé : on montre son état.
    return <Redirect href="/kyc/status" />;
  }

  return (
    <Screen footer={<Button title="Commencer" onPress={() => router.push('/kyc/info')} />}>
      <Header title="Vérification d'identité" />
      <View style={{ marginTop: space.xl, gap: space.md }}>
        <IconBadge name="id-card-outline" />
        <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.md }]}>Vérifions votre identité</Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
          Obligatoire pour envoyer de l'argent.{'\n'}Cela prend environ 3 minutes.
        </Text>
      </View>
      <View style={{ gap: space.sm }}>
        {STEPS.map((s) => (
          <View key={s.n} style={styles.step}>
            <View style={styles.num}>
              <Text style={[type.label, { color: colors.primary }]}>{s.n}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.text }]}>{s.title}</Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>{s.sub}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, alignItems: 'center' }}>
        <Ionicons name="lock-closed" size={12} color={colors.muted} />
        <Text style={[type.bodySmall, { color: colors.muted }]}>Vos documents sont transmis de façon sécurisée et servent uniquement à vérifier votre identité.</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  num: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
