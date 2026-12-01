import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { PinDots, PinPad } from '../components/PinPad';
import { Button, ErrorBanner, Header, IconBadge, Screen } from '../components/ui';
import { ExtraApi } from '../lib/api';
import { colors, space, type } from '../theme';

const LEN = 4;
const TITLES = {
  current: 'Entrez votre code PIN actuel',
  next: 'Choisissez un nouveau code',
  confirm: 'Confirmez le nouveau code',
} as const;

/** Changer le code PIN : ancien code, nouveau, confirmation. */
export default function ChangePin() {
  const [step, setStep] = useState<'current' | 'next' | 'confirm' | 'done'>('current');
  const [currentPin, setCurrentPin] = useState('');
  const [nextPin, setNextPin] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (pin.length !== LEN || saving) return;
    if (step === 'current') {
      setCurrentPin(pin);
      setPin('');
      setStep('next');
    } else if (step === 'next') {
      setNextPin(pin);
      setPin('');
      setStep('confirm');
    } else if (step === 'confirm') {
      if (pin !== nextPin) {
        setError('Les deux codes ne correspondent pas.');
        setPin('');
        setStep('next');
        return;
      }
      setSaving(true);
      ExtraApi.changePin(currentPin, pin)
        .then(() => setStep('done'))
        .catch((e) => {
          setError(e.message);
          setPin('');
          setStep('current');
        })
        .finally(() => setSaving(false));
    }
  }, [pin, step, saving, nextPin, currentPin]);

  if (step === 'done') {
    return (
      <Screen footer={<Button title="Terminé" onPress={() => router.back()} />}>
        <View style={{ alignItems: 'center', gap: space.md, marginTop: space.xxxl }}>
          <IconBadge name="checkmark" color={colors.success} halo={colors.successSoft} size={84} />
          <Text style={[type.h2, { color: colors.text }]}>Code PIN modifié</Text>
          <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>Utilisez votre nouveau code pour vos prochains envois.</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <Header title="Code PIN" />
      <View style={{ gap: space.md }}>
        <IconBadge name="keypad-outline" size={72} />
        <Text style={[type.h3, { textAlign: 'center', color: colors.text }]}>{TITLES[step]}</Text>
      </View>
      <View style={{ marginVertical: space.xl }}>
        <PinDots length={LEN} filled={pin.length} error={!!error && pin.length === 0} />
      </View>
      <ErrorBanner message={error} />
      <View style={{ marginTop: 'auto' }}>
        <PinPad
          onDigit={(d) => {
            setError(null);
            setPin((p) => (p.length < LEN ? p + d : p));
          }}
          onDelete={() => setPin((p) => p.slice(0, -1))}
        />
      </View>
    </Screen>
  );
}
