import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TransferRow } from '../components/kit';
import { Sheet } from '../components/Sheet';
import { Button, ErrorBanner, Header } from '../components/ui';
import { FLAGS } from '../lib/format';
import { MoneyApi, Transfer } from '../lib/api';
import { colors, radius, space, type } from '../theme';

const FILTERS = [
  { id: undefined, label: 'Tous' },
  { id: 'IN_PROGRESS', label: 'En cours' },
  { id: 'DELIVERED', label: 'Livrés' },
  { id: 'FAILED', label: 'Échoués' },
] as const;

const PERIODS = [
  { days: 0, label: 'Tout' },
  { days: 7, label: '7 jours' },
  { days: 30, label: '30 jours' },
  { days: 90, label: '3 mois' },
] as const;

/** 14 — Transactions · 40 — Filtres */
export default function Transactions() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>(undefined);
  const [days, setDays] = useState(0);
  const [country, setCountry] = useState<string | undefined>(undefined);
  const [countries, setCountries] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<{ status: (typeof FILTERS)[number]['id']; days: number; country?: string }>({ status: undefined, days: 0 });
  const [list, setList] = useState<Transfer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setList(null);
      MoneyApi.transfers(filter, 100, { days, country })
        .then(setList)
        .catch((e) => setError(e.message));
      MoneyApi.beneficiaries()
        .then((bs) => setCountries([...new Set(bs.map((b) => b.country))]))
        .catch(() => undefined);
    }, [filter, days, country]),
  );

  const active = (days ? 1 : 0) + (country ? 1 : 0);
  const openSheet = () => {
    setDraft({ status: filter, days, country });
    setSheet(true);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <View style={{ paddingHorizontal: space.xl, gap: space.lg }}>
        <Header title="Transactions" />
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.label}
              onPress={() => setFilter(f.id)}
              style={[styles.chip, filter === f.id && styles.chipOn]}
            >
              <Text style={[type.label, { color: filter === f.id ? '#FFFFFF' : colors.text }]}>{f.label}</Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Pressable onPress={openSheet} style={[styles.chip, active > 0 && styles.chipOn]} accessibilityLabel="Filtres">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="options-outline" size={16} color={active ? '#FFFFFF' : colors.text} />
              {active ? <Text style={[type.label, { color: '#FFFFFF' }]}>{active}</Text> : null}
            </View>
          </Pressable>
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
      <Sheet visible={sheet} onClose={() => setSheet(false)} title="Filtres">
        <Text style={[type.label, { color: colors.muted }]}>Période</Text>
        <View style={styles.wrap}>
          {PERIODS.map((p) => (
            <Pressable key={p.days} onPress={() => setDraft({ ...draft, days: p.days })} style={[styles.chip, draft.days === p.days && styles.chipOn]}>
              <Text style={[type.label, { color: draft.days === p.days ? '#FFFFFF' : colors.text }]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[type.label, { color: colors.muted }]}>Statut</Text>
        <View style={styles.wrap}>
          {FILTERS.map((f) => (
            <Pressable key={f.label} onPress={() => setDraft({ ...draft, status: f.id })} style={[styles.chip, draft.status === f.id && styles.chipOn]}>
              <Text style={[type.label, { color: draft.status === f.id ? '#FFFFFF' : colors.text }]}>{f.label}</Text>
            </Pressable>
          ))}
        </View>
        {countries.length ? (
          <>
            <Text style={[type.label, { color: colors.muted }]}>Pays de destination</Text>
            <View style={styles.wrap}>
              <Pressable onPress={() => setDraft({ ...draft, country: undefined })} style={[styles.chip, !draft.country && styles.chipOn]}>
                <Text style={[type.label, { color: !draft.country ? '#FFFFFF' : colors.text }]}>Tous</Text>
              </Pressable>
              {countries.map((c) => (
                <Pressable key={c} onPress={() => setDraft({ ...draft, country: c })} style={[styles.chip, draft.country === c && styles.chipOn]}>
                  <Text style={[type.label, { color: draft.country === c ? '#FFFFFF' : colors.text }]}>
                    {FLAGS[c] ?? ''} {c}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
          <Button
            title="Réinitialiser"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => setDraft({ status: undefined, days: 0, country: undefined })}
          />
          <Button
            title="Appliquer"
            style={{ flex: 1 }}
            onPress={() => {
              setFilter(draft.status);
              setDays(draft.days);
              setCountry(draft.country);
              setSheet(false);
            }}
          />
        </View>
      </Sheet>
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
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
