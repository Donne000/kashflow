import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyValue } from '../../components/kit';
import { Button, ErrorBanner, Header, Screen, StepBar } from '../../components/ui';
import { Quote, RatesApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { MOBILE_MONEY_COUNTRIES } from '../../lib/countries';
import { amountIn, currencyLabel, eur, rateLabel } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, fonts, radius, space, type } from '../../theme';

const MIN = 10;
const MAX = 2000;

/** 06 — Saisir le montant (Étape 2 sur 5) */
export default function Amount() {
  const send = useSend();
  const { user } = useAuth();
  // Estimation avec le moyen de paiement le plus probable : Mobile Money si disponible dans le pays du client.
  const payerCountry = user?.country;
  const estFunding =
    send.payerCountry && send.funding !== 'WALLET'
      ? send.funding
      : payerCountry && MOBILE_MONEY_COUNTRIES.includes(payerCountry)
        ? 'MOBILE_MONEY'
        : 'CARD';
  const currency = send.corridor?.currency ?? 'XOF';
  const [text, setText] = useState(String(send.amount).replace('.', ','));
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);

  const amount = Number(text.replace(',', '.'));
  const valid = Number.isFinite(amount) && amount >= MIN && amount <= MAX && /^\d+([.,]\d{0,2})?$/.test(text);

  useEffect(() => {
    if (!valid) {
      setQuote(null);
      return;
    }
    const t = setTimeout(() => {
      RatesApi.quote(amount, currency, estFunding, payerCountry)
        .then((q) => {
          setQuote(q);
          setError(null);
        })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [amount, valid, currency, estFunding, payerCountry]);

  const receiver = send.beneficiary?.firstName ?? 'Votre proche';

  return (
    <Screen
      footer={
        <Button
          title="Continuer"
          disabled={!valid || !quote}
          onPress={() => {
            send.set({ amount });
            router.push('/send/beneficiary');
          }}
        />
      }
    >
      <Header title="Envoyer de l'argent" />
      <StepBar step={2} total={5} />
      <View style={[styles.box, styles.boxActive]}>
        <Text style={[type.bodySmall, { color: colors.muted }]}>Vous envoyez</Text>
        <View style={styles.line}>
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.replace(/[^\d.,]/g, ''))}
            keyboardType="decimal-pad"
            style={styles.amount}
            accessibilityLabel="Montant envoyé en euros"
            autoFocus
          />
          <View style={styles.currency}>
            <Text style={type.label}>🇫🇷 EUR</Text>
          </View>
        </View>
      </View>
      <View style={styles.swap}>
        <Ionicons name="chevron-down" size={18} color={colors.text} />
      </View>
      <View style={styles.box}>
        <Text style={[type.bodySmall, { color: colors.muted }]}>{receiver} reçoit</Text>
        <View style={styles.line}>
          <Text style={styles.amount} numberOfLines={1} adjustsFontSizeToFit>
            {quote ? quote.receiveAmount.toLocaleString('fr-FR') : '—'}
          </Text>
          <View style={styles.currency}>
            <Text style={type.label}>
              {send.corridor?.flag} {currencyLabel(currency)}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.details}>
        <KeyValue label="Taux de change" value={quote ? rateLabel(quote.rate, currency) : '—'} />
        <KeyValue label="Frais KASHFLOW" value={quote ? eur(quote.commission) : '—'} />
        <KeyValue label="Frais de paiement (estimés)" value={quote ? eur(quote.processingFee) : '—'} />
        <KeyValue
          label="Délai estimé"
          value={send.corridor?.instant ? 'En général le jour même' : '1 à 2 jours ouvrés'}
          valueColor={colors.success}
        />
        <View style={{ height: 1, backgroundColor: colors.border, marginVertical: space.sm }} />
        <KeyValue label="Total débité" value={quote ? eur(quote.totalDebited) : '—'} strong />
        <Text style={[type.bodySmall, { color: colors.muted }]}>
          Taux réel du marché, sans marge cachée. Les frais de paiement dépendent du moyen choisi (gratuits avec le wallet).
        </Text>
      </View>
      <ErrorBanner message={error} />
      <View style={styles.info}>
        <Ionicons name="information-circle" size={18} color={colors.info} />
        <Text style={[type.bodySmall, { color: colors.info }]}>
          Min. {eur(MIN)} – max. {eur(MAX)} par transfert
          {quote ? ` · ${amountIn(quote.receiveAmount, currency)}` : ''}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: space.xs,
  },
  boxActive: { borderColor: colors.primary, borderWidth: 1.5 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amount: { fontFamily: fonts.bold, fontSize: 32, color: colors.text, flex: 1, padding: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  currency: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  swap: {
    alignSelf: 'center',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: -space.xl,
    zIndex: 1,
  },
  details: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  info: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: colors.infoSoft },
});
