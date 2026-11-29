import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space, type } from '../theme';

/** Écran temporaire pour les onglets livrés aux étapes suivantes. */
export function ComingSoon({ title, icon }: { title: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ padding: space.xl }}>
        <Text style={[type.h1, { color: colors.text }]}>{title}</Text>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl }}>
        <Ionicons name={icon} size={40} color={colors.muted} />
        <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>Bientôt disponible.</Text>
      </View>
    </SafeAreaView>
  );
}
