import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { PhoneField } from '../../components/PhoneField';
import { Button, Header, Screen, StepBar } from '../../components/ui';
import { FundingMethod, MoneyApi, Quote, RatesApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { countryByCode, MOBILE_MONEY_COUNTRIES } from '../../lib/countries';
import { eur, OPERATOR_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, radius, space, type } from '../../theme';


/** 09 — Moyen de paiement (Étape 4 sur 5) : proposé selon le pays du client, avec le total exact de chaque option. */
export default function PaymentMethod() {
  const send = useSend();
  const { user } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);
  const [quotes, setQuotes] = useState<Partial<Record<FundingMethod, Quote>>>({});
  const [operators, setOperators] = useState<string[]>([]);

  const payerCountryCode =
    send.payerCountry || (user && MOBILE_MONEY_COUNTRIES.includes(user.country) ? user.country : 'BJ');
  const payerCountry = countryByCode(payerCountryCode)!;
  const userHasMomo = !!user && MOBILE_MONEY_COUNTRIES.includes(user.country);
  const currency = send.corridor?.currency ?? 'XOF';

  // Par défaut : Mobile Money pour les clients d'un pays où il existe, carte sinon.
  useEffect(() => {
    if (!send.payerCountry) send.set({ payerCountry: payerCountryCode, funding: userHasMomo ? 'MOBILE_MONEY' : 'CARD' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(
    useCallback(() => {
      MoneyApi.wallet()
        .then((w) => setBalance(w.balance))
        .catch(() => setBalance(null));
    }, []),
  );

  // Opérateurs du pays du numéro Mobile Money
  useEffect(() => {
    RatesApi.paymentMethods(payerCountryCode)
      .then((m) => {
        const ops = m.mobileMoney?.operators ?? [];
        setOperators(ops);
        if (!ops.includes(send.payerOperator)) send.set({ payerOperator: ops[0] ?? '' });
      })
      .catch(() => setOperators([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payerCountryCode]);

  // Total exact pour chaque moyen de paiement
  useEffect(() => {
    let alive = true;
    (['MOBILE_MONEY', 'CARD', 'WALLET'] as FundingMethod[]).forEach((f) =>
      RatesApi.quote(send.amount, currency, f, f === 'MOBILE_MONEY' ? payerCountryCode : user?.country)
        .then((q) => alive && setQuotes((all) => ({ ...all, [f]: q })))
        .catch(() => undefined),
    );
    return () => {
      alive = false;
    };
  }, [send.amount, currency, payerCountryCode, user?.country]);

  const total = quotes[send.funding]?.totalDebited;
  const walletOk = balance != null && !!quotes.WALLET && balance >= quotes.WALLET.totalDebited;
  const mmOk = send.funding !== 'MOBILE_MONEY' || (send.payerPhone.replace(/\D/g, '').length >= 8 && !!send.payerOperator);

  const sub = (f: FundingMethod, base: string) => (quotes[f] ? `${base} · total ${eur(quotes[f]!.totalDebited)}` : base);

  const option = (id: FundingMethod, title: string, subtitle: string, icon: string, disabled = false) => (
    <SelectCard
      key={id}
      selected={send.funding === id}
      onPress={() => send.set({ funding: id })}
      disabled={disabled}
      left={
        <View style={styles.logo}>
          <Text style={[type.caption, { color: colors.primary }]}>{icon}</Text>
        </View>
      }
      title={title}
      subtitle={subtitle}
    />
  );

  const cheapest = useMemo(() => {
    const vals = Object.entries(quotes).filter(([k]) => k !== 'WALLET' || walletOk) as [FundingMethod, Quote][];
    return vals.sort((a, b) => a[1].totalDebited - b[1].totalDebited)[0]?.[0];
  }, [quotes, walletOk]);

  return (
    <Screen
      footer={
        <Button
          title="Continuer"
          disabled={!mmOk || !total || (send.funding === 'WALLET' && !walletOk)}
          onPress={() => router.push('/send/summary')}
        />
      }
    >
      <Header title="Envoyer de l'argent" />
      <StepBar step={4} total={5} />
      <Text style={[type.h2, { color: colors.text }]}>Comment payez-vous ?</Text>
      <Text style={[type.body, { color: colors.muted, marginTop: -space.sm }]}>
        {total ? `Montant débité : ${eur(total)}` : 'Calcul des frais…'}
      </Text>
      {Object.keys(quotes).length === 0 ? <ActivityIndicator color={colors.primary} /> : null}
      <View style={{ gap: space.sm }}>
        {option(
          'MOBILE_MONEY',
          'Mobile Money',
          sub('MOBILE_MONEY', 'MTN, Moov, Orange, Wave, Celtiis…'),
          'MM',
        )}
        {option('CARD', 'Carte bancaire', sub('CARD', 'Visa, Mastercard · partout dans le monde'), 'CB')}
        {option(
          'WALLET',
          'Wallet KASHFLOW',
          balance == null
            ? 'Solde indisponible'
            : `Solde : ${eur(balance)}${walletOk ? ` · total ${eur(quotes.WALLET!.totalDebited)} · sans frais de paiement` : ' · insuffisant'}`,
          'KF',
          !walletOk,
        )}
      </View>
      {cheapest ? (
        <Text style={[type.bodySmall, { color: colors.success }]}>
          💡 Le moins cher : {cheapest === 'WALLET' ? 'le wallet' : cheapest === 'CARD' ? 'la carte' : 'le Mobile Money'}
        </Text>
      ) : null}

      {send.funding === 'MOBILE_MONEY' ? (
        <View style={{ gap: space.md }}>
          <PhoneField
            label="Votre numéro Mobile Money"
            value={send.payerPhone}
            onChangeText={(v) => send.set({ payerPhone: v })}
            country={payerCountry}
            onChangeCountry={(c) => send.set({ payerCountry: c.code })}
            countries={MOBILE_MONEY_COUNTRIES}
          />
          <Text style={[type.label, { color: colors.text }]}>Votre opérateur</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {operators.map((op) => (
              <Pressable
                key={op}
                onPress={() => send.set({ payerOperator: op })}
                style={[styles.chip, send.payerOperator === op && styles.chipOn]}
              >
                <Text style={[type.label, { color: send.payerOperator === op ? '#FFFFFF' : colors.text }]}>
                  {OPERATOR_LABEL[op] ?? op}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={[type.bodySmall, { color: colors.muted }]}>
            Mobile Money disponible au Bénin, en Côte d'Ivoire, au Sénégal, au Togo, au Cameroun et au Burkina Faso. Ailleurs, payez par carte.
          </Text>
        </View>
      ) : null}

      <View style={styles.secure}>
        <Ionicons name="shield-checkmark-outline" size={22} color={colors.success} />
        <View style={{ flex: 1 }}>
          <Text style={[type.label, { color: colors.success }]}>Paiement sécurisé par notre partenaire.</Text>
          <Text style={[type.bodySmall, { color: colors.success }]}>KASHFLOW ne stocke pas vos données de carte.</Text>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 44,
    height: 30,
    borderRadius: 6,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  secure: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.successSoft,
  },
});
