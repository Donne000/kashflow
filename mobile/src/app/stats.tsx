import { prepareBrowser } from '../lib/browser';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, ErrorBanner, Header, Screen } from '../components/ui';
import { ExtraApi, Stats } from '../lib/api';
import { eur, FLAGS } from '../lib/format';
import { colors, fonts, radius, space, type } from '../theme';

const PERIODS: { id: Stats['period']; label: string; days: number }[] = [
  { id: 'week', label: '7 jours', days: 7 },
  { id: 'month', label: '4 semaines', days: 28 },
  { id: 'year', label: '12 mois', days: 366 },
];

/** 46 — Statistiques */
export default function StatsScreen() {
  const [period, setPeriod] = useState<Stats['period']>('month');
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setData(null);
      ExtraApi.stats(period)
        .then(setData)
        .catch((e) => setError(e.message));
    }, [period]),
  );

  const max = Math.max(1, ...(data?.series.map((s) => s.amount) ?? [1]));

  const exportPdf = async () => {
    setExporting(true);
    const browser = prepareBrowser();
    try {
      const { url } = await ExtraApi.statementLink(PERIODS.find((p) => p.id === period)!.days);
      await browser.open(url);
    } catch (e: any) {
      browser.cancel();
      setError(e.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen footer={<Button title="Exporter le relevé en PDF" variant="secondary" onPress={exportPdf} loading={exporting} />}>
      <Header title="Statistiques" />
      <View style={styles.tabs}>
        {PERIODS.map((p) => (
          <Pressable key={p.id} style={[styles.tab, period === p.id && styles.tabOn]} onPress={() => setPeriod(p.id)}>
            <Text style={[type.label, { color: period === p.id ? '#FFFFFF' : colors.text }]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorBanner message={error} />
      {!data ? (
        !error ? <ActivityIndicator color={colors.primary} /> : null
      ) : (
        <>
          <View style={styles.card}>
            <Text style={[type.bodySmall, { color: colors.muted }]}>Total envoyé</Text>
            <Text style={styles.total}>{eur(data.totalSent)}</Text>
            <View style={styles.chart}>
              {data.series.map((s, i) => {
                const last = i === data.series.length - 1;
                return (
                  <View key={i} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          { height: `${Math.max(s.amount > 0 ? 6 : 2, (s.amount / max) * 100)}%`, backgroundColor: last ? colors.primary : colors.primarySoft },
                        ]}
                      />
                    </View>
                    <Text style={[type.bodySmall, { color: colors.muted, fontSize: 10 }]} numberOfLines={1}>
                      {s.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.grid}>
            <Tile label="Transferts" value={String(data.transfers)} />
            <Tile label="Montant moyen" value={eur(data.average)} />
            <Tile label="Frais payés" value={eur(data.feesPaid)} />
            <Tile label="Reçu" value={eur(data.received)} color={colors.success} />
          </View>

          <Text style={[type.h3, { color: colors.text }]}>Bénéficiaires principaux</Text>
          {data.topBeneficiaries.length === 0 ? (
            <Text style={[type.body, { color: colors.muted }]}>Aucun envoi sur cette période.</Text>
          ) : (
            data.topBeneficiaries.map((b) => (
              <View key={b.name} style={styles.row}>
                <Text style={{ fontSize: 22 }}>{FLAGS[b.country] ?? '🌍'}</Text>
                <Text style={[type.label, { color: colors.text, flex: 1 }]}>{b.name}</Text>
                <Text style={[type.label, { color: colors.text }]}>{eur(b.amount)}</Text>
              </View>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

function Tile({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.tile}>
      <Text style={[type.bodySmall, { color: colors.muted }]}>{label}</Text>
      <Text style={[type.h3, { color: color ?? colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: space.sm },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  card: { backgroundColor: colors.surface, borderRadius: radius.xxl, padding: space.xl, borderWidth: 1, borderColor: colors.border, gap: 4 },
  total: { fontFamily: fonts.bold, fontSize: 32, color: colors.text },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 150, marginTop: space.lg },
  barCol: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
