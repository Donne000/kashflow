import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { RESIDENCE_COUNTRIES } from '../../lib/countries';
import { colors, radius, space, type } from '../../theme';

const KYC_LABEL = {
  NONE: { text: 'Identité non vérifiée', color: colors.warning, bg: colors.warningSoft },
  PENDING: { text: 'Vérification en cours', color: colors.warning, bg: colors.warningSoft },
  VERIFIED: { text: 'Identité vérifiée', color: colors.success, bg: colors.successSoft },
  REJECTED: { text: 'Vérification refusée', color: colors.error, bg: colors.errorSoft },
} as const;

/** 47 — Profil (version étape 1 : informations du compte et déconnexion) */
export default function Profile() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  const kyc = KYC_LABEL[user.kycStatus];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.xl }}>
        <Text style={[type.h1, { color: colors.text }]}>Profil</Text>
        <View style={styles.card}>
          <Avatar initials={(user.firstName[0] + user.lastName[0]).toUpperCase()} color={colors.primary} size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.h3, { color: colors.text }]}>
              {user.firstName} {user.lastName}
            </Text>
            <View style={[styles.badge, { backgroundColor: kyc.bg }]}>
              <Text style={[type.caption, { color: kyc.color }]}>{kyc.text}</Text>
            </View>
          </View>
        </View>
        <View style={styles.list}>
          <Row icon="mail-outline" label="Email" value={user.email} />
          <Row icon="call-outline" label="Téléphone" value={user.phone} />
          <Row
            icon="flag-outline"
            label="Pays de résidence"
            value={RESIDENCE_COUNTRIES.find((c) => c.code === user.country)?.name ?? user.country}
          />
          <Row icon="keypad-outline" label="Code PIN" value={user.hasPin ? 'Défini' : 'Non défini'} last />
        </View>
        <Button
          title="Se déconnecter"
          variant="secondary"
          onPress={async () => {
            await signOut();
            router.replace('/welcome');
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  icon,
  label,
  value,
  last,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
      <Ionicons name={icon} size={20} color={colors.primary} />
      <Text style={[type.body, { color: colors.muted, flex: 1 }]}>{label}</Text>
      <Text style={[type.body, { color: colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  list: { borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
});
