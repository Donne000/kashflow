import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureImage } from '../../components/ImageCapture';
import { Button } from '../../components/ui';
import { KycApi } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { toIsoDate, useKyc } from '../../lib/kyc';
import { colors, space, type } from '../../theme';

/** 26 — Selfie (Étape 3 sur 3), puis envoi du dossier */
export default function KycSelfie() {
  const { draft, set } = useKyc();
  const { reloadUser } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const take = async () => {
    setError(null);
    try {
      const img = await captureImage({ source: 'camera', front: true });
      if (img) set({ selfieImage: img });
    } catch (e: any) {
      setError(e.message);
    }
  };

  const submit = async () => {
    setError(null);
    if (!draft.frontImage || (draft.docType !== 'PASSPORT' && !draft.backImage)) {
      setError("Il manque la photo du recto ou du verso de votre pièce. Revenez à l'étape précédente.");
      return;
    }
    setSending(true);
    try {
      await KycApi.submit({
        legalLastName: draft.legalLastName.trim(),
        firstNames: draft.firstNames.trim(),
        birthDate: toIsoDate(draft.birthDate)!,
        nationality: draft.nationality.trim(),
        address: draft.address.trim(),
        postalCode: draft.postalCode.trim() || undefined,
        city: draft.city.trim(),
        docType: draft.docType,
        frontImage: draft.frontImage!,
        backImage: draft.backImage ?? undefined,
        selfieImage: draft.selfieImage!,
      });
      await reloadUser().catch(() => undefined);
      router.replace('/kyc/status');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </Pressable>
        <Text style={[type.h3, { color: '#FFFFFF' }]}>Selfie</Text>
        <View style={{ width: 22 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: space.xl, marginTop: space.sm }}>
        {[1, 2, 3].map((k) => (
          <View key={k} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.accent }} />
        ))}
      </View>
      <Text style={[type.bodySmall, { color: colors.onPrimaryMuted, paddingHorizontal: space.xl, marginTop: 6 }]}>Étape 3 sur 3</Text>
      <View style={styles.oval}>
        {draft.selfieImage ? (
          <Image source={{ uri: draft.selfieImage }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <Ionicons name="person" size={110} color={colors.primary2} />
        )}
      </View>
      <Text style={[type.body, { color: colors.onPrimaryMuted, textAlign: 'center', paddingHorizontal: space.xl }]}>
        Placez votre visage dans l'ovale{'\n'}et regardez l'objectif.
      </Text>
      {error ? <Text style={[type.bodySmall, { color: '#FFB4B4', textAlign: 'center', marginTop: space.sm, paddingHorizontal: space.xl }]}>{error}</Text> : null}
      <View style={{ marginTop: 'auto', padding: space.xl, gap: space.md, alignItems: 'center' }}>
        {draft.selfieImage ? (
          <>
            <Button title="Envoyer pour vérification" variant="accent" loading={sending} onPress={submit} style={{ alignSelf: 'stretch' }} />
            <Button title="Reprendre" variant="outlineLight" onPress={() => set({ selfieImage: null })} style={{ alignSelf: 'stretch' }} />
          </>
        ) : (
          <Pressable onPress={take} style={styles.shutter} accessibilityLabel="Prendre le selfie">
            <View style={styles.shutterInner} />
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xl, height: 44 },
  oval: {
    alignSelf: 'center',
    width: 220,
    height: 290,
    borderRadius: 145,
    borderWidth: 3,
    borderColor: colors.accent,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginVertical: space.xl,
  },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
});
