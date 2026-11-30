import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge, KeyValue, Panel } from '../components/kit';
import { PhoneField } from '../components/PhoneField';
import { PinDots, PinPad } from '../components/PinPad';
import { Button, ErrorBanner, Field, Header, Screen } from '../components/ui';
import { MerchantApi, MoneyApi, RatesApi, Withdrawal } from '../lib/api';
import { useAuth } from '../lib/auth';
import { countryByCode, countryFromDial, MOBILE_MONEY_COUNTRIES, stripDial, toE164 } from '../lib/countries';
import { amountIn, dayLabel, eur, OPERATOR_LABEL } from '../lib/format';
import { WITHDRAWAL_STATUS } from '../lib/merchant';
import { colors, radius, space, type } from '../theme';

const XOF_PER_EUR = 655.957;

/** Retrait du solde vers un compte Mobile Money (versé en général le jour même). */
export default function Withdraw() {
  const { user } = useAuth();
  const own = user ? countryFromDial(user.phone) : undefined;
  const startCountry = own && MOBILE_MONEY_COUNTRIES.includes(own.code) ? own.code : 'BJ';
  const [countryCode, setCountryCode] = useState(startCountry);
  const [phone, setPhone] = useState(own && own.code === startCountry && user ? stripDial(user.phone, own.dial) : '');
  const [operators, setOperators] = useState<string[]>([]);
  const [operator, setOperator] = useState('');
  const [amount, setAmount] = useState('');
  const [balance, setBalance] = useState<number | null>(null);
  const [history, setHistory] = useState<Withdrawal[]>([]);
  const [step, setStep] = useState<'form' | 'pin'>('form');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Withdrawal | null>(null);

  const country = countryByCode(countryCode)!;
  const value = Number(amount.replace(',', '.'));
  const amountOk = value >= 5 && balance != null && value <= balance;
  const fullPhone = toE164(phone, country.dial);
  const valid = amountOk && phone.replace(/\D/g, '').length >= 8 && !!operator;

  const load = useCallback(() => {
    MoneyApi.wallet()
      .then((w) => setBalance(w.balance))
      .catch(() => undefined);
    MerchantApi.withdrawals()
      .then(setHistory)
      .catch(() => undefined);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    RatesApi.paymentMethods(countryCode)
      .then((m) => {
        const ops = m.mobileMoney?.operators ?? [];
        setOperators(ops);
        setOperator((cur) => (ops.includes(cur) ? cur : ops[0] ?? ''));
      })
      .catch(() => setOperators([]));
  }, [countryCode]);

  const submit = (code: string) => {
    setBusy(true);
    setError(null);
    MerchantApi.withdraw({ amount: value, phone: fullPhone, operator, pin: code })
      .then((w) => {
        setDone(w);
        load();
      })
      .catch((e) => {
        setError(e.message);
        setPin('');
      })
      .finally(() => setBusy(false));
  };

  const onDigit = (d: string) => {
    if (busy || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) submit(next);
  };

  if (done) {
    return (
      <Screen footer={<Button title="Terminé" onPress={() => router.back()} />}>
        <Header title="Retrait demandé ✅" />
        <Panel>
          <KeyValue label="Montant" value={eur(done.amount)} />
          <KeyValue label="Vous recevrez" value={amountIn(done.localAmount, done.localCurrency)} strong />
          <KeyValue label="Sur" value={`${done.phone} · ${OPERATOR_LABEL[done.operator] ?? done.operator}`} />
        </Panel>
        <Text style={[type.body, { color: colors.muted }]}>
          Le versement est fait en général le jour même. Vous recevrez une notification dès que l'argent est envoyé.
        </Text>
      </Screen>
    );
  }

  if (step === 'pin') {
    return (
      <Screen>
        <Header title="Code PIN" onBack={() => (setStep('form'), setPin(''), setError(null))} />
        <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>
          Confirmez le retrait de {eur(value)} vers {fullPhone}
        </Text>
        <PinDots length={4} filled={pin.length} error={!!error} />
        <ErrorBanner message={error} />
        <PinPad onDigit={onDigit} onDelete={() => setPin((p) => p.slice(0, -1))} />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title="Continuer" onPress={() => setStep('pin')} disabled={!valid} />}>
      <Header title="Retirer sur Mobile Money" />
      <Text style={[type.body, { color: colors.muted }]}>Solde disponible : {balance == null ? '—' : eur(balance)}</Text>
      <Field
        label="Montant à retirer (€)"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
        keyboardType="decimal-pad"
        error={amount && !amountOk ? (value < 5 ? 'Minimum 5 €' : 'Supérieur à votre solde') : null}
      />
      {balance ? (
        <Pressable onPress={() => setAmount(String(balance).replace('.', ','))}>
          <Text style={[type.label, { color: colors.primary }]}>Tout retirer ({eur(balance)})</Text>
        </Pressable>
      ) : null}
      <PhoneField
        label="Numéro Mobile Money"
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
      {amountOk ? (
        <Panel>
          <KeyValue label="Vous recevrez environ" value={amountIn(Math.round(value * XOF_PER_EUR), countryCode === 'CM' ? 'XAF' : 'XOF')} strong />
          <KeyValue label="Frais de retrait" value="Gratuit" />
        </Panel>
      ) : null}

      {history.length ? (
        <View style={{ gap: space.sm }}>
          <Text style={[type.h3, { color: colors.text }]}>Mes retraits</Text>
          {history.map((w) => {
            const st = WITHDRAWAL_STATUS[w.status];
            return (
              <View key={w.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.label, { color: colors.text }]}>{amountIn(w.localAmount, w.localCurrency)}</Text>
                  <Text style={[type.bodySmall, { color: colors.muted }]}>
                    {w.phone} · {dayLabel(w.createdAt)}
                  </Text>
                  {w.note ? <Text style={[type.bodySmall, { color: colors.error }]}>{w.note}</Text> : null}
                </View>
                <Badge label={st.label} color={st.color} bg={st.bg} />
              </View>
            );
          })}
        </View>
      ) : null}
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
});
