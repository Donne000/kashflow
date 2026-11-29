import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { PinDots, PinPad } from '../components/PinPad';
import { ErrorBanner, IconBadge, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, space, type } from '../theme';

const LEN = 4;

/** Création du code PIN (utilisé pour confirmer chaque transfert — écran 11). */
export default function CreatePin() {
  const { reloadUser } = useAuth();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (pin.length !== LEN || saving) return;
    if (!first) {
      setFirst(pin);
      setPin('');
      return;
    }
    if (pin !== first) {
      setError('Les deux codes ne correspondent pas. Recommencez.');
      setFirst(null);
      setPin('');
      return;
    }
    setSaving(true);
    AuthApi.setPin(pin)
      .then(async () => {
        await reloadUser().catch(() => undefined);
        router.replace('/(tabs)/home');
      })
      .catch((e) => {
        setError(e.message);
        setFirst(null);
        setPin('');
      })
      .finally(() => setSaving(false));
  }, [pin, first, saving, reloadUser]);

  return (
    <Screen scroll={false}>
      <View style={{ marginTop: space.xxl, gap: space.md }}>
        <IconBadge name="keypad-outline" size={84} />
        <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.sm }]}>
          {first ? 'Confirmez votre code' : 'Créez votre code PIN'}
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
          Il vous sera demandé pour valider{'\n'}chaque transfert.
        </Text>
      </View>
      <View style={{ marginVertical: space.xl }}>
        <PinDots length={LEN} filled={pin.length} error={!!error && pin.length === 0 && !first} />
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
