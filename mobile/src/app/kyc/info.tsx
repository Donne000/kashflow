import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Button, Field, Header, Screen, StepBar } from '../../components/ui';
import { toIsoDate, useKyc } from '../../lib/kyc';
import { space } from '../../theme';

/** 23 — Informations personnelles (Étape 1 sur 3) */
export default function KycInfo() {
  const { draft, set } = useKyc();
  const dateOk = !!toIsoDate(draft.birthDate);
  const valid =
    draft.legalLastName.trim() &&
    draft.firstNames.trim() &&
    dateOk &&
    draft.nationality.trim() &&
    draft.address.trim() &&
    draft.postalCode.trim() &&
    draft.city.trim();

  const formatDate = (v: string) => {
    const d = v.replace(/\D/g, '').slice(0, 8);
    return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join(' / ');
  };

  return (
    <Screen footer={<Button title="Continuer" disabled={!valid} onPress={() => router.push('/kyc/document')} />}>
      <Header title="Informations personnelles" />
      <StepBar step={1} total={3} />
      <Field label="Nom légal" value={draft.legalLastName} onChangeText={(v) => set({ legalLastName: v.toUpperCase() })} autoCapitalize="characters" />
      <Field label="Prénom(s)" value={draft.firstNames} onChangeText={(v) => set({ firstNames: v })} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Field
          label="Date de naissance"
          value={draft.birthDate}
          onChangeText={(v) => set({ birthDate: formatDate(v) })}
          keyboardType="number-pad"
          placeholder="JJ / MM / AAAA"
          containerStyle={{ flex: 1 }}
          error={draft.birthDate.length >= 14 && !dateOk ? 'Date invalide' : null}
        />
        <Field label="Nationalité" value={draft.nationality} onChangeText={(v) => set({ nationality: v })} containerStyle={{ flex: 1 }} />
      </View>
      <Field label="Adresse" value={draft.address} onChangeText={(v) => set({ address: v })} autoComplete="street-address" />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Field label="Code postal" value={draft.postalCode} onChangeText={(v) => set({ postalCode: v })} keyboardType="number-pad" containerStyle={{ flex: 1 }} />
        <Field label="Ville" value={draft.city} onChangeText={(v) => set({ city: v })} containerStyle={{ flex: 1.4 }} />
      </View>
    </Screen>
  );
}
