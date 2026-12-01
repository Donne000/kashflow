import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorBanner, Header } from '../components/ui';
import { AppNotification, NotificationsApi } from '../lib/api';
import { colors, radius, space, type } from '../theme';

const ICON: Record<AppNotification['kind'], { name: keyof typeof Ionicons.glyphMap; color: string; bg: string }> = {
  TRANSFER: { name: 'swap-horizontal', color: colors.primary, bg: colors.primarySoft },
  WALLET: { name: 'wallet-outline', color: colors.success, bg: colors.successSoft },
  KYC: { name: 'shield-checkmark-outline', color: colors.info, bg: colors.infoSoft },
  SECURITY: { name: 'lock-closed-outline', color: colors.warning, bg: colors.warningSoft },
  SUPPORT: { name: 'chatbubbles-outline', color: colors.primary, bg: colors.primarySoft },
};

function section(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? "AUJOURD'HUI" : 'PLUS TÔT';
}

/** 30 — Notifications */
export default function Notifications() {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      NotificationsApi.list()
        .then((r) => {
          setItems(r.items);
          if (r.unread > 0) NotificationsApi.readAll().catch(() => undefined);
        })
        .catch((e) => setError(e.message));
    }, []),
  );

  let lastSection = '';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ paddingHorizontal: space.xl }}>
        <Header title="Notifications" />
      </View>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.sm }}>
        <ErrorBanner message={error} />
        {!items && !error ? <ActivityIndicator color={colors.primary} /> : null}
        {items && items.length === 0 ? (
          <Text style={[type.body, { color: colors.muted, textAlign: 'center', marginTop: 40 }]}>Aucune notification.</Text>
        ) : null}
        {items?.map((n) => {
          const sec = section(n.createdAt);
          const header = sec !== lastSection ? sec : null;
          lastSection = sec;
          const ic = ICON[n.kind] ?? ICON.TRANSFER;
          return (
            <View key={n.id} style={{ gap: space.sm }}>
              {header ? <Text style={[type.caption, { color: colors.muted, marginTop: space.sm }]}>{header}</Text> : null}
              <Pressable
                style={[styles.card, !n.readAt && styles.unread]}
                disabled={!n.transferId && n.kind !== 'SUPPORT' && n.kind !== 'WALLET'}
                onPress={() => {
                  if (n.transferId) router.push({ pathname: '/transfer/[id]', params: { id: n.transferId } });
                  else if (n.kind === 'SUPPORT') router.push('/support');
                  else if (n.kind === 'WALLET') router.push('/(tabs)/wallet');
                }}
              >
                <View style={[styles.icon, { backgroundColor: ic.bg }]}>
                  <Ionicons name={ic.name} size={18} color={ic.color} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[type.label, { color: colors.text }]}>{n.title}</Text>
                  <Text style={[type.bodySmall, { color: colors.muted }]}>{n.body}</Text>
                  <Text style={[type.bodySmall, { color: colors.muted, fontSize: 11 }]}>
                    {new Date(n.createdAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unread: { borderColor: colors.primary, borderWidth: 1.5 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
