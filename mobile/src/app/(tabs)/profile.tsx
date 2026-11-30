import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureImage } from '../../components/ImageCapture';
import { Avatar, Button, ErrorBanner } from '../../components/ui';
import { AuthApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { countryByCode } from '../../lib/countries';
import { colors, radius, space, type } from '../../theme';

const KYC_LABEL = {
  NONE: { text: 'Identité non vérifiée', color: colors.warning, bg: colors.warningSoft },
  PENDING: { text: 'Vérification en cours', color: colors.warning, bg: colors.warningSoft },
  VERIFIED: { text: 'Identité vérifiée', color: colors.success, bg: colors.successSoft },
  REJECTED: { text: 'Vérification refusée', color: colors.error, bg: colors.errorSoft },
} as const;

/** 47 — Profil (version étape 1 : informations du compte et déconnexion) */
export default function Profile() {
  const { user, signOut, reloadUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;
  const kyc = KYC_LABEL[user.kycStatus];

  const pick = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      // Photo carrée, réduite à 512 px : légère et nette.
      const img = await captureImage({ source, front: source === 'camera', square: true, maxWidth: 512 });
      if (!img) return;
      setBusy(true);
      await AuthApi.setAvatar(img);
      await reloadUser();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await AuthApi.deleteAvatar();
      await reloadUser();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const changePhoto = () => {
    if (Platform.OS === 'web') return pick('library');
    const buttons: { text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }[] = [
      { text: 'Choisir dans la galerie', onPress: () => pick('library') },
      { text: 'Prendre une photo', onPress: () => pick('camera') },
    ];
    if (user.avatar) buttons.push({ text: 'Supprimer la photo', style: 'destructive', onPress: remove });
    else buttons.push({ text: 'Annuler', style: 'cancel' });
    Alert.alert('Photo de profil', 'Choisissez une photo depuis votre téléphone.', buttons, { cancelable: true });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.xl }}>
        <Text style={[type.h1, { color: colors.text }]}>Profil</Text>
        <View style={styles.card}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Changer la photo de profil" hitSlop={6}>
            <Avatar initials={(user.firstName[0] + user.lastName[0]).toUpperCase()} color={colors.primary} size={72} uri={user.avatar} />
            <View style={styles.camera}>
              {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={14} color="#FFFFFF" />}
            </View>
          </Pressable>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.h3, { color: colors.text }]}>
              {user.firstName} {user.lastName}
            </Text>
            <View style={[styles.badge, { backgroundColor: kyc.bg }]}>
              <Text style={[type.caption, { color: kyc.color }]}>{kyc.text}</Text>
            </View>
          </View>
        </View>
        <ErrorBanner message={error} />
        <View style={styles.list}>
          <Row icon="mail-outline" label="Email" value={user.email} />
          <Row icon="call-outline" label="Téléphone" value={user.phone} />
          <Row
            icon="flag-outline"
            label="Pays de résidence"
            value={countryByCode(user.country)?.name ?? user.country}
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
  camera: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
