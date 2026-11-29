import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { SelectCard } from '../../components/kit';
import { Button, Header, Screen, StepBar } from '../../components/ui';
import type { KycDocType } from '../../lib/api';
import { colors, radius, space, type } from '../../theme';
import { useKyc } from '../../lib/kyc';

const DOCS: { id: KycDocType; title: string; sub: string }[] = [
  { id: 'PASSPORT', title: 'Passeport', sub: 'Toutes nationalités' },
  { id: 'ID_CARD', title: "Carte d'identité", sub: 'Recto et verso' },
  { id: 'RESIDENCE_PERMIT', title: 'Titre de séjour', sub: 'En cours de validité' },
];

/** 24 — Choix du document (Étape 2 sur 3) */
export default function KycDocument() {
  const { draft, set } = useKyc();
  return (
    <Screen footer={<Button title="Continuer" onPress={() => router.push('/kyc/photo')} />}>
      <Header title="Pièce d'identité" />
      <StepBar step={2} total={3} />
      <Text style={[type.h2, { color: colors.text }]}>Quel document ?</Text>
      <Text style={[type.body, { color: colors.muted, marginTop: -space.sm }]}>Le document doit être valide et lisible.</Text>
      <View style={{ gap: space.sm }}>
        {DOCS.map((d) => (
          <SelectCard
            key={d.id}
            selected={draft.docType === d.id}
            onPress={() => set({ docType: d.id, frontImage: null, backImage: null })}
            left={
              <View style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={d.id === 'PASSPORT' ? 'book-outline' : 'card-outline'} size={20} color={colors.primary} />
              </View>
            }
            title={d.title}
            subtitle={d.sub}
          />
        ))}
      </View>
    </Screen>
  );
}
