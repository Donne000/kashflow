import { Stack } from 'expo-router';
import React from 'react';
import { KycProvider } from '../../lib/kyc';
import { colors } from '../../theme';

/** Parcours de vérification d'identité (écrans 22 à 29). Les photos restent en mémoire jusqu'à l'envoi. */
export default function KycLayout() {
  return (
    <KycProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </KycProvider>
  );
}
