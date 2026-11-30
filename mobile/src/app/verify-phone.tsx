import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { OtpInput } from '../components/OtpInput';
import { Button, ErrorBanner, Header, IconBadge, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, space, type } from '../theme';

const RESEND_DELAY = 60;

/** 19 — Vérification du téléphone */
export default function VerifyPhone() {
  const { userId, phone } = useLocalSearchParams<{ userId: string; phone: string }>();
  const { signIn } = useAuth();
  const [code, setCode] = useState('');
  const [masked, setMasked] = useState(phone ?? '');
  const byEmail = masked.includes('@');
  const [seconds, setSeconds] = useState(RESEND_DELAY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);

  const verify = async (value = code) => {
    if (value.length !== 6 || loading) return;
    setError(null);
    setLoading(true);
    try {
      const session = await AuthApi.verifyPhone(userId!, value);
      await signIn(session);
      router.replace(session.user.hasPin ? '/(tabs)/home' : '/create-pin');
    } catch (e: any) {
      setError(e.message);
      setCode('');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      const r = await AuthApi.resendOtp(userId!);
      setMasked(r.phoneMasked);
      setSeconds(RESEND_DELAY);
      setInfo('Un nouveau code vous a été envoyé.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <Screen footer={<Button title="Vérifier" onPress={() => verify()} loading={loading} disabled={code.length !== 6} />}>
      <Header title="Vérification" />
      <View style={{ marginTop: space.xl, gap: space.md }}>
        <IconBadge name={byEmail ? 'mail-outline' : 'phone-portrait-outline'} />
        <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.md }]}>
          {byEmail ? 'Vérifiez votre e-mail' : 'Vérifiez votre numéro'}
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
          Saisissez le code à 6 chiffres envoyé{'\n'}
          {byEmail ? `à ${masked}` : `au ${masked}`}
          {byEmail ? '\nPensez à regarder dans les spams / courriers indésirables.' : ''}
        </Text>
      </View>
      <OtpInput
        value={code}
        error={!!error}
        onChange={(v) => {
          setCode(v);
          if (v.length === 6) verify(v);
        }}
      />
      <ErrorBanner message={error} />
      {info && !error ? (
        <Text style={[type.bodySmall, { textAlign: 'center', color: colors.success }]}>{info}</Text>
      ) : null}
      <View style={{ alignItems: 'center', gap: space.sm }}>
        {seconds > 0 ? (
          <Text style={[type.bodySmall, { color: colors.muted }]}>
            Renvoyer le code dans {Math.floor(seconds / 60)}:{(seconds % 60).toString().padStart(2, '0')}
          </Text>
        ) : (
          <Pressable onPress={resend} hitSlop={8}>
            <Text style={[type.label, { color: colors.primary }]}>Renvoyer le code</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.replace('/register')} hitSlop={8}>
          <Text style={[type.label, { color: colors.primary }]}>{byEmail ? "Modifier l'e-mail" : 'Modifier le numéro'}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
