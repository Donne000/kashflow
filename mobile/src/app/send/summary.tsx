import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { KeyValue, Panel } from '../../components/kit';
import { Avatar, Button, ErrorBanner, Header, Screen, StepBar } from '../../components/ui';
import { MoneyApi, Transfer } from '../../lib/api';
import { payerE164 } from '../../lib/countries';
import { amountIn, avatarColor, beneficiarySubtitle, eur, FLAGS, initials, rateLabel } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, space, type } from '../../theme';

const FUNDING_LABEL = { CARD: 'Carte bancaire', MOBILE_MONEY: 'Mobile Money', WALLET: 'Wallet KASHFLOW' } as const;

/** 10 — Résumé du transfert (Étape 5 sur 5) : crée le transfert avec le devis figé (frais exacts du moyen choisi). */
export default function Summary() {
  const send = useSend();
  const b = send.beneficiary!;
  const [t, setT] = useState<Transfer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const payer = send.funding === 'MOBILE_MONEY' ? payerE164(send.payerPhone, send.payerCountry || 'BJ') : undefined;

  useEffect(() => {
    let alive = true;
    const reuse =
      send.transfer &&
      send.transfer.status === 'AWAITING_PAYMENT' &&
      send.transfer.beneficiaryId === b.id &&
      send.transfer.sendAmount === send.amount &&
      send.transfer.fundingMethod === send.funding;
    if (reuse) {
      setT(send.transfer);
      return;
    }
    MoneyApi.createTransfer(b.id, send.amount, send.funding, payer)
      .then((created) => {
        if (!alive) return;
        setT(created);
        send.set({ transfer: created });
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.id, send.amount, send.funding, payer]);

  return (
    <Screen footer={<Button title="Confirmer et envoyer" onPress={() => router.push('/send/confirm')} disabled={!t} />}>
      <Header title="Résumé du transfert" />
      <StepBar step={5} total={5} />
      <Panel style={{ alignItems: 'center', gap: space.sm }}>
        <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={56} />
        <Text style={[type.h3, { color: colors.text }]}>
          {b.firstName} {b.lastName} {FLAGS[b.country]}
        </Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>{beneficiarySubtitle(b)}</Text>
        <Text style={[type.h1, { color: colors.primary, marginTop: space.sm }]}>
          {t ? amountIn(t.receiveAmount, t.receiveCurrency) : '…'}
        </Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>montant reçu</Text>
      </Panel>
      {!t && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {t ? (
        <Panel>
          <KeyValue label="Vous envoyez" value={eur(t.sendAmount)} />
          <KeyValue label="Frais KASHFLOW" value={eur(t.commission)} />
          <KeyValue label={`Frais ${FUNDING_LABEL[send.funding]}`} value={t.processingFee ? eur(t.processingFee) : 'Gratuit'} />
          <KeyValue label="Taux" value={rateLabel(t.rate, t.receiveCurrency)} />
          <KeyValue label="Paiement" value={FUNDING_LABEL[send.funding]} />
          <KeyValue
            label="Délai"
            value={b.method === 'MOBILE_MONEY' ? 'En général le jour même' : '1 à 2 jours ouvrés'}
            valueColor={colors.success}
          />
          <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.sm }} />
          <KeyValue label="Total débité" value={eur(t.total)} strong />
        </Panel>
      ) : null}
      <ErrorBanner message={error} />
      <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
        En confirmant, vous acceptez les conditions du service. Le devis est garanti 30 minutes.
      </Text>
    </Screen>
  );
}
