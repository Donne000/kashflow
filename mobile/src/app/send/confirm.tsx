import { router } from 'expo-router';
import { prepareBrowser } from '../../lib/browser';
import React, { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { PinDots, PinPad } from '../../components/PinPad';
import { ErrorBanner, Header, IconBadge, Screen } from '../../components/ui';
import { MoneyApi } from '../../lib/api';
import { eur } from '../../lib/format';
import { useSend } from '../../lib/send';
import { payerE164 } from '../../lib/countries';
import { colors, space, type } from '../../theme';

/** 11 — Confirmation sécurisée : saisie du code PIN, puis lancement du paiement. */
export default function Confirm() {
  const send = useSend();
  const t = send.transfer!;
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (code: string) => {
    setBusy(true);
    setError(null);
    // Onglet préparé au toucher (version web iPhone) ; refermé s'il n'y a rien à payer.
    const browser = send.funding === 'WALLET' ? null : prepareBrowser();
    MoneyApi.confirmTransfer(t.id, {
      pin: code,
      fundingMethod: send.funding,
      payerPhone: send.funding === 'MOBILE_MONEY' ? payerE164(send.payerPhone, send.payerCountry || 'BJ') : undefined,
      payerOperator: send.funding === 'MOBILE_MONEY' ? send.payerOperator : undefined,
    })
      .then(async ({ transfer, payment }) => {
        send.set({ transfer });
        if (payment?.checkoutUrl) {
          // Page de paiement du prestataire (carte ou validation Mobile Money)
          await (browser ?? prepareBrowser()).open(payment.checkoutUrl);
        } else browser?.cancel();
        router.replace({ pathname: '/transfer/[id]', params: { id: transfer.id, fresh: '1' } });
      })
      .catch((e) => {
        browser?.cancel();
        setError(e.message);
        setPin('');
        setBusy(false);
      });
  };

  const onDigit = (d: string) => {
    if (busy || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) submit(next);
  };

  return (
    <Screen scroll={false}>
      <Header title="Confirmation sécurisée" />
      <View style={{ marginTop: space.lg, gap: space.md }}>
        <IconBadge name="lock-closed-outline" size={84} />
        <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.sm }]}>
          Saisissez votre code PIN
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
          Pour valider l'envoi de {eur(t.total)}{'\n'}à {t.beneficiarySnapshot.firstName}.
        </Text>
      </View>
      <View style={{ marginVertical: space.xl, alignItems: 'center', gap: space.md }}>
        <PinDots length={4} filled={pin.length} error={!!error} />
        {busy ? <ActivityIndicator color={colors.primary} /> : null}
      </View>
      <ErrorBanner message={error} />
      <View style={{ marginTop: 'auto' }}>
        <PinPad
          onDigit={onDigit}
          onDelete={() => !busy && setPin((p) => p.slice(0, -1))}
        />
      </View>
    </Screen>
  );
}
