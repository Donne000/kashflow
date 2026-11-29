import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { KeyValue, Panel } from '../../components/kit';
import { Avatar, Button, ErrorBanner, Header, Screen, StepBar } from '../../components/ui';
import { MoneyApi } from '../../lib/api';
import { avatarColor, beneficiarySubtitle, eur, FLAGS, fcfa, initials } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, space, type } from '../../theme';

const FUNDING_LABEL = { CARD: 'Carte bancaire', MOBILE_MONEY: 'Mobile Money', WALLET: 'Wallet KASHFLOW' } as const;

/** 10 — Résumé du transfert (Étape 5 sur 5) : crée le transfert avec le devis figé. */
export default function Summary() {
  const send = useSend();
  const b = send.beneficiary!;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fee = 1.99;
  const receive = Math.round(send.amount * 655.957);

  const next = async () => {
    setError(null);
    setLoading(true);
    try {
      // On réutilise le transfert déjà créé si l'utilisateur revient sur cet écran.
      const t =
        send.transfer && send.transfer.status === 'AWAITING_PAYMENT' && send.transfer.beneficiaryId === b.id && send.transfer.sendAmount === send.amount
          ? send.transfer
          : await MoneyApi.createTransfer(b.id, send.amount);
      send.set({ transfer: t });
      router.push('/send/confirm');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title="Confirmer et envoyer" onPress={next} loading={loading} />}>
      <Header title="Résumé du transfert" />
      <StepBar step={5} total={5} />
      <Panel style={{ alignItems: 'center', gap: space.sm }}>
        <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={56} />
        <Text style={[type.h3, { color: colors.text }]}>
          {b.firstName} {b.lastName} {FLAGS[b.country]}
        </Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>{beneficiarySubtitle(b)}</Text>
        <Text style={[type.h1, { color: colors.primary, marginTop: space.sm }]}>{fcfa(receive)}</Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>montant reçu</Text>
      </Panel>
      <Panel>
        <KeyValue label="Vous envoyez" value={eur(send.amount)} />
        <KeyValue label="Frais" value={eur(fee)} />
        <KeyValue label="Taux" value="1 € = 655,957 F CFA" />
        <KeyValue label="Paiement" value={FUNDING_LABEL[send.funding]} />
        <KeyValue label="Délai" value={b.method === 'BANK' ? '1 à 2 jours ouvrés' : 'Quelques minutes'} valueColor={colors.success} />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.sm }} />
        <KeyValue label="Total débité" value={eur(send.amount + fee)} strong />
      </Panel>
      <ErrorBanner message={error} />
      <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
        En confirmant, vous acceptez les conditions du service. Le devis est garanti 30 minutes.
      </Text>
    </Screen>
  );
}
