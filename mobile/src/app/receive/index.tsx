import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge } from '../../components/kit';
import { Avatar, Button, ErrorBanner, Header } from '../../components/ui';
import { API_URL, MerchantApi, MoneyApi, PaymentRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dayLabel, eur, initials } from '../../lib/format';
import { REQUEST_STATUS } from '../../lib/merchant';
import { colors, fonts, radius, space, type } from '../../theme';

/** 44 — Recevoir (mon QR code) · demandes d'argent / liens de paiement */
export default function Receive() {
  const { tab: initialTab } = useLocalSearchParams<{ tab?: string }>();
  const { user } = useAuth();
  const [tab, setTab] = useState<'qr' | 'request'>(initialTab === 'request' ? 'request' : 'qr');
  const verified = user?.kycStatus === 'VERIFIED';
  const [items, setItems] = useState<PaymentRequest[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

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

  if (!user) return null;
  const myLink = `${API_URL}/u/${user.id}`;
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
        <Header title="Recevoir de l'argent" />
        <View style={styles.tabs}>
          {(
            [
              ['qr', 'Mon QR code'],
              ['request', 'Demander'],
            ] as const
          ).map(([id, label]) => (
            <Pressable key={id} style={[styles.tab, tab === id && styles.tabOn]} onPress={() => setTab(id)}>
              <Text style={[type.label, { color: tab === id ? colors.text : colors.muted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'qr' ? (
          <>
            <View style={styles.qrCard}>
              <Avatar initials={initials(user.firstName, user.lastName)} color={colors.primary} size={56} uri={user.avatar} />
              <Text style={[type.h3, { color: colors.text }]}>
                {user.firstName} {user.lastName}
              </Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>{user.phone}</Text>
              <View style={styles.qr}>
                <QRCode value={myLink} size={200} color={colors.primary} backgroundColor="#FFFFFF" />
              </View>
              <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
                Un utilisateur KASHFLOW scanne ce code avec l'appareil photo de son téléphone pour vous envoyer de l'argent,
                gratuitement et instantanément.
              </Text>
              <Pressable
                style={styles.copy}
                onPress={async () => {
                  await Clipboard.setStringAsync(user.phone);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.primary} />
                <Text style={[type.label, { color: colors.primary }]}>{copied ? 'Numéro copié' : 'Copier mon numéro'}</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                title="Partager"
                style={{ flex: 1 }}
                onPress={() =>
                  Share.share({ message: `Envoie-moi de l'argent avec KASHFLOW, gratuitement : ${myLink}` }).catch(() => undefined)
                }
              />
              <Button title="Envoyer à quelqu'un" variant="secondary" style={{ flex: 1 }} onPress={() => router.push('/p2p')} />
            </View>
          </>
        ) : (
          <>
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
              <Pressable style={styles.kyc} onPress={() => router.push(user.kycStatus === 'PENDING' ? '/kyc/status' : '/kyc')}>
                <Ionicons name="shield-checkmark-outline" size={22} color={colors.warning} />
                <Text style={[type.bodySmall, { color: colors.text, flex: 1 }]}>
                  {user.kycStatus === 'PENDING'
                    ? 'Votre identité est en cours de vérification. Vous pourrez demander de l’argent dès qu’elle sera validée.'
                    : 'Vérifiez votre identité pour demander de l’argent à n’importe qui, même sans KASHFLOW.'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ) : (
              <View style={styles.how}>
                <Text style={[type.label, { color: colors.text }]}>Comment ça marche ?</Text>
                <Text style={[type.bodySmall, { color: colors.muted }]}>
                  1. Indiquez le montant et le motif.{'\n'}2. Envoyez la demande par WhatsApp, SMS ou e-mail, ou montrez le QR code.
                  {'\n'}3. La personne paie par carte bancaire depuis n'importe quel pays, sans installer l'application.{'\n'}4. L'argent
                  arrive sur votre solde, retirable sur Mobile Money.
                </Text>
              </View>
            )}

            <ErrorBanner message={error} />
            <Button title="Nouvelle demande d'argent" onPress={() => router.push('/receive/new')} disabled={!verified} />

            <Text style={[type.h3, { color: colors.text }]}>Mes demandes</Text>
            {items.length === 0 ? (
              <Text style={[type.body, { color: colors.muted }]}>Aucune demande pour l'instant.</Text>
            ) : (
              items.map((r) => {
                const st = REQUEST_STATUS[r.status];
                return (
                  <Pressable key={r.id} style={styles.row} onPress={() => router.push({ pathname: '/receive/[id]', params: { id: r.id } })}>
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.border, borderRadius: radius.md, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: space.sm + 2, borderRadius: radius.sm },
  tabOn: { backgroundColor: colors.surface },
  qrCard: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: space.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qr: { padding: space.md, backgroundColor: '#FFFFFF', borderRadius: radius.lg, marginVertical: space.sm },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: space.sm },
  card: { backgroundColor: colors.primary, borderRadius: radius.xxl, padding: space.xl, gap: 4 },
  balance: { fontFamily: fonts.bold, fontSize: 32, color: '#FFFFFF' },
  btn: { marginTop: space.md, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: radius.md },
  kyc: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.warningSoft, borderRadius: radius.lg, padding: space.lg },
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
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
