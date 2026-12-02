import { router } from 'expo-router';
import { prepareBrowser } from '../lib/browser';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyValue, Panel, SelectCard } from '../components/kit';
import { PhoneField } from '../components/PhoneField';
import { Button, ErrorBanner, Field, Header, Screen } from '../components/ui';
import { MoneyApi, RatesApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { countryByCode, MOBILE_MONEY_COUNTRIES, toE164 } from '../lib/countries';
import { eur, OPERATOR_LABEL } from '../lib/format';
import { colors, radius, space, type } from '../theme';

/** Recharge du wallet : Mobile Money selon le pays du numéro, ou carte bancaire partout dans le monde. */
export default function WalletTopup() {
  const { user } = useAuth();
  const userHasMomo = !!user && MOBILE_MONEY_COUNTRIES.includes(user.country);
  const [amount, setAmount] = useState('50');
  const [method, setMethod] = useState<'CARD' | 'MOBILE_MONEY'>(userHasMomo ? 'MOBILE_MONEY' : 'CARD');
  const [countryCode, setCountryCode] = useState(userHasMomo ? user!.country : 'BJ');
  const [operators, setOperators] = useState<string[]>([]);
  const [operator, setOperator] = useState('');
  const [phone, setPhone] = useState('');
  const [fee, setFee] = useState<{ fee: number; total: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const country = countryByCode(countryCode)!;
  const value = Number(amount.replace(',', '.'));
  const amountOk = value >= 5 && value <= 2000;
  const fullPhone = toE164(phone, country.dial);
  const valid = amountOk && (method === 'CARD' || (phone.replace(/\D/g, '').length >= 8 && !!operator));

  useEffect(() => {
    RatesApi.paymentMethods(countryCode)
      .then((m) => {
        const ops = m.mobileMoney?.operators ?? [];
        setOperators(ops);
        setOperator((cur) => (ops.includes(cur) ? cur : ops[0] ?? ''));
      })
      .catch(() => setOperators([]));
  }, [countryCode]);

  // Frais du moyen de paiement (le wallet est crédité du montant demandé)
  useEffect(() => {
    if (!amountOk) return setFee(null);
    const t = setTimeout(() => {
      MoneyApi.topupQuote(value, method, method === 'MOBILE_MONEY' ? fullPhone : undefined)
        .then((q) => setFee({ fee: q.fee, total: q.total }))
        .catch(() => setFee(null));
    }, 250);
    return () => clearTimeout(t);
  }, [value, amountOk, method, fullPhone]);

  const submit = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    const browser = prepareBrowser();
    try {
      const p = await MoneyApi.topup({
        amount: value,
        method,
        phone: method === 'MOBILE_MONEY' ? fullPhone : undefined,
        operator: method === 'MOBILE_MONEY' ? operator : undefined,
      });
      if (p.checkoutUrl) await browser.open(p.checkoutUrl);
      else browser.cancel();
      // On suit le paiement jusqu'à 3 minutes : dès qu'il est confirmé, le solde est à jour.
      for (let i = 0; i < 36; i++) {
        const after = await MoneyApi.payment(p.id).catch(() => null);
        if (after?.status === 'SUCCEEDED') {
          setInfo(null);
          router.replace('/(tabs)/wallet');
          return;
        }
        if (after?.status === 'FAILED') {
          setError(after.failureReason ?? 'Paiement refusé');
          return;
        }
        if (i === 0) {
          setInfo(
            method === 'MOBILE_MONEY'
              ? 'Validez le paiement sur votre téléphone (code secret Mobile Money). Votre solde se met à jour automatiquement.'
              : 'Paiement en cours de confirmation. Votre solde se met à jour automatiquement.',
          );
        }
        await new Promise((r) => setTimeout(r, 5_000));
      }
      setInfo('Paiement en attente de confirmation. Votre solde sera mis à jour dès réception, vous recevrez une notification.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title={fee ? `Payer ${eur(fee.total)}` : 'Recharger'} onPress={submit} loading={loading} disabled={!valid} />}>
      <Header title="Recharger le wallet" />
      <Field
        label="Montant à créditer (€)"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
        keyboardType="decimal-pad"
        error={amount && !amountOk ? 'Entre 5 € et 2 000 €' : null}
      />
      <View style={{ gap: space.sm }}>
        <SelectCard
          selected={method === 'MOBILE_MONEY'}
          onPress={() => setMethod('MOBILE_MONEY')}
          title="Mobile Money"
          subtitle="Bénin, Côte d'Ivoire, Sénégal, Togo, Cameroun, Burkina Faso"
        />
        <SelectCard selected={method === 'CARD'} onPress={() => setMethod('CARD')} title="Carte bancaire" subtitle="Visa, Mastercard · tous les pays" />
      </View>
      {method === 'MOBILE_MONEY' ? (
        <>
          <PhoneField
            label="Votre numéro Mobile Money"
            value={phone}
            onChangeText={setPhone}
            country={country}
            onChangeCountry={(c) => setCountryCode(c.code)}
            countries={MOBILE_MONEY_COUNTRIES}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {operators.map((op) => (
              <Pressable key={op} onPress={() => setOperator(op)} style={[styles.chip, operator === op && styles.chipOn]}>
                <Text style={[type.label, { color: operator === op ? '#FFFFFF' : colors.text }]}>{OPERATOR_LABEL[op] ?? op}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
      {fee ? (
        <Panel>
          <KeyValue label="Crédité sur le wallet" value={eur(value)} />
          <KeyValue label="Frais de paiement" value={eur(fee.fee)} />
          <KeyValue label="Total payé" value={eur(fee.total)} strong />
        </Panel>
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
