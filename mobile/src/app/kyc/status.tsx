import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { KeyValue, Panel } from '../../components/kit';
import { Button, IconBadge, Screen } from '../../components/ui';
import { KycApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { colors, space, type } from '../../theme';

/** 27 — En cours · 28 — Validée · 29 — Refusée */
export default function KycStatus() {
  const { reloadUser } = useAuth();
  const [state, setState] = useState<Awaited<ReturnType<typeof KycApi.status>> | null>(null);

  const load = useCallback(() => KycApi.status().then(setState).catch(() => undefined), []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  // Rafraîchissement automatique pendant l'examen du dossier
  useEffect(() => {
    if (state?.status !== 'PENDING') {
      if (state) reloadUser().catch(() => undefined);
      return;
    }
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [state, load, reloadUser]);

  if (!state) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} style={{ marginTop: 120 }} />
      </Screen>
    );
  }

  if (state.status === 'VERIFIED') {
    return (
      <Screen footer={<Button title="Faire mon premier envoi" onPress={() => router.replace('/(tabs)/send')} />}>
        <View style={{ marginTop: 80, gap: space.md }}>
          <IconBadge name="checkmark" color={colors.success} halo={colors.successSoft} size={110} />
          <Text style={[type.h2, styles.center, { marginTop: space.md }]}>Identité vérifiée !</Text>
          <Text style={[type.body, styles.center, { color: colors.muted }]}>
            Votre compte est actif. Vous pouvez{'\n'}envoyer jusqu'à 2 000 € par transfert.
          </Text>
        </View>
        <Panel>
          <KeyValue label="Limite par transfert" value="2 000 €" />
          <KeyValue label="Limite sur 30 jours" value="10 000 €" />
        </Panel>
      </Screen>
    );
  }

  if (state.status === 'REJECTED') {
    return (
      <Screen
        footer={
          <Button title="Soumettre un nouveau dossier" onPress={() => router.replace('/kyc')} />
        }
      >
        <View style={{ marginTop: 80, gap: space.md }}>
          <IconBadge name="close" color={colors.error} halo={colors.errorSoft} size={110} />
          <Text style={[type.h2, styles.center, { marginTop: space.md }]}>Vérification impossible</Text>
          <Text style={[type.body, styles.center, { color: colors.muted }]}>Nous n'avons pas pu valider votre dossier.</Text>
        </View>
        {state.lastSubmission?.rejectReason ? (
          <View style={styles.reason}>
            <Ionicons name="alert-circle" size={18} color={colors.error} />
            <Text style={[type.bodySmall, { color: colors.error, flex: 1 }]}>{state.lastSubmission.rejectReason}</Text>
          </View>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title="Retour à l'accueil" variant="secondary" onPress={() => router.replace('/(tabs)/home')} />}>
      <View style={{ marginTop: 80, gap: space.md }}>
        <IconBadge name="time-outline" color={colors.accent} halo={colors.warningSoft} size={110} />
        <Text style={[type.h2, styles.center, { marginTop: space.md }]}>Vérification en cours</Text>
        <Text style={[type.body, styles.center, { color: colors.muted }]}>
          Nous vérifions vos documents.{'\n'}Vous serez notifié dès que votre dossier sera examiné (en général sous 24 h).
        </Text>
      </View>
      <Panel style={{ gap: space.md }}>
        {['Informations reçues', 'Documents reçus'].map((l) => (
          <View key={l} style={styles.row}>
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <Text style={[type.body, { color: colors.text }]}>{l}</Text>
          </View>
        ))}
        <View style={styles.row}>
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent }} />
          <Text style={[type.label, { color: colors.text }]}>Analyse en cours…</Text>
        </View>
      </Panel>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  reason: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: colors.errorSoft },
});
