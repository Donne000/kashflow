import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Avatar, ErrorBanner, Header, Screen } from '../components/ui';
import { Beneficiary, MoneyApi } from '../lib/api';
import { avatarColor, beneficiarySubtitle, FLAGS, initials } from '../lib/format';
import { useSend } from '../lib/send';
import { colors, space, type } from '../theme';

/** 31 — Bénéficiaires */
export default function Beneficiaries() {
  const send = useSend();
  const [list, setList] = useState<Beneficiary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(() => MoneyApi.beneficiaries().then(setList).catch((e) => setError(e.message)), []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const sendTo = async (b: Beneficiary) => {
    const cs = await MoneyApi.corridors();
    send.set({ corridor: cs.find((c) => c.country === b.country) ?? null, beneficiary: b, transfer: null });
    router.push('/send/amount');
  };

  return (
    <Screen>
      <Header title="Bénéficiaires" />
      <ErrorBanner message={error} />
      {!list && !error ? <ActivityIndicator color={colors.primary} /> : null}
      {list && list.length === 0 ? (
        <Text style={[type.body, { color: colors.muted }]}>
          Aucun bénéficiaire. Ils s'ajoutent lors de votre premier envoi.
        </Text>
      ) : null}
      {list?.map((b) => (
        <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={44} />
          <Pressable style={{ flex: 1 }} onPress={() => sendTo(b)}>
            <Text style={[type.h3, { color: colors.text, fontSize: 15 }]}>
              {b.firstName} {b.lastName} {FLAGS[b.country]} {b.favorite ? '★' : ''}
            </Text>
            <Text style={[type.bodySmall, { color: colors.muted }]}>{beneficiarySubtitle(b)}</Text>
          </Pressable>
          {confirmId === b.id ? (
            <Pressable
              onPress={() =>
                MoneyApi.deleteBeneficiary(b.id)
                  .then(load)
                  .catch((e) => setError(e.message))
                  .finally(() => setConfirmId(null))
              }
              hitSlop={8}
            >
              <Text style={[type.label, { color: colors.error }]}>Supprimer ?</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setConfirmId(b.id)} hitSlop={8} accessibilityLabel="Supprimer">
              <Ionicons name="trash-outline" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>
      ))}
    </Screen>
  );
}
