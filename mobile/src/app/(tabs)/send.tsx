import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { Button, ErrorBanner, Field, Screen, StepBar } from '../../components/ui';
import { Corridor, MoneyApi } from '../../lib/api';
import { FLAGS, METHOD_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, space, type } from '../../theme';

/** 05 — Choisir le pays (Étape 1 sur 5) */
export default function ChooseCountry() {
  const send = useSend();
  const [corridors, setCorridors] = useState<Corridor[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    MoneyApi.corridors()
      .then((c) => {
        setCorridors(c);
        if (!send.corridor) send.set({ corridor: c[0] });
      })
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chaque nouvel envoi repart de zéro, en gardant le pays choisi.
  useFocusEffect(
    useCallback(() => {
      send.set({ beneficiary: null, transfer: null });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const list = (corridors ?? []).filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Screen
      footer={
        <Button
          title="Continuer"
          disabled={!send.corridor || send.corridor.currency !== 'XOF'}
          onPress={() => router.push('/send/amount')}
        />
      }
    >
      <Text style={[type.h3, { color: colors.text, textAlign: 'center', marginTop: space.sm }]}>Envoyer de l'argent</Text>
      <StepBar step={1} total={5} />
      <Text style={[type.h2, { color: colors.text }]}>Où envoyez-vous ?</Text>
      <Field
        label="Rechercher"
        value={query}
        onChangeText={setQuery}
        placeholder="Rechercher un pays"
        left={<Ionicons name="search" size={18} color={colors.muted} />}
      />
      <ErrorBanner message={error} />
      <Text style={[type.caption, { color: colors.muted }]}>PAYS DISPONIBLES</Text>
      {!corridors && !error ? <ActivityIndicator color={colors.primary} /> : null}
      <View style={{ gap: space.sm }}>
        {list.map((c) => {
          const soon = c.currency !== 'XOF';
          return (
            <SelectCard
              key={c.country}
              selected={send.corridor?.country === c.country}
              onPress={() => send.set({ corridor: c, beneficiary: null })}
              disabled={soon}
              left={<Text style={{ fontSize: 26 }}>{FLAGS[c.country]}</Text>}
              title={c.name}
              subtitle={soon ? 'Bientôt disponible' : `F CFA · ${c.methods.map((m) => METHOD_LABEL[m]).join(', ')}`}
            />
          );
        })}
      </View>
    </Screen>
  );
}
