import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TransferRow } from '../components/kit';
import { ErrorBanner, Header } from '../components/ui';
import { MoneyApi, Transfer } from '../lib/api';
import { colors, radius, space, type } from '../theme';

const FILTERS = [
  { id: undefined, label: 'Tous' },
  { id: 'IN_PROGRESS', label: 'En cours' },
  { id: 'DELIVERED', label: 'Livrés' },
  { id: 'FAILED', label: 'Échoués' },
] as const;

/** 14 — Transactions */
export default function Transactions() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>(undefined);
  const [list, setList] = useState<Transfer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setList(null);
      MoneyApi.transfers(filter, 100)
        .then(setList)
        .catch((e) => setError(e.message));
    }, [filter]),
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg }}>
        <Header title="Transactions" />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.label}
              onPress={() => setFilter(f.id)}
              style={[styles.chip, filter === f.id && styles.chipOn]}
            >
              <Text style={[type.label, { color: filter === f.id ? '#FFFFFF' : colors.text }]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: space.xl }}>
        <ErrorBanner message={error} />
        {!list && !error ? <ActivityIndicator color={colors.primary} /> : null}
        {list && list.length === 0 ? (
          <Text style={[type.body, { color: colors.muted, textAlign: 'center', marginTop: 40 }]}>Aucune transaction.</Text>
        ) : null}
        {list?.map((t) => (
          <TransferRow key={t.id} t={t} onPress={() => router.push({ pathname: '/transfer/[id]', params: { id: t.id } })} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
