import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { prepareBrowser } from '../../lib/browser';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';
import { Badge, KeyValue, Panel } from '../../components/kit';
import { Button, ErrorBanner, Header, IconBadge, Screen } from '../../components/ui';
import { MoneyApi, Transfer } from '../../lib/api';
import { amountIn, beneficiarySubtitle, eur, STATUS } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, space, type } from '../../theme';

const IN_FLIGHT = ['AWAITING_PAYMENT', 'PAID', 'PAYOUT_PENDING'];

function fmt(iso: string | null) {
  return iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

/** 12 — Transfert envoyé · 13/41 — Suivi et détail · 38 — Transfert échoué · 39 — Reçu (PDF) */
export default function TransferDetail() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const [t, setT] = useState<Transfer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [opening, setOpening] = useState(false);
  const send = useSend();

  const load = useCallback(() => MoneyApi.transfer(id!).then(setT).catch((e) => setError(e.message)), [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Rafraîchissement automatique tant que le transfert est en cours.
  useEffect(() => {
    if (!t || !IN_FLIGHT.includes(t.status)) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [t, load]);

  if (!t) {
    return (
      <Screen>
        <Header title="Suivi du transfert" />
        <ErrorBanner message={error} />
        {!error ? <ActivityIndicator color={colors.primary} style={{ marginTop: 80 }} /> : null}
      </Screen>
    );
  }

  const b = t.beneficiarySnapshot;
  const s = STATUS[t.status];
  const awaiting = t.status === 'AWAITING_PAYMENT';
  const lastFailed = t.lastPayment?.status === 'FAILED';
  const manual = t.status === 'PAID' && b.method !== 'MOBILE_MONEY';

  const steps = [
    { label: 'Transfert créé', done: true, at: fmt(t.createdAt) },
    { label: 'Paiement reçu', done: !!t.paidAt, at: fmt(t.paidAt) },
    {
      label: b.method === 'BANK' ? 'Virement en cours' : 'Envoi au bénéficiaire',
      done: ['PAYOUT_PENDING', 'DELIVERED'].includes(t.status) || (t.status === 'FAILED' && !!t.paidAt),
      at: '',
    },
    {
      label: t.status === 'FAILED' ? 'Échec — remboursé sur votre wallet' : `Reçu par ${b.firstName}`,
      done: t.status === 'DELIVERED' || t.status === 'FAILED',
      at: fmt(t.deliveredAt),
      error: t.status === 'FAILED',
    },
  ];

  const hero = (() => {
    if (t.status === 'DELIVERED') return { icon: 'checkmark' as const, color: colors.success, halo: colors.successSoft, title: 'Argent reçu !' };
    if (t.status === 'FAILED') return { icon: 'close' as const, color: colors.error, halo: colors.errorSoft, title: 'Transfert échoué' };
    if (t.status === 'CANCELLED') return { icon: 'close' as const, color: colors.muted, halo: colors.border, title: 'Transfert annulé' };
    if (awaiting) return { icon: 'time-outline' as const, color: colors.warning, halo: colors.warningSoft, title: lastFailed ? 'Paiement refusé' : 'En attente du paiement' };
    return { icon: 'checkmark' as const, color: colors.success, halo: colors.successSoft, title: fresh ? 'Transfert envoyé !' : 'Transfert en cours' };
  })();

  const pay = async () => {
    if (t.lastPayment?.checkoutUrl && t.lastPayment.status === 'PENDING') {
      await prepareBrowser().open(t.lastPayment.checkoutUrl);
      load();
    } else {
      // Nouveau paiement pour ce même transfert (PIN redemandé).
      send.set({ transfer: t });
      router.push('/send/confirm');
    }
  };

  const failed = t.status === 'FAILED' || t.status === 'CANCELLED';

  const openReceipt = async () => {
    setOpening(true);
    const browser = prepareBrowser();
    try {
      const { url } = await MoneyApi.receiptLink(t.id);
      await browser.open(url);
    } catch (e: any) {
      browser.cancel();
      setError(e.message);
    } finally {
      setOpening(false);
    }
  };

  const resend = async () => {
    const cs = await MoneyApi.corridors().catch(() => []);
    send.set({
      corridor: cs.find((c) => c.country === b.country) ?? null,
      beneficiary: { ...b, id: t.beneficiaryId, favorite: false } as any,
      amount: t.sendAmount,
      transfer: null,
    });
    router.push('/send/amount');
  };

  return (
    <Screen
      footer={
        awaiting ? (
          <>
            <Button title={lastFailed ? 'Réessayer le paiement' : 'Finaliser le paiement'} onPress={pay} />
            <Button
              title="Annuler le transfert"
              variant="link"
              loading={cancelling}
              onPress={async () => {
                setCancelling(true);
                await MoneyApi.cancelTransfer(t.id).then(setT).catch((e) => setError(e.message));
                setCancelling(false);
              }}
            />
          </>
        ) : failed ? (
          <>
            <Button title="Renvoyer" onPress={resend} />
            <Button title="Contacter le support" variant="secondary" onPress={() => router.push('/support')} />
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button title="Reçu PDF" variant="secondary" style={{ flex: 1 }} loading={opening} onPress={openReceipt} />
              <Button
                title="Partager"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() =>
                  Share.share({
                    message: `KASHFLOW — Reçu ${t.reference}\n${eur(t.sendAmount)} envoyés à ${b.firstName} ${b.lastName}\nMontant reçu : ${amountIn(t.receiveAmount, t.receiveCurrency)}\nStatut : ${s.label}`,
                  })
                }
              />
            </View>
            <Button title="Retour à l'accueil" onPress={() => router.replace('/(tabs)/home')} />
          </>
        )
      }
    >
      <Header title="Suivi du transfert" onBack={() => router.replace('/(tabs)/home')} />
      <View style={{ alignItems: 'center', gap: space.sm, marginTop: space.md }}>
        <IconBadge name={hero.icon} color={hero.color} halo={hero.halo} size={88} />
        <Text style={[type.h2, { color: colors.text, marginTop: space.sm }]}>{hero.title}</Text>
        <Text style={[type.h1, { color: colors.primary }]}>{amountIn(t.receiveAmount, t.receiveCurrency)}</Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>
          pour {b.firstName} {b.lastName} · {beneficiarySubtitle(b)}
        </Text>
        <Badge label={s.label} color={s.color} bg={s.bg} />
      </View>
      <ErrorBanner message={error ?? (lastFailed && awaiting ? t.lastPayment?.failureReason ?? null : null)} />
      {t.status === 'FAILED' ? (
        <View style={styles.failBox}>
          <Text style={[type.label, { color: colors.error }]}>Que s'est-il passé ?</Text>
          <Text style={[type.bodySmall, { color: colors.text }]}>
            {t.failureReason ?? 'Le versement au bénéficiaire n’a pas pu aboutir.'}
            {t.paidAt ? ' Le montant payé a été remboursé sur votre wallet.' : ''}
          </Text>
        </View>
      ) : null}
      {manual ? (
        <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
          Paiement reçu. Le {b.method === 'BANK' ? 'virement' : 'retrait'} est préparé par notre équipe.
        </Text>
      ) : null}

      <Panel style={{ gap: 0 }}>
        {steps.map((st, i) => (
          <View key={i} style={styles.step}>
            <View style={{ alignItems: 'center' }}>
              <View
                style={[
                  styles.dot,
                  st.done && { backgroundColor: st.error ? colors.error : colors.success, borderColor: st.error ? colors.error : colors.success },
                ]}
              >
                {st.done ? <Ionicons name={st.error ? 'close' : 'checkmark'} size={12} color="#FFFFFF" /> : null}
              </View>
              {i < steps.length - 1 ? <View style={[styles.bar, steps[i + 1].done && { backgroundColor: colors.success }]} /> : null}
            </View>
            <View style={{ flex: 1, paddingBottom: space.lg }}>
              <Text style={[type.label, { color: st.done ? colors.text : colors.muted }]}>{st.label}</Text>
              {st.at ? <Text style={[type.bodySmall, { color: colors.muted }]}>{st.at}</Text> : null}
            </View>
          </View>
        ))}
      </Panel>

      <Panel>
        <KeyValue label="Référence" value={t.reference} />
        <KeyValue label="Montant envoyé" value={eur(t.sendAmount)} />
        <KeyValue label="Frais KASHFLOW" value={eur(t.commission ?? t.fee)} />
        {t.processingFee ? <KeyValue label="Frais de paiement" value={eur(t.processingFee)} /> : null}
        {t.fundingMethod ? (
          <KeyValue
            label="Payé par"
            value={t.fundingMethod === 'CARD' ? 'Carte bancaire' : t.fundingMethod === 'WALLET' ? 'Solde KASHFLOW' : 'Mobile Money'}
          />
        ) : null}
        <KeyValue label="Date" value={fmt(t.createdAt)} />
        <KeyValue label="Taux" value={`1 € = ${t.rate.toLocaleString('fr-FR', { minimumFractionDigits: 3 })} F CFA`} />
        <KeyValue label="Total débité" value={eur(t.total)} strong />
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: space.md },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bar: { width: 2, flex: 1, minHeight: 18, backgroundColor: colors.border },
  failBox: { backgroundColor: colors.errorSoft, borderRadius: 14, padding: space.lg, gap: 4 },
});
