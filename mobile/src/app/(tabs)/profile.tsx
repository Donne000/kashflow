import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureImage } from '../../components/ImageCapture';
import { Avatar, ErrorBanner } from '../../components/ui';
import { AuthApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { colors, radius, space, type } from '../../theme';

const KYC_LABEL = {
  NONE: { text: 'Identité non vérifiée', color: colors.warning, bg: colors.warningSoft },
  PENDING: { text: 'Vérification en cours', color: colors.warning, bg: colors.warningSoft },
  VERIFIED: { text: 'Identité vérifiée', color: colors.success, bg: colors.successSoft },
  REJECTED: { text: 'Vérification refusée', color: colors.error, bg: colors.errorSoft },
} as const;

/** 47 — Profil */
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
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }}>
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
        <Text style={[type.caption, { color: colors.muted }]}>MON COMPTE</Text>
        <View style={styles.list}>
          <Row icon="person-outline" label="Informations personnelles" onPress={() => router.push('/account')} />
          <Row
            icon="shield-checkmark-outline"
            label="Vérification d'identité"
            value={kyc.text}
            onPress={() => router.push(user.kycStatus === 'NONE' || user.kycStatus === 'REJECTED' ? '/kyc' : '/kyc/status')}
          />
          <Row icon="people-outline" label="Bénéficiaires" onPress={() => router.push('/beneficiaries')} />
          <Row icon="bar-chart-outline" label="Statistiques" onPress={() => router.push('/stats')} />
          <Row icon="notifications-outline" label="Notifications" onPress={() => router.push('/notifications')} last />
        </View>
        <Text style={[type.caption, { color: colors.muted }]}>SÉCURITÉ</Text>
        <View style={styles.list}>
          <Row icon="lock-closed-outline" label="Paramètres et sécurité" onPress={() => router.push('/security')} last />
        </View>
        <Text style={[type.caption, { color: colors.muted }]}>AIDE</Text>
        <View style={styles.list}>
          <Row icon="help-circle-outline" label="Centre d'aide" onPress={() => router.push('/help')} />
          <Row icon="chatbubbles-outline" label="Discuter avec le support" onPress={() => router.push('/support')} last />
        </View>
        <Pressable
          style={styles.logout}
          onPress={async () => {
            await signOut();
            router.replace('/welcome');
          }}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={[type.label, { color: colors.error }]}>Se déconnecter</Text>
        </Pressable>
        <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
          KASHFLOW · version {Constants.expoConfig?.version ?? '1.0.0'}
          {Updates.updateId ? ` · ${Updates.updateId.slice(0, 8)}` : ''}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  icon,
  label,
  value,
  last,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.row, !last && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={[type.body, { color: colors.text, flex: 1 }]}>{label}</Text>
      {value ? (
        <Text style={[type.bodySmall, { color: colors.muted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  rowIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.md },
});
