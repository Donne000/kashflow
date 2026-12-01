import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SectionTitle, TransferRow } from '../../components/kit';
import { Avatar } from '../../components/ui';
import { Beneficiary, MoneyApi, NotificationsApi, RatesApi, Transfer } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { avatarColor, eur, FLAGS, initials } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, fonts, radius, space, type } from '../../theme';

const nf = (n: number, d = 3) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** 04 — Accueil */
export default function Home() {
  const { user, reloadUser } = useAuth();
  const send = useSend();
  const [rate, setRate] = useState(655.957);
  const [fee, setFee] = useState(2.5);
  const [recent, setRecent] = useState<Transfer[]>([]);
  const [benefs, setBenefs] = useState<Beneficiary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [wallet, setWallet] = useState<{ balance: number; pending: number } | null>(null);

  const loadRate = useCallback(async () => {
    try {
      const q = await RatesApi.quote(100, 'XOF');
      setRate(q.rate);
      setFee(q.commission);
    } catch {
      // On garde le taux officiel affiché par défaut.
    }
  }, []);

  const loadActivity = useCallback(async () => {
    await Promise.all([
      MoneyApi.transfers(undefined, 3).then(setRecent).catch(() => undefined),
      MoneyApi.beneficiaries().then(setBenefs).catch(() => undefined),
      NotificationsApi.list().then((n) => setUnread(n.unread)).catch(() => undefined),
      MoneyApi.wallet()
        .then((w) => setWallet({ balance: w.balance, pending: (w.pending ?? []).reduce((s, p) => s + p.amount, 0) }))
        .catch(() => undefined),
    ]);
  }, []);

  useEffect(() => {
    loadRate();
  }, [loadRate]);

  useFocusEffect(
    useCallback(() => {
      loadActivity();
    }, [loadActivity]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadRate(), loadActivity(), reloadUser().catch(() => undefined)]);
    setRefreshing(false);
  };

  const sendTo = async (b: Beneficiary) => {
    try {
      const cs = await MoneyApi.corridors();
      send.set({ corridor: cs.find((c) => c.country === b.country) ?? null, beneficiary: b, transfer: null });
      router.push('/send/amount');
    } catch {
      router.push('/(tabs)/send');
    }
  };

  if (!user) return null;
  const kycDone = user.kycStatus === 'VERIFIED';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, gap: space.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* En-tête */}
        <View style={styles.row}>
          <Avatar initials={initials(user.firstName, user.lastName)} color={colors.primary} size={44} uri={user.avatar} />
          <View style={{ flex: 1, marginLeft: space.md }}>
            <Text style={[type.bodySmall, { color: colors.muted }]}>Bonjour,</Text>
            <Text style={[type.h3, { color: colors.text }]}>{user.firstName}</Text>
          </View>
          <Pressable style={styles.iconBtn} accessibilityLabel="Notifications" onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={20} color={colors.text} />
            {unread > 0 ? <View style={styles.dot} /> : null}
          </Pressable>
          <Pressable
            style={[styles.iconBtn, { marginLeft: space.sm }]}
            accessibilityLabel="Paramètres"
            onPress={() => router.push('/(tabs)/profile')}
          >
            <Ionicons name="settings-outline" size={20} color={colors.text} />
          </Pressable>
        </View>

        {/* Solde */}
        <Pressable style={styles.balanceCard} onPress={() => router.push('/(tabs)/wallet')}>
          <View style={{ flex: 1 }}>
            <Text style={[type.bodySmall, { color: colors.muted }]}>Mon solde</Text>
            <Text style={styles.balance}>{wallet ? eur(wallet.balance) : '—'}</Text>
            {wallet?.pending ? (
              <Text style={[type.bodySmall, { color: colors.warning }]}>+ {eur(wallet.pending)} en cours de confirmation</Text>
            ) : null}
          </View>
          <Pressable style={styles.balanceBtn} onPress={() => router.push('/wallet-topup')}>
            <Ionicons name="add" size={18} color="#FFFFFF" />
            <Text style={[type.label, { color: '#FFFFFF' }]}>Recharger</Text>
          </Pressable>
        </Pressable>

        {/* Vérification d'identité */}
        {!kycDone ? (
          <Pressable style={styles.kyc} onPress={() => router.push(user.kycStatus === 'PENDING' ? '/kyc/status' : '/kyc')}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.text }]}>
                {user.kycStatus === 'PENDING' ? 'Vérification en cours' : user.kycStatus === 'REJECTED' ? 'Vérification refusée' : 'Vérifiez votre identité'}
              </Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>
                {user.kycStatus === 'PENDING' ? 'Nous examinons vos documents' : 'Obligatoire pour les envois · 3 min'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ) : null}

        {/* Envoi rapide */}
        <View style={styles.quick}>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>Envoi rapide</Text>
          <Text style={styles.corridorText}>🇫🇷  France → Bénin  🇧🇯</Text>
          <Text style={styles.rate}>1 € = {nf(rate)} F CFA</Text>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>
            Taux officiel · frais KASHFLOW {nf(fee, 2)} € pour 100 € · envoi dans 200+ pays
          </Text>
          <Pressable style={styles.sendBtn} onPress={() => router.push('/(tabs)/send')}>
            <Text style={[type.button, { color: colors.text }]}>Envoyer →</Text>
          </Pressable>
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          {[
            { icon: 'arrow-up-outline', label: 'Envoyer', to: '/(tabs)/send' },
            { icon: 'qr-code-outline', label: 'Recevoir', to: '/receive' },
            { icon: 'add-circle-outline', label: 'Recharger', to: '/wallet-topup' },
            { icon: 'list-outline', label: 'Activité', to: '/transactions' },
          ].map((a) => (
            <Pressable key={a.label} style={styles.action} onPress={() => router.push(a.to as any)}>
              <View style={styles.actionIcon}>
                <Ionicons name={a.icon as any} size={20} color={colors.primary} />
              </View>
              <Text style={[type.caption, { color: colors.text, fontSize: 12 }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Bénéficiaires récents */}
        <View style={{ gap: space.md }}>
          <SectionTitle action={benefs.length ? 'Tout voir' : undefined} onAction={() => router.push('/beneficiaries')}>
            Bénéficiaires récents
          </SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.lg }}>
            {benefs.slice(0, 6).map((b) => (
              <Pressable key={b.id} style={{ alignItems: 'center', gap: 4, width: 60 }} onPress={() => sendTo(b)}>
                <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={52} />
                <Text style={[type.caption, { color: colors.text, fontSize: 12 }]} numberOfLines={1}>
                  {b.firstName}
                </Text>
                <Text style={{ fontSize: 11 }}>{FLAGS[b.country]}</Text>
              </Pressable>
            ))}
            <Pressable style={{ alignItems: 'center', gap: 6 }} onPress={() => router.push('/(tabs)/send')}>
              <View style={styles.addBenef}>
                <Ionicons name="add" size={24} color={colors.primary} />
              </View>
              <Text style={[type.caption, { color: colors.text, fontSize: 12 }]}>Ajouter</Text>
            </Pressable>
          </ScrollView>
        </View>

        {/* Transactions récentes */}
        <View style={{ gap: space.xs }}>
          <SectionTitle action={recent.length ? 'Tout voir' : undefined} onAction={() => router.push('/transactions')}>
            Transactions récentes
          </SectionTitle>
          {recent.length === 0 ? (
            <View style={[styles.empty, { marginTop: space.sm }]}>
              <Ionicons name="swap-horizontal-outline" size={26} color={colors.muted} />
              <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
                Aucune transaction pour l'instant.{'\n'}Votre premier envoi apparaîtra ici.
              </Text>
            </View>
          ) : (
            recent.map((t) => (
              <TransferRow
                key={t.id}
                t={t}
                onPress={() => router.push({ pathname: '/transfer/[id]', params: { id: t.id } })}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  balance: { fontFamily: fonts.bold, fontSize: 28, color: colors.text },
  balanceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: space.md,
    height: 40,
    borderRadius: radius.md,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.error,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  kyc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.warningSoft,
  },
  quick: { backgroundColor: colors.primary, borderRadius: radius.xxl, padding: space.xl, gap: space.sm },
  corridorText: { fontFamily: fonts.semibold, fontSize: 15, color: '#FFFFFF' },
  rate: { fontFamily: fonts.bold, fontSize: 26, color: '#FFFFFF', marginTop: space.xs },
  sendBtn: {
    marginTop: space.md,
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  action: {
    width: '23%',
    alignItems: 'center',
    gap: 8,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBenef: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  empty: {
    alignItems: 'center',
    gap: space.sm,
    padding: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
