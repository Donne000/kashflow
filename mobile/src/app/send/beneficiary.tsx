import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { Avatar, Button, ErrorBanner, Field, Header, Screen, StepBar } from '../../components/ui';
import { Beneficiary, MoneyApi } from '../../lib/api';
import { avatarColor, beneficiarySubtitle, initials } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, space, type } from '../../theme';

/** 07 — Choisir le bénéficiaire (Étape 3 sur 5) */
export default function ChooseBeneficiary() {
  const send = useSend();
  const [list, setList] = useState<Beneficiary[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const country = send.corridor?.country ?? 'BJ';

  useFocusEffect(
    useCallback(() => {
      MoneyApi.beneficiaries(country)
        .then(setList)
        .catch((e) => setError(e.message));
    }, [country]),
  );

  const q = query.trim().toLowerCase();
  const shown = (list ?? []).filter(
    (b) => !q || `${b.firstName} ${b.lastName}`.toLowerCase().includes(q) || (b.phone ?? '').includes(q),
  );

  return (
    <Screen
      footer={
        <Button title="Continuer" disabled={!send.beneficiary} onPress={() => router.push('/send/payment')} />
      }
    >
      <Header title="Envoyer de l'argent" />
      <StepBar step={3} total={5} />
      <Text style={[type.h2, { color: colors.text }]}>À qui envoyez-vous ?</Text>
      <Field
        label="Rechercher"
        value={query}
        onChangeText={setQuery}
        placeholder="Nom ou numéro"
        left={<Ionicons name="search" size={18} color={colors.muted} />}
      />
      <ErrorBanner message={error} />
      <Text style={[type.caption, { color: colors.muted }]}>{send.corridor?.flag} BÉNÉFICIAIRES · {send.corridor?.name.toUpperCase()}</Text>
      {!list && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {list && list.length === 0 ? (
        <Text style={[type.body, { color: colors.muted }]}>Aucun bénéficiaire enregistré dans ce pays.</Text>
      ) : null}
      <View style={{ gap: space.sm }}>
        {shown.map((b) => (
          <SelectCard
            key={b.id}
            selected={send.beneficiary?.id === b.id}
            onPress={() => send.set({ beneficiary: b })}
            left={<Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={40} />}
            title={`${b.firstName} ${b.lastName}`}
            subtitle={beneficiarySubtitle(b)}
          />
        ))}
      </View>
      <Button title="+ Nouveau bénéficiaire" variant="secondary" onPress={() => router.push('/send/new-beneficiary')} />
    </Screen>
  );
}
