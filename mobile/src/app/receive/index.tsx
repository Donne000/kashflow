import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge } from '../../components/kit';
import { Button, ErrorBanner, Header } from '../../components/ui';
import { MerchantApi, MoneyApi, PaymentRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dayLabel, eur } from '../../lib/format';
import { REQUEST_STATUS } from '../../lib/merchant';
import { colors, fonts, radius, space, type } from '../../theme';

/** Recevoir un paiement : liens de paiement envoyés aux clients, solde, retrait. */
export default function Receive() {
  const { user } = useAuth();
  const verified = user?.kycStatus === 'VERIFIED';
  const [items, setItems] = useState<PaymentRequest[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, w] = await Promise.all([MerchantApi.list(), MoneyApi.wallet()]);
      setItems(list);
      setBalance(w.balance);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const paidTotal = items.filter((i) => i.status === 'PAID').reduce((s, i) => s + i.net, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: space.xl, gap: space.lg }}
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
        <Header title="Recevoir un paiement" />

        <View style={styles.card}>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>Solde disponible</Text>
          <Text style={styles.balance}>{balance == null ? '—' : eur(balance)}</Text>
          <Text style={[type.bodySmall, { color: colors.onPrimaryMuted }]}>Total reçu par lien : {eur(paidTotal)}</Text>
          <Pressable
            style={[styles.btn, { backgroundColor: colors.accent, opacity: verified ? 1 : 0.5 }]}
            disabled={!verified}
            onPress={() => router.push('/withdraw')}
          >
            <Ionicons name="phone-portrait-outline" size={18} color={colors.text} />
            <Text style={[type.label, { color: colors.text }]}>Retirer sur Mobile Money</Text>
          </Pressable>
        </View>

        {!verified ? (
          <Pressable style={styles.kyc} onPress={() => router.push(user?.kycStatus === 'PENDING' ? '/kyc/status' : '/kyc')}>
            <Ionicons name="shield-checkmark-outline" size={22} color={colors.warning} />
            <Text style={[type.bodySmall, { color: colors.text, flex: 1 }]}>
              {user?.kycStatus === 'PENDING'
                ? 'Votre identité est en cours de vérification. Vous pourrez recevoir des paiements dès qu’elle sera validée.'
                : 'Vérifiez votre identité pour recevoir des paiements de vos clients.'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ) : (
          <View style={styles.how}>
            <Text style={[type.label, { color: colors.text }]}>Comment ça marche ?</Text>
            <Text style={[type.bodySmall, { color: colors.muted }]}>
              1. Créez un lien avec le prix et l'article.{'\n'}2. Envoyez-le à votre client (WhatsApp, Facebook…), où qu'il soit.{'\n'}3. Il
              paie par carte bancaire, sans installer l'application.{'\n'}4. L'argent arrive sur votre solde, retirable sur Mobile Money.
            </Text>
          </View>
        )}

        <ErrorBanner message={error} />

        <Text style={[type.h3, { color: colors.text }]}>Mes liens de paiement</Text>
        {items.length === 0 ? (
          <Text style={[type.body, { color: colors.muted }]}>Aucun lien pour l'instant.</Text>
        ) : (
          items.map((r) => {
            const st = REQUEST_STATUS[r.status];
            return (
              <Pressable
                key={r.id}
                style={styles.row}
                onPress={() => router.push({ pathname: '/receive/[id]', params: { id: r.id } })}
              >
                <View style={styles.icon}>
                  <Ionicons name={r.status === 'PAID' ? 'checkmark' : 'link'} size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[type.label, { color: colors.text }]} numberOfLines={1}>
                    {r.description}
                  </Text>
                  <Text style={[type.bodySmall, { color: colors.muted }]}>
                    {r.status === 'PAID' && r.payerName ? `${r.payerName} · ` : ''}
                    {dayLabel(r.paidAt ?? r.createdAt)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={[type.h3, { color: colors.text }]}>{eur(r.amount)}</Text>
                  <Badge label={st.label} color={st.color} bg={st.bg} />
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
      <View style={{ padding: space.xl, paddingTop: 0 }}>
        <Button title="Créer un lien de paiement" onPress={() => router.push('/receive/new')} disabled={!verified} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.primary, borderRadius: radius.xxl, padding: space.xl, gap: 4 },
  balance: { fontFamily: fonts.bold, fontSize: 32, color: '#FFFFFF' },
  btn: {
    marginTop: space.md,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: radius.md,
  },
  kyc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.warningSoft,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  how: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm, borderWidth: 1, borderColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
