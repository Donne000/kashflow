import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureImage } from '../../components/ImageCapture';
import { Button } from '../../components/ui';
import { useKyc } from '../../lib/kyc';
import { colors, radius, space, type } from '../../theme';

const LABEL = { PASSPORT: 'passeport', ID_CARD: "carte d'identité", RESIDENCE_PERMIT: 'titre de séjour' } as const;

type Side = 'front' | 'back';

/** 25 — Photo du document : page photo pour un passeport, recto ET verso pour les autres pièces. */
export default function KycPhoto() {
  const { draft, set } = useKyc();
  const needsBack = draft.docType !== 'PASSPORT';
  const firstMissing: Side = !draft.frontImage || !needsBack ? 'front' : 'back';
  const [picked, setPicked] = useState<Side | null>(null);
  const side: Side = needsBack ? picked ?? firstMissing : 'front';
  const current = side === 'front' ? draft.frontImage : draft.backImage;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const take = async (source: 'camera' | 'library') => {
    setError(null);
    setBusy(true);
    try {
      const img = await captureImage({ source });
      if (img) {
        set(side === 'front' ? { frontImage: img } : { backImage: img });
        // Après le recto, on passe automatiquement au verso s'il manque.
        if (side === 'front' && needsBack && !draft.backImage) setPicked('back');
        else setPicked(null);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const done = !!draft.frontImage && (!needsBack || !!draft.backImage);
  const title = !needsBack ? 'Photo du passeport' : side === 'front' ? 'Recto du document' : 'Verso du document';
  const hint = !needsBack
    ? 'Placez la page avec votre photo dans le cadre'
    : `Photographiez le ${side === 'front' ? 'RECTO (face avec la photo)' : 'VERSO (dos)'} de votre ${LABEL[draft.docType]}`;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.head}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </Pressable>
        <Text style={[type.h3, { color: '#FFFFFF' }]}>{title}</Text>
        <View style={{ width: 22 }} />
      </View>

      {needsBack ? (
        <View style={styles.tabs}>
          {(['front', 'back'] as Side[]).map((s) => {
            const img = s === 'front' ? draft.frontImage : draft.backImage;
            const active = s === side;
            return (
              <Pressable key={s} onPress={() => setPicked(s)} style={[styles.tab, active && styles.tabActive]}>
                <Ionicons name={img ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={img ? colors.success : '#FFFFFF'} />
                <Text style={[type.label, { color: '#FFFFFF' }]}>{s === 'front' ? '1. Recto' : '2. Verso'}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text style={[type.body, { color: colors.onPrimaryMuted, textAlign: 'center', marginTop: space.lg, paddingHorizontal: space.xl }]}>{hint}</Text>
      <View style={styles.frame}>
        {busy ? (
          <ActivityIndicator color={colors.accent} />
        ) : current ? (
          <Image source={{ uri: current }} style={{ width: '100%', height: '100%', borderRadius: radius.md }} resizeMode="cover" />
        ) : (
          <Ionicons name={side === 'back' ? 'card' : 'card-outline'} size={64} color={colors.primary2} />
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
        {current ? (
          <>
            {done ? (
              <Button title="Continuer" variant="accent" onPress={() => router.push('/kyc/selfie')} />
            ) : (
              <Button title="Photographier le verso" variant="accent" onPress={() => setPicked('back')} />
            )}
            <Button
              title={needsBack ? `Reprendre le ${side === 'front' ? 'recto' : 'verso'}` : 'Reprendre la photo'}
              variant="outlineLight"
              onPress={() => set(side === 'front' ? { frontImage: null } : { backImage: null })}
            />
          </>
        ) : (
          <View style={styles.actions}>
            <Pressable onPress={() => take('library')} hitSlop={8} disabled={busy}>
              <Text style={[type.label, { color: '#FFFFFF' }]}>Importer</Text>
            </Pressable>
            <Pressable onPress={() => take('camera')} style={styles.shutter} disabled={busy} accessibilityLabel="Prendre la photo">
              <View style={styles.shutterInner} />
            </Pressable>
            <View style={{ width: 60 }} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.text },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.xl, height: 44 },
  tabs: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.xl, marginTop: space.md },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  tabActive: { borderColor: colors.accent, backgroundColor: 'rgba(245,184,65,0.15)' },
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
