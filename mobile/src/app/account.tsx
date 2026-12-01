import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Header, Screen } from '../components/ui';
import { useAuth } from '../lib/auth';
import { countryByCode } from '../lib/countries';
import { colors, radius, space, type } from '../theme';

/** Informations personnelles (depuis le profil). */
export default function Account() {
  const { user } = useAuth();
  if (!user) return null;
  const rows: [keyof typeof Ionicons.glyphMap, string, string][] = [
    ['person-outline', 'Nom complet', `${user.firstName} ${user.lastName}`],
    ['mail-outline', 'E-mail', user.email],
    ['call-outline', 'Téléphone', user.phone],
    ['flag-outline', 'Pays de résidence', countryByCode(user.country)?.name ?? user.country],
    ['keypad-outline', 'Code PIN', user.hasPin ? 'Défini' : 'Non défini'],
  ];
  return (
    <Screen>
      <Header title="Informations personnelles" />
      <View style={styles.list}>
        {rows.map(([icon, label, value], i) => (
          <View key={label} style={[styles.row, i < rows.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <Ionicons name={icon} size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[type.bodySmall, { color: colors.muted }]}>{label}</Text>
              <Text style={[type.body, { color: colors.text }]}>{value}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={[type.bodySmall, { color: colors.muted }]}>
        Pour modifier votre nom, votre e-mail ou votre numéro, écrivez au support : ces informations sont liées à la vérification de votre
        identité.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
});
