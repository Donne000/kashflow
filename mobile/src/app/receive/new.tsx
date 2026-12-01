import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyValue, Panel } from '../../components/kit';
import { Button, ErrorBanner, Field, Header, Screen } from '../../components/ui';
import { MerchantApi } from '../../lib/api';
import { eur } from '../../lib/format';
import { colors, fonts, radius, space, type } from '../../theme';

const QUICK = [10, 20, 50, 100];

/** 45 — Demande d'argent : montant + motif, puis partage (WhatsApp, SMS, e-mail, QR). */
export default function NewPaymentRequest() {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [quote, setQuote] = useState<{ commission: number; net: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value = Number(amount.replace(',', '.'));
  const amountOk = value >= 5 && value <= 2000;
  const valid = amountOk && description.trim().length >= 2;

  useEffect(() => {
    if (!amountOk) return setQuote(null);
    const t = setTimeout(() => {
      MerchantApi.quote(value)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 250);
    return () => clearTimeout(t);
  }, [value, amountOk]);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const r = await MerchantApi.create(value, description.trim());
      router.replace({ pathname: '/receive/[id]', params: { id: r.id, fresh: '1' } });
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title="Créer la demande" onPress={submit} loading={loading} disabled={!valid} />}>
      <Header title="Demander de l'argent" />
      <View style={styles.amountBox}>
        <Text style={[type.bodySmall, { color: colors.muted }]}>Montant demandé</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' }}>
          <TextInput
            value={amount}
            onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.border}
            style={styles.amount}
            maxLength={7}
            accessibilityLabel="Montant demandé en euros"
          />
          <Text style={styles.euro}>€</Text>
        </View>
        {amount && !amountOk ? <Text style={[type.bodySmall, { color: colors.error }]}>Entre 5 € et 2 000 €</Text> : null}
        <View style={styles.quick}>
          {QUICK.map((q) => (
            <Pressable key={q} onPress={() => setAmount(String(q))} style={[styles.chip, value === q && styles.chipOn]}>
              <Text style={[type.label, { color: value === q ? '#FFFFFF' : colors.text }]}>{q} €</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Field
        label="Motif"
        value={description}
        onChangeText={setDescription}
        placeholder="Ex. Robe wax taille M, loyer de décembre…"
        maxLength={120}
      />
      {quote ? (
        <Panel>
          <KeyValue label="Payé par la personne" value={eur(value)} />
          <KeyValue label="Frais KASHFLOW" value={`− ${eur(quote.commission)}`} />
          <KeyValue label="Vous recevez" value={eur(quote.net)} strong valueColor={colors.success} />
        </Panel>
      ) : null}
      <Text style={[type.bodySmall, { color: colors.muted }]}>
        La personne paie par carte bancaire depuis n'importe quel pays, sans installer l'application. Les frais de carte sont ajoutés à
        son paiement.
      </Text>
      <ErrorBanner message={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  quick: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
