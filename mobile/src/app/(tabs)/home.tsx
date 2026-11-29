import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/ui';
import { RatesApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { colors, fonts, radius, space, type } from '../../theme';

const nf = (n: number, d = 3) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** 04 — Accueil */
export default function Home() {
  const { user, reloadUser } = useAuth();
  const [rate, setRate] = useState(655.957);
  const [fee, setFee] = useState(1.99);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const q = await RatesApi.quote(100, 'XOF');
      setRate(q.rate);
      setFee(q.fee);
    } catch {
      // On garde le taux officiel affiché par défaut.
    }
  };
  useEffect(() => {
    load();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), reloadUser().catch(() => undefined)]);
    setRefreshing(false);
  };

  if (!user) return null;
  const initials = (user.firstName[0] + user.lastName[0]).toUpperCase();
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
          <Avatar initials={initials} color={colors.primary} size={44} />
          <View style={{ flex: 1, marginLeft: space.md }}>
            <Text style={[type.bodySmall, { color: colors.muted }]}>Bonjour,</Text>
            <Text style={[type.h3, { color: colors.text }]}>{user.firstName}</Text>
          </View>
          <Pressable style={styles.iconBtn} accessibilityLabel="Notifications">
            <Ionicons name="notifications-outline" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            style={[styles.iconBtn, { marginLeft: space.sm }]}
            accessibilityLabel="Paramètres"
            onPress={() => router.push('/(tabs)/profile')}
          >
            <Ionicons name="settings-outline" size={20} color={colors.text} />
          </Pressable>
        </View>

        {/* Vérification d'identité requise */}
        {!kycDone ? (
          <View style={styles.kyc}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.text }]}>Vérifiez votre identité</Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>
                Obligatoire avant votre premier envoi · 3 min
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </View>
        ) : null}

        {/* Envoi rapide */}
        <View style={styles.quick}>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>Envoi rapide</Text>
          <View style={styles.corridor}>
            <Text style={styles.corridorText}>🇫🇷  France → Bénin  🇧🇯</Text>
          </View>
          <Text style={styles.rate}>1 € = {nf(rate)} F CFA</Text>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>
            Taux officiel · frais dès {nf(fee, 2)} €
          </Text>
          <Pressable style={styles.sendBtn} onPress={() => router.push('/(tabs)/send')}>
            <Text style={[type.button, { color: colors.text }]}>Envoyer →</Text>
          </Pressable>
        </View>

        {/* Actions */}
        <View style={styles.actions}>
          {[
            { icon: 'arrow-up-outline', label: 'Envoyer', to: '/(tabs)/send' },
            { icon: 'arrow-down-outline', label: 'Recevoir', to: '/(tabs)/wallet' },
            { icon: 'people-outline', label: 'Contacts', to: '/(tabs)/send' },
            { icon: 'list-outline', label: 'Activité', to: '/(tabs)/wallet' },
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
          <View style={styles.sectionHead}>
            <Text style={[type.h3, { color: colors.text }]}>Bénéficiaires récents</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: space.lg }}>
            <Pressable style={{ alignItems: 'center', gap: 6 }} onPress={() => router.push('/(tabs)/send')}>
              <View style={styles.addBenef}>
                <Ionicons name="add" size={24} color={colors.primary} />
              </View>
              <Text style={[type.caption, { color: colors.text, fontSize: 12 }]}>Ajouter</Text>
            </Pressable>
          </View>
        </View>

        {/* Transactions récentes */}
        <View style={{ gap: space.md }}>
          <Text style={[type.h3, { color: colors.text }]}>Transactions récentes</Text>
          <View style={styles.empty}>
            <Ionicons name="swap-horizontal-outline" size={26} color={colors.muted} />
            <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
              Aucune transaction pour l'instant.{'\n'}Votre premier envoi apparaîtra ici.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  kyc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.warningSoft,
  },
  quick: { backgroundColor: colors.primary, borderRadius: radius.xxl, padding: space.xl, gap: space.sm },
  corridor: { flexDirection: 'row', alignItems: 'center' },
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
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
