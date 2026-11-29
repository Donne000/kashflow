import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { Button, ErrorBanner, Field, Header, Screen } from '../../components/ui';
import { MoneyApi, PayoutMethod } from '../../lib/api';
import { FLAGS, OPERATOR_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, radius, space, type } from '../../theme';

const METHODS: { id: PayoutMethod; title: string; sub: string; delay: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'MOBILE_MONEY', title: 'Mobile Money', sub: 'MTN MoMo, Moov Money, Celtiis Cash', delay: 'Quelques minutes', icon: 'phone-portrait-outline' },
  { id: 'BANK', title: 'Virement bancaire', sub: 'Vers un compte local', delay: '1 à 2 jours ouvrés', icon: 'business-outline' },
  { id: 'CASH', title: 'Retrait en espèces', sub: 'Dans une agence partenaire', delay: 'Le jour même', icon: 'cash-outline' },
];

/** 32 / 08 / 33 — Nouveau bénéficiaire : pays, mode de réception et coordonnées */
export default function NewBeneficiary() {
  const send = useSend();
  const corridor = send.corridor!;
  const [method, setMethod] = useState<PayoutMethod>(corridor.methods[0]);
  const [operator, setOperator] = useState(corridor.operators[0] ?? '');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [bankName, setBankName] = useState('');
  const [account, setAccount] = useState('');
  const [favorite, setFavorite] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const digits = phone.replace(/\D/g, '');
  const valid =
    firstName.trim() &&
    lastName.trim() &&
    (method === 'BANK' ? bankName.trim() && account.trim().length >= 6 : digits.length >= 8);

  const save = async () => {
    setError(null);
    setLoading(true);
    try {
      const b = await MoneyApi.createBeneficiary({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        country: corridor.country,
        method,
        operator: method === 'MOBILE_MONEY' ? operator : undefined,
        phone: method === 'BANK' ? undefined : corridor.dial + digits.replace(new RegExp(`^${corridor.dial.slice(1)}`), ''),
        bankName: method === 'BANK' ? bankName.trim() : undefined,
        accountNumber: method === 'BANK' ? account.replace(/\s/g, '') : undefined,
        favorite,
      });
      send.set({ beneficiary: b });
      router.back();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title="Enregistrer le bénéficiaire" onPress={save} loading={loading} disabled={!valid} />}>
      <Header title="Nouveau bénéficiaire" />
      <Text style={[type.h2, { color: colors.text }]}>Pays et mode de réception</Text>
      <View style={styles.country}>
        <Text style={{ fontSize: 22 }}>{FLAGS[corridor.country]}</Text>
        <Text style={[type.body, { color: colors.text, flex: 1 }]}>{corridor.name}</Text>
      </View>
      <Text style={[type.label, { color: colors.text }]}>Comment recevra-t-il l'argent ?</Text>
      <View style={{ gap: space.sm }}>
        {METHODS.filter((m) => corridor.methods.includes(m.id)).map((m) => (
          <SelectCard
            key={m.id}
            selected={method === m.id}
            onPress={() => setMethod(m.id)}
            left={
              <View style={styles.methodIcon}>
                <Ionicons name={m.icon} size={20} color={colors.primary} />
              </View>
            }
            title={m.title}
            subtitle={`${m.sub} · ${m.delay}`}
          />
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Field label="Prénom" value={firstName} onChangeText={setFirstName} containerStyle={{ flex: 1 }} />
        <Field label="Nom" value={lastName} onChangeText={setLastName} containerStyle={{ flex: 1 }} />
      </View>

      {method === 'MOBILE_MONEY' ? (
        <View style={{ gap: 6 }}>
          <Text style={[type.label, { color: colors.text }]}>Opérateur</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {corridor.operators.map((op) => (
              <Pressable
                key={op}
                onPress={() => setOperator(op)}
                style={[styles.chip, operator === op && styles.chipOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: operator === op }}
              >
                <Text style={[type.label, { color: operator === op ? '#FFFFFF' : colors.text }]}>
                  {OPERATOR_LABEL[op] ?? op}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {method === 'BANK' ? (
        <>
          <Field label="Banque" value={bankName} onChangeText={setBankName} placeholder="Ecobank, BOA, UBA…" />
          <Field label="Numéro de compte / IBAN" value={account} onChangeText={setAccount} autoCapitalize="characters" />
        </>
      ) : (
        <Field
          label={method === 'MOBILE_MONEY' ? 'Numéro Mobile Money' : 'Téléphone du bénéficiaire'}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="01 97 45 45 12"
          left={
            <Text style={type.body}>
              {FLAGS[corridor.country]} {corridor.dial}
            </Text>
          }
        />
      )}

      <View style={styles.favRow}>
        <Text style={[type.body, { color: colors.text, flex: 1 }]}>Ajouter aux favoris</Text>
        <Switch
          value={favorite}
          onValueChange={setFavorite}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor="#FFFFFF"
        />
      </View>
      <ErrorBanner message={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  country: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  methodIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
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
  favRow: { flexDirection: 'row', alignItems: 'center' },
});
