import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureImage } from '../../components/ImageCapture';
import { Button } from '../../components/ui';
import { useKyc } from '../../lib/kyc';
import { colors, radius, space, type } from '../../theme';

const LABEL = { PASSPORT: 'passeport', ID_CARD: "carte d'identité", RESIDENCE_PERMIT: 'titre de séjour' } as const;

/** 25 — Photo du document (recto, puis verso si nécessaire) */
export default function KycPhoto() {
  const { draft, set } = useKyc();
  const needsBack = draft.docType !== 'PASSPORT';
  const side: 'front' | 'back' = !draft.frontImage || !needsBack ? 'front' : 'back';
  const current = side === 'front' ? draft.frontImage : draft.backImage;
  const [error, setError] = useState<string | null>(null);

  const take = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      const img = await captureImage({ source });
      if (img) set(side === 'front' ? { frontImage: img } : { backImage: img });
    } catch (e: any) {
      setError(e.message);
    }
  };

  const done = draft.frontImage && (!needsBack || draft.backImage);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </Pressable>
        <Text style={[type.h3, { color: '#FFFFFF' }]}>
          {draft.docType === 'PASSPORT' ? 'Photo du passeport' : side === 'front' ? 'Recto du document' : 'Verso du document'}
        </Text>
        <View style={{ width: 22 }} />
      </View>
      <Text style={[type.body, { color: colors.onPrimaryMuted, textAlign: 'center', marginTop: space.lg }]}>
        {draft.docType === 'PASSPORT' ? 'Placez la page photo dans le cadre' : `Photographiez le ${side === 'front' ? 'recto' : 'verso'} de votre ${LABEL[draft.docType]}`}
      </Text>
      <View style={styles.frame}>
        {current ? (
          <Image source={{ uri: current }} style={{ width: '100%', height: '100%', borderRadius: radius.md }} resizeMode="cover" />
        ) : (
          <Ionicons name="card-outline" size={64} color={colors.primary2} />
        )}
      </View>
      {current ? (
        <View style={styles.ok}>
          <Text style={[type.label, { color: colors.success }]}>✓ Photo enregistrée</Text>
        </View>
      ) : (
        <Text style={[type.bodySmall, { color: colors.onPrimaryMuted, textAlign: 'center' }]}>Bon cadrage, bonne lumière, sans reflet.</Text>
      )}
      {error ? <Text style={[type.bodySmall, { color: '#FFB4B4', textAlign: 'center', marginTop: space.sm }]}>{error}</Text> : null}
      <View style={{ marginTop: 'auto', padding: space.xl, gap: space.md }}>
        {done ? (
          <Button title="Continuer" variant="accent" onPress={() => router.push('/kyc/selfie')} />
        ) : (
          <View style={styles.actions}>
            <Pressable onPress={() => take('library')} hitSlop={8}>
              <Text style={[type.label, { color: '#FFFFFF' }]}>Importer</Text>
            </Pressable>
            <Pressable onPress={() => take('camera')} style={styles.shutter} accessibilityLabel="Prendre la photo">
              <View style={styles.shutterInner} />
            </Pressable>
            <View style={{ width: 60 }} />
          </View>
        )}
        {current ? (
          <Button
            title="Reprendre la photo"
            variant="outlineLight"
            onPress={() => set(side === 'front' ? { frontImage: null } : { backImage: null })}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xl, height: 44 },
  frame: {
    marginTop: space.xl,
    marginHorizontal: space.xl,
    aspectRatio: 1.5,
    borderRadius: radius.lg,
    borderWidth: 3,
    borderColor: colors.accent,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: space.lg,
  },
  ok: {
    alignSelf: 'center',
    backgroundColor: 'rgba(31,157,85,0.18)',
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
});
