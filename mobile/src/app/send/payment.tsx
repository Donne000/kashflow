import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { Button, Field, Header, Screen, StepBar } from '../../components/ui';
import { FundingMethod, MoneyApi } from '../../lib/api';
import { eur, OPERATOR_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, radius, space, type } from '../../theme';

const PAYER_OPERATORS = ['ORANGE', 'MTN', 'MOOV', 'WAVE'];
const FEE = 1.99;

/** 09 — Moyen de paiement (Étape 4 sur 5) */
export default function PaymentMethod() {
  const send = useSend();
  const [balance, setBalance] = useState<number | null>(null);
  const total = Math.round((send.amount + FEE) * 100) / 100;

  useFocusEffect(
    useCallback(() => {
      MoneyApi.wallet()
        .then((w) => setBalance(w.balance))
        .catch(() => setBalance(null));
    }, []),
  );

  const walletOk = balance != null && balance >= total;
  const mmOk = send.funding !== 'MOBILE_MONEY' || send.payerPhone.replace(/\D/g, '').length >= 8;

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

  return (
    <Screen
      footer={
        <Button
          title="Continuer"
          disabled={!mmOk || (send.funding === 'WALLET' && !walletOk)}
          onPress={() => router.push('/send/summary')}
        />
      }
    >
      <Header title="Envoyer de l'argent" />
      <StepBar step={4} total={5} />
      <Text style={[type.h2, { color: colors.text }]}>Comment payez-vous ?</Text>
      <Text style={[type.body, { color: colors.muted, marginTop: -space.sm }]}>
        Le montant de {eur(total)} sera débité.
      </Text>
      <View style={{ gap: space.sm }}>
        {option('CARD', 'Carte bancaire', 'Visa, Mastercard · paiement sécurisé', 'CB')}
        {option('MOBILE_MONEY', 'Mobile Money', 'Orange Money, MTN, Moov, Wave', 'MM')}
        {option(
          'WALLET',
          'Wallet KASHFLOW',
          balance == null ? 'Solde indisponible' : `Solde : ${eur(balance)}${walletOk ? '' : ' · insuffisant'}`,
          'KF',
          !walletOk,
        )}
      </View>

      {send.funding === 'MOBILE_MONEY' ? (
        <View style={{ gap: space.md }}>
          <Text style={[type.label, { color: colors.text }]}>Votre opérateur</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {PAYER_OPERATORS.map((op) => (
              <Pressable
                key={op}
                onPress={() => send.set({ payerOperator: op })}
                style={[styles.chip, send.payerOperator === op && styles.chipOn]}
              >
                <Text style={[type.label, { color: send.payerOperator === op ? '#FFFFFF' : colors.text }]}>
                  {OPERATOR_LABEL[op]}
                </Text>
              </Pressable>
            ))}
          </View>
          <Field
            label="Numéro Mobile Money (format international)"
            value={send.payerPhone}
            onChangeText={(v) => send.set({ payerPhone: v })}
            keyboardType="phone-pad"
            placeholder="+229 01 46 97 25 65"
          />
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
