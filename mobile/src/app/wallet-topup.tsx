import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectCard } from '../components/kit';
import { Button, ErrorBanner, Field, Header, Screen } from '../components/ui';
import { MoneyApi } from '../lib/api';
import { OPERATOR_LABEL } from '../lib/format';
import { colors, radius, space, type } from '../theme';

const OPS = ['ORANGE', 'MTN', 'MOOV', 'WAVE'];

/** Recharge du wallet (carte ou Mobile Money) */
export default function WalletTopup() {
  const [amount, setAmount] = useState('50');
  const [method, setMethod] = useState<'CARD' | 'MOBILE_MONEY'>('CARD');
  const [operator, setOperator] = useState('ORANGE');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const value = Number(amount.replace(',', '.'));
  const valid = value >= 10 && value <= 2000 && (method === 'CARD' || phone.replace(/\D/g, '').length >= 8);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const p = await MoneyApi.topup({
        amount: value,
        method,
        phone: method === 'MOBILE_MONEY' ? phone.replace(/[\s.-]/g, '') : undefined,
        operator: method === 'MOBILE_MONEY' ? operator : undefined,
      });
      if (p.checkoutUrl) await WebBrowser.openBrowserAsync(p.checkoutUrl).catch(() => undefined);
      const after = await MoneyApi.payment(p.id);
      if (after.status === 'SUCCEEDED') router.back();
      else if (after.status === 'FAILED') setError(after.failureReason ?? 'Paiement refusé');
      else setInfo('Paiement en attente de validation. Votre solde sera mis à jour dès confirmation.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title="Recharger" onPress={submit} loading={loading} disabled={!valid} />}>
      <Header title="Recharger le wallet" />
      <Field
        label="Montant (€)"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
        keyboardType="decimal-pad"
      />
      <View style={{ gap: space.sm }}>
        <SelectCard selected={method === 'CARD'} onPress={() => setMethod('CARD')} title="Carte bancaire" subtitle="Visa, Mastercard" />
        <SelectCard selected={method === 'MOBILE_MONEY'} onPress={() => setMethod('MOBILE_MONEY')} title="Mobile Money" subtitle="Payé en F CFA" />
      </View>
      {method === 'MOBILE_MONEY' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {OPS.map((op) => (
              <Pressable key={op} onPress={() => setOperator(op)} style={[styles.chip, operator === op && styles.chipOn]}>
                <Text style={[type.label, { color: operator === op ? '#FFFFFF' : colors.text }]}>{OPERATOR_LABEL[op]}</Text>
              </Pressable>
            ))}
          </View>
          <Field label="Numéro (format international)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+229 01 46 97 25 65" />
        </>
      ) : null}
      <ErrorBanner message={error} />
      {info ? <Text style={[type.bodySmall, { color: colors.warning }]}>{info}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
