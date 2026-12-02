import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorBanner } from '../../components/ui';
import { MoneyApi, WalletEntry, PendingTopup } from '../../lib/api';
import { dayLabel, eur } from '../../lib/format';
import { colors, fonts, radius, space, type } from '../../theme';

const ENTRY = {
  TOPUP: { label: 'Recharge', icon: 'arrow-down' as const, color: colors.success },
  REFUND: { label: 'Remboursement', icon: 'refresh' as const, color: colors.success },
  TRANSFER_DEBIT: { label: 'Envoi payé avec le wallet', icon: 'arrow-up' as const, color: colors.text },
  SALE: { label: 'Paiement reçu d’un client', icon: 'cash-outline' as const, color: colors.success },
  WITHDRAWAL: { label: 'Retrait Mobile Money', icon: 'phone-portrait-outline' as const, color: colors.text },
  WITHDRAWAL_REFUND: { label: 'Retrait non versé (remboursé)', icon: 'refresh' as const, color: colors.success },
};

/** 42 — Wallet */
export default function Wallet() {
  const narrow = Math.min(useWindowDimensions().width, 480) < 375;
  const [balance, setBalance] = useState<number | null>(null);
  const [entries, setEntries] = useState<WalletEntry[]>([]);
  const [pending, setPending] = useState<PendingTopup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      MoneyApi.wallet()
        .then((w) => {
          setBalance(w.balance);
          setEntries(w.entries);
          setPending(w.pending ?? []);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, gap: space.xl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
      >
        <Text style={[type.h1, { color: colors.text }]}>Wallet</Text>
        <View style={styles.card}>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>Solde disponible</Text>
          <Text style={styles.balance}>{balance == null ? '—' : eur(balance)}</Text>
          <View style={{ flexDirection: 'row', gap: narrow ? space.sm : space.md, marginTop: space.md }}>
            <Pressable style={[styles.btn, narrow && styles.btnNarrow, { backgroundColor: colors.accent }]} onPress={() => router.push('/wallet-topup')}>
              <Ionicons name="add" size={18} color={colors.text} />
              <Text style={[type.label, { color: colors.text }]}>Recharger</Text>
            </Pressable>
            <Pressable style={[styles.btn, narrow && styles.btnNarrow, { backgroundColor: colors.primary2 }]} onPress={() => router.push('/receive')}>
              <Ionicons name="qr-code-outline" size={18} color="#FFFFFF" />
              <Text style={[type.label, { color: '#FFFFFF' }]}>Recevoir</Text>
            </Pressable>
            <Pressable style={[styles.btn, narrow && styles.btnNarrow, { backgroundColor: colors.primary2 }]} onPress={() => router.push('/withdraw')}>
              <Ionicons name="phone-portrait-outline" size={18} color="#FFFFFF" />
              <Text style={[type.label, { color: '#FFFFFF' }]}>Retirer</Text>
            </Pressable>
          </View>
        </View>
        <ErrorBanner message={error} />
        {pending.length ? (
          <View style={styles.pending}>
            <Ionicons name="time-outline" size={20} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.text }]}>
                {pending.length === 1 ? 'Dépôt' : `${pending.length} dépôts`} en cours de confirmation :{' '}
                {eur(pending.reduce((s, p) => s + p.amount, 0))}
              </Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>
                Votre solde est mis à jour automatiquement dès que le paiement est confirmé (en général quelques minutes).
              </Text>
            </View>
          </View>
        ) : null}
        <Text style={[type.h3, { color: colors.text }]}>Mouvements</Text>
        {entries.length === 0 ? (
          <Text style={[type.body, { color: colors.muted }]}>Aucun mouvement pour l'instant.</Text>
        ) : (
          entries.map((e) => {
            const m = ENTRY[e.type] ?? ENTRY.TOPUP;
            return (
              <View key={e.id} style={styles.row}>
                <View style={styles.icon}>
                  <Ionicons name={m.icon} size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[type.label, { color: colors.text }]}>{m.label}</Text>
                  <Text style={[type.bodySmall, { color: colors.muted }]}>{dayLabel(e.createdAt)}</Text>
                </View>
                <Text style={[type.h3, { color: e.amount > 0 ? colors.success : colors.text }]}>
                  {e.amount > 0 ? '+' : '−'}
                  {eur(Math.abs(e.amount))}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pending: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    backgroundColor: colors.warningSoft,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  card: { backgroundColor: colors.primary, borderRadius: radius.xxl, padding: space.xl },
  balance: { fontFamily: fonts.bold, fontSize: 34, color: '#FFFFFF', marginTop: space.xs },
  btnNarrow: { flexDirection: 'column', gap: 2, paddingHorizontal: 4 },
  btn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: radius.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
