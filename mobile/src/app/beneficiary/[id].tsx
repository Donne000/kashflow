import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyValue, Panel, TransferRow } from '../../components/kit';
import { Sheet } from '../../components/Sheet';
import { Avatar, Button, ErrorBanner, Header, Screen } from '../../components/ui';
import { Beneficiary, MoneyApi, Transfer } from '../../lib/api';
import { avatarColor, eur, FLAGS, initials, OPERATOR_LABEL } from '../../lib/format';
import { useSend } from '../../lib/send';
import { colors, radius, space, type } from '../../theme';

type Detail = Beneficiary & { stats: { transfers: number; totalSent: number }; transfers: Transfer[] };

const METHOD = { MOBILE_MONEY: 'Mobile Money', BANK: 'Virement bancaire', CASH: 'Retrait en espèces' } as const;

/** 35 — Détail bénéficiaire · 36 — Supprimer bénéficiaire */
export default function BeneficiaryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = useSend();
  const [b, setB] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      MoneyApi.beneficiary(id)
        .then(setB)
        .catch((e) => setError(e.message));
    }, [id]),
  );

  const sendTo = async () => {
    if (!b) return;
    const cs = await MoneyApi.corridors().catch(() => []);
    send.set({ corridor: cs.find((c) => c.country === b.country) ?? null, beneficiary: b, transfer: null });
    router.push('/send/amount');
  };

  const remove = async () => {
    setBusy(true);
    try {
      await MoneyApi.deleteBeneficiary(id);
      setAskDelete(false);
      router.back();
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  if (!b) {
    return (
      <Screen>
        <Header title="Bénéficiaire" />
        <ErrorBanner message={error} />
        {!error ? <ActivityIndicator color={colors.primary} /> : null}
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title={`Envoyer à ${b.firstName}`} onPress={sendTo} />}>
      <Header title="Bénéficiaire" />
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={72} />
        <Text style={[type.h2, { color: colors.text }]}>
          {b.firstName} {b.lastName}
        </Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>
          {FLAGS[b.country]} {METHOD[b.method]}
          {b.favorite ? ' · ★ Favori' : ''}
        </Text>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={[type.h3, { color: colors.text }]}>{b.stats.transfers}</Text>
          <Text style={[type.bodySmall, { color: colors.muted }]}>envois</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[type.h3, { color: colors.text }]}>{eur(b.stats.totalSent)}</Text>
          <Text style={[type.bodySmall, { color: colors.muted }]}>envoyés au total</Text>
        </View>
      </View>

      <Panel>
        <KeyValue label="Mode de réception" value={METHOD[b.method]} />
        {b.method === 'BANK' ? (
          <>
            <KeyValue label="Banque" value={b.bankName ?? '—'} />
            <KeyValue label="IBAN / compte" value={b.accountNumber ?? '—'} />
          </>
        ) : (
          <>
            {b.operator ? <KeyValue label="Opérateur" value={OPERATOR_LABEL[b.operator] ?? b.operator} /> : null}
            <KeyValue label="Téléphone" value={b.phone ?? '—'} />
          </>
        )}
      </Panel>

      <Text style={[type.h3, { color: colors.text }]}>Historique</Text>
      {b.transfers.length === 0 ? (
        <Text style={[type.body, { color: colors.muted }]}>Aucun envoi pour l'instant.</Text>
      ) : (
        b.transfers.map((t) => (
          <TransferRow key={t.id} t={t} onPress={() => router.push({ pathname: '/transfer/[id]', params: { id: t.id } })} />
        ))
      )}

      <ErrorBanner message={error} />
      <Pressable style={styles.delete} onPress={() => setAskDelete(true)}>
        <Ionicons name="trash-outline" size={18} color={colors.error} />
        <Text style={[type.label, { color: colors.error }]}>Supprimer le bénéficiaire</Text>
      </Pressable>

      <Sheet visible={askDelete} onClose={() => setAskDelete(false)}>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={56} />
          <Text style={[type.h3, { color: colors.text }]}>Supprimer {b.firstName} ?</Text>
          <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
            Ce bénéficiaire disparaîtra de votre liste. Vos envois passés restent dans l'historique.
          </Text>
        </View>
        <Button title="Supprimer" variant="danger" onPress={remove} loading={busy} />
        <Button title="Annuler" variant="secondary" onPress={() => setAskDelete(false)} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: space.md },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  delete: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', padding: space.md },
});
