import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CountryPicker, PickerItem } from '../../components/CountryPicker';
import { SelectCard } from '../../components/kit';
import { Button, ErrorBanner, Screen, StepBar } from '../../components/ui';
import { Corridor, MoneyApi } from '../../lib/api';
import { currencyLabel, METHOD_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, radius, space, type, fonts } from '../../theme';

/** Pays mis en avant : Afrique (Mobile Money) puis Europe et Amérique du Nord. */
const POPULAR = ['BJ', 'CI', 'SN', 'TG', 'CM', 'BF', 'FR', 'BE', 'DE', 'IT', 'ES', 'GB', 'CH', 'US', 'CA'];

const subtitle = (c: Corridor) =>
  `${currencyLabel(c.currency)} · ${c.methods.map((m) => METHOD_LABEL[m]).join(', ')}${c.instant ? ' · en général le jour même' : ' · 1 à 2 jours ouvrés'}`;

/** 05 — Choisir le pays (Étape 1 sur 5) : tous les pays du monde. */
export default function ChooseCountry() {
  const send = useSend();
  const [corridors, setCorridors] = useState<Corridor[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    MoneyApi.corridors()
      .then((c) => {
        setCorridors(c);
        if (!send.corridor) send.set({ corridor: c.find((x) => x.country === 'BJ') ?? c[0] });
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

  const popular = useMemo(
    () => POPULAR.map((code) => corridors?.find((c) => c.country === code)).filter(Boolean) as Corridor[],
    [corridors],
  );
  const items = useMemo<PickerItem[]>(() => {
    if (!corridors) return [];
    const pop = popular.map((c) => ({ code: c.country, name: c.name, flag: c.flag, subtitle: subtitle(c), region: 'Pays fréquents' }));
    const all = [...corridors]
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      .map((c) => ({ code: c.country, name: c.name, flag: c.flag, subtitle: subtitle(c), region: 'Tous les pays' }));
    return [...pop, ...all];
  }, [corridors, popular]);

  const selected = send.corridor;
  const choose = (c: Corridor) => send.set({ corridor: c, beneficiary: null });

  return (
    <Screen footer={<Button title="Continuer" disabled={!selected} onPress={() => router.push('/send/amount')} />}>
      <Text style={[type.h3, { color: colors.text, textAlign: 'center', marginTop: space.sm }]}>Envoyer de l'argent</Text>
      <StepBar step={1} total={5} />
      <Pressable style={styles.p2p} onPress={() => router.push('/p2p')}>
        <View style={styles.p2pIcon}>
          <Ionicons name="people-outline" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[type.label, { color: colors.text }]}>À un utilisateur KASHFLOW</Text>
          <Text style={[type.bodySmall, { color: colors.muted }]}>Depuis votre solde · gratuit et instantané</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
      <Text style={[type.h2, { color: colors.text }]}>Où envoyez-vous ?</Text>
      <Pressable style={styles.search} onPress={() => setPicker(true)} accessibilityRole="search">
        <Ionicons name="search" size={18} color={colors.muted} />
        <Text style={[type.body, { color: colors.muted, flex: 1 }]}>Rechercher parmi tous les pays du monde</Text>
      </Pressable>
      <ErrorBanner message={error} />
      {!corridors && !error ? <ActivityIndicator color={colors.primary} /> : null}

      {selected && !POPULAR.includes(selected.country) ? (
        <SelectCard
          selected
          onPress={() => setPicker(true)}
          left={<Text style={{ fontSize: 26, fontFamily: fonts.regular }}>{selected.flag}</Text>}
          title={selected.name}
          subtitle={subtitle(selected)}
        />
      ) : null}

      <Text style={[type.caption, { color: colors.muted }]}>PAYS FRÉQUENTS</Text>
      <View style={{ gap: space.sm }}>
        {popular.map((c) => (
          <SelectCard
            key={c.country}
            selected={selected?.country === c.country}
            onPress={() => choose(c)}
            left={<Text style={{ fontSize: 26, fontFamily: fonts.regular }}>{c.flag}</Text>}
            title={c.name}
            subtitle={subtitle(c)}
          />
        ))}
      </View>
      <Button title={`Voir les ${corridors?.length ?? ''} pays`} variant="secondary" onPress={() => setPicker(true)} />

      <CountryPicker
        visible={picker}
        title="Pays de destination"
        items={items}
        selected={selected?.country}
        onSelect={(it) => {
          const c = corridors?.find((x) => x.country === it.code);
          if (c) choose(c);
        }}
        onClose={() => setPicker(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  p2p: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    padding: space.md,
  },
  p2pIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
