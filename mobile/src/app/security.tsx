import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import { Button, ErrorBanner, Field, Header, Screen } from '../components/ui';
import { ExtraApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, radius, space, type } from '../theme';

type Session = { id: string; lastActive: string; current: boolean };

/** 48 — Paramètres et sécurité */
export default function Security() {
  const { getRefreshToken, signOut } = useAuth();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const load = useCallback(() => {
    ExtraApi.sessions(getRefreshToken())
      .then(setSessions)
      .catch((e) => setError(e.message));
  }, [getRefreshToken]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const open = (s: 'password' | 'delete') => {
    setCurrent('');
    setNext('');
    setSheetError(null);
    setSheet(s);
  };

  const savePassword = async () => {
    setBusy(true);
    setSheetError(null);
    try {
      await ExtraApi.changePassword(current, next);
      setSheet(null);
      setInfo('Mot de passe modifié ✅');
    } catch (e: any) {
      setSheetError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    setSheetError(null);
    try {
      await ExtraApi.deleteAccount(current);
      setSheet(null);
      await signOut();
      router.replace('/welcome');
    } catch (e: any) {
      setSheetError(e.message);
      setBusy(false);
    }
  };

  const revokeOthers = async () => {
    const rt = getRefreshToken();
    if (!rt) return;
    try {
      const r = await ExtraApi.revokeOthers(rt);
      setInfo(r.revoked ? `${r.revoked} autre(s) appareil(s) déconnecté(s) ✅` : 'Aucun autre appareil connecté.');
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const others = sessions?.filter((s) => !s.current) ?? [];

  return (
    <Screen>
      <Header title="Paramètres et sécurité" />
      {info ? (
        <View style={styles.info}>
          <Text style={[type.bodySmall, { color: colors.success }]}>{info}</Text>
        </View>
      ) : null}
      <ErrorBanner message={error} />

      <Text style={[type.caption, { color: colors.muted }]}>CONNEXION</Text>
      <View style={styles.list}>
        <Row icon="key-outline" label="Changer le mot de passe" onPress={() => open('password')} />
        <Row icon="keypad-outline" label="Changer le code PIN" onPress={() => router.push('/change-pin')} last />
      </View>

      <Text style={[type.caption, { color: colors.muted }]}>APPAREILS CONNECTÉS</Text>
      <View style={styles.list}>
        {(sessions ?? []).map((s, i) => (
          <View key={s.id} style={[styles.row, i < (sessions?.length ?? 0) - 1 && styles.sep]}>
            <View style={styles.rowIcon}>
              <Ionicons name="phone-portrait-outline" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { color: colors.text }]}>{s.current ? 'Cet appareil' : 'Autre appareil'}</Text>
              <Text style={[type.bodySmall, { color: colors.muted }]}>
                Actif le {new Date(s.lastActive).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
            {s.current ? <Text style={[type.caption, { color: colors.success }]}>EN COURS</Text> : null}
          </View>
        ))}
        {sessions && sessions.length === 0 ? (
          <Text style={[type.bodySmall, { color: colors.muted, padding: space.lg }]}>Aucune session.</Text>
        ) : null}
      </View>
      {others.length ? <Button title="Déconnecter les autres appareils" variant="secondary" onPress={revokeOthers} /> : null}

      <Text style={[type.caption, { color: colors.muted }]}>CONSEILS</Text>
      <View style={[styles.list, { padding: space.lg, gap: space.sm }]}>
        <Text style={[type.bodySmall, { color: colors.text }]}>• Ne communiquez jamais votre code PIN ni vos codes de vérification, même au support.</Text>
        <Text style={[type.bodySmall, { color: colors.text }]}>• KASHFLOW ne vous demandera jamais de mot de passe par téléphone ou WhatsApp.</Text>
        <Text style={[type.bodySmall, { color: colors.text }]}>• En cas de perte de votre téléphone, déconnectez-le depuis un autre appareil.</Text>
      </View>

      <Pressable style={styles.delete} onPress={() => open('delete')}>
        <Ionicons name="trash-outline" size={18} color={colors.error} />
        <Text style={[type.label, { color: colors.error }]}>Supprimer mon compte</Text>
      </Pressable>

      <Sheet visible={sheet === 'password'} onClose={() => setSheet(null)} title="Changer le mot de passe">
        <Field label="Mot de passe actuel" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
        <Field
          label="Nouveau mot de passe"
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoCapitalize="none"
          error={next && !/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(next) ? '8 caractères minimum, avec des lettres et des chiffres' : null}
        />
        <ErrorBanner message={sheetError} />
        <Button title="Enregistrer" onPress={savePassword} loading={busy} disabled={!current || !/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(next)} />
      </Sheet>

      <Sheet visible={sheet === 'delete'} onClose={() => setSheet(null)} title="Supprimer mon compte ?">
        <Text style={[type.bodySmall, { color: colors.muted }]}>
          Vos informations personnelles seront effacées et vous ne pourrez plus vous connecter. Retirez d'abord le solde de votre wallet.
          L'historique des transactions est conservé de façon anonyme (obligation légale).
        </Text>
        <Field label="Confirmez avec votre mot de passe" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
        <ErrorBanner message={sheetError} />
        <Button title="Supprimer définitivement" variant="danger" onPress={deleteAccount} loading={busy} disabled={!current} />
        <Button title="Annuler" variant="secondary" onPress={() => setSheet(null)} />
      </Sheet>
    </Screen>
  );
}

function Row({ icon, label, onPress, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.row, !last && styles.sep]}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={[type.body, { color: colors.text, flex: 1 }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  sep: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  info: { backgroundColor: colors.successSoft, borderRadius: radius.md, padding: space.md },
  delete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.md },
});
