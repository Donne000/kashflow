import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyValue, Panel } from '../components/kit';
import { PhoneField } from '../components/PhoneField';
import { PinDots, PinPad } from '../components/PinPad';
import { Avatar, Button, ErrorBanner, Field, Header, IconBadge, Screen } from '../components/ui';
import { ExtraApi, KashflowUser, MoneyApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { countryByCode, countryFromDial, toE164 } from '../lib/countries';
import { eur, FLAGS } from '../lib/format';
import { colors, fonts, radius, space, type } from '../theme';

/** Envoi gratuit et instantané vers un autre utilisateur KASHFLOW (QR code scanné ou numéro). */
export default function P2P() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  const { user } = useAuth();
  const own = user ? countryFromDial(user.phone) : undefined;
  const [countryCode, setCountryCode] = useState(own?.code ?? 'BJ');
  const [phone, setPhone] = useState('');
  const [dest, setDest] = useState<KashflowUser | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [balance, setBalance] = useState<number | null>(null);
  const [step, setStep] = useState<'who' | 'amount' | 'pin' | 'done'>('who');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const country = countryByCode(countryCode)!;
  const value = Number(amount.replace(',', '.'));
  const amountOk = value >= 5 && balance != null && value <= balance;

  useFocusEffect(
    useCallback(() => {
      MoneyApi.wallet()
        .then((w) => setBalance(w.balance))
        .catch(() => undefined);
    }, []),
  );

  // Ouvert depuis un QR code : le destinataire est déjà connu.
  useEffect(() => {
    if (!to) return;
    ExtraApi.lookup(String(to))
      .then((u) => {
        setDest(u);
        setStep('amount');
      })
      .catch((e) => setError(e.message));
  }, [to]);

  const find = async () => {
    setBusy(true);
    setError(null);
    try {
      setDest(await ExtraApi.lookup(toE164(phone, country.dial)));
      setStep('amount');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (code: string) => {
    if (!dest) return;
    setBusy(true);
    setError(null);
    ExtraApi.sendToUser({ to: dest.id, amount: value, pin: code, note: note.trim() || undefined })
      .then(() => setStep('done'))
      .catch((e) => {
        setError(e.message);
        setPin('');
      })
      .finally(() => setBusy(false));
  };

  if (step === 'done' && dest) {
    return (
      <Screen footer={<Button title="Terminé" onPress={() => router.replace('/(tabs)/home')} />}>
        <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xxxl }}>
          <IconBadge name="checkmark" color={colors.success} halo={colors.successSoft} size={88} />
          <Text style={[type.h2, { color: colors.text }]}>Envoyé !</Text>
          <Text style={[type.h1, { color: colors.primary }]}>{eur(value)}</Text>
          <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>
            {dest.name} a reçu l'argent sur son solde KASHFLOW. C'était gratuit.
          </Text>
        </View>
      </Screen>
    );
  }

  if (step === 'pin') {
    return (
      <Screen>
        <Header title="Code PIN" onBack={() => (setStep('amount'), setPin(''), setError(null))} />
        <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>
          Confirmez l'envoi de {eur(value)} à {dest?.name}
        </Text>
        <PinDots length={4} filled={pin.length} error={!!error} />
        <ErrorBanner message={error} />
        <PinPad
          onDigit={(d) => {
            if (busy || pin.length >= 4) return;
            const next = pin + d;
            setPin(next);
            if (next.length === 4) submit(next);
          }}
          onDelete={() => setPin((p) => p.slice(0, -1))}
        />
      </Screen>
    );
  }

  if (step === 'amount' && dest) {
    return (
      <Screen footer={<Button title="Continuer" onPress={() => setStep('pin')} disabled={!amountOk} />}>
        <Header title="Envoyer" onBack={to ? undefined : () => (setStep('who'), setDest(null))} />
        <View style={styles.dest}>
          <Avatar initials={dest.name.slice(0, 2).toUpperCase()} color={colors.primary} size={48} uri={dest.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={[type.h3, { color: colors.text }]}>{dest.name}</Text>
            <Text style={[type.bodySmall, { color: colors.muted }]}>{FLAGS[dest.country] ?? ''} Utilisateur KASHFLOW</Text>
          </View>
        </View>
        <View style={styles.amountBox}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' }}>
            <TextInput
              value={amount}
              onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.border}
              style={styles.amount}
              maxLength={7}
              autoFocus
              accessibilityLabel="Montant en euros"
            />
            <Text style={styles.euro}>€</Text>
          </View>
          <Text style={[type.bodySmall, { color: amount && !amountOk ? colors.error : colors.muted }]}>
            {amount && value < 5 ? 'Minimum 5 €' : amount && balance != null && value > balance ? 'Solde insuffisant' : `Solde : ${balance == null ? '—' : eur(balance)}`}
          </Text>
          {balance != null && balance < 5 ? (
            <Pressable onPress={() => router.push('/wallet-topup')}>
              <Text style={[type.label, { color: colors.primary }]}>Recharger mon solde</Text>
            </Pressable>
          ) : null}
        </View>
        <Field label="Message (facultatif)" value={note} onChangeText={setNote} placeholder="Ex. Pour le marché" maxLength={80} />
        {amountOk ? (
          <Panel>
            <KeyValue label={`${dest.name} reçoit`} value={eur(value)} strong />
            <KeyValue label="Frais" value="Gratuit" valueColor={colors.success} />
            <KeyValue label="Délai" value="Instantané" />
          </Panel>
        ) : null}
        <ErrorBanner message={error} />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title="Rechercher" onPress={find} loading={busy} disabled={phone.replace(/\D/g, '').length < 7} />}>
      <Header title="Envoyer à un utilisateur" />
      <Text style={[type.body, { color: colors.muted }]}>
        Envoyez de l'argent depuis votre solde à un autre utilisateur KASHFLOW : gratuit et instantané. Vous pouvez aussi scanner son QR
        code avec l'appareil photo de votre téléphone.
      </Text>
      <PhoneField label="Son numéro de téléphone" value={phone} onChangeText={setPhone} country={country} onChangeCountry={(c) => setCountryCode(c.code)} />
      <ErrorBanner message={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  amountBox: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    padding: space.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  amount: { fontFamily: fonts.bold, fontSize: 48, color: colors.text, minWidth: 60, textAlign: 'center', padding: 0 },
  euro: { fontFamily: fonts.bold, fontSize: 28, color: colors.muted, marginLeft: 4 },
});
