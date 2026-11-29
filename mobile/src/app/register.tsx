import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, ErrorBanner, Field, Header, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { RESIDENCE_COUNTRIES, ResidenceCountry, toE164 } from '../lib/countries';
import { colors, radius, space, type } from '../theme';

function passwordStrength(p: string): 0 | 1 | 2 | 3 {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[A-Za-z]/.test(p) && /\d/.test(p)) s++;
  if (p.length >= 12 || /[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(s, 3) as 0 | 1 | 2 | 3;
}
const STRENGTH = [
  { label: '', color: colors.border },
  { label: 'Mot de passe faible', color: colors.error },
  { label: 'Mot de passe moyen', color: colors.warning },
  { label: 'Mot de passe fort', color: colors.success },
];

/** 18 — Inscription */
export default function Register() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState<ResidenceCountry>(RESIDENCE_COUNTRIES[0]);
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [picker, setPicker] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = passwordStrength(password);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const phoneDigits = phone.replace(/\D/g, '');
  const valid = useMemo(
    () =>
      firstName.trim() &&
      lastName.trim() &&
      emailOk &&
      phoneDigits.length >= 8 &&
      strength >= 2 &&
      accepted,
    [firstName, lastName, emailOk, phoneDigits, strength, accepted],
  );

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const e164 = toE164(phone, country.dial);
      const res = await AuthApi.register({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: e164,
        country: country.code,
        password,
      });
      router.push({
        pathname: '/verify-phone',
        params: { userId: res.userId, phone: res.phoneMasked },
      });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={
        <>
          <Button title="Créer mon compte" onPress={submit} loading={loading} disabled={!valid} />
          <Pressable onPress={() => router.replace('/login')} style={{ alignSelf: 'center' }}>
            <Text style={styles.footerText}>
              Déjà un compte ? <Text style={styles.footerLink}>Se connecter</Text>
            </Text>
          </Pressable>
        </>
      }
    >
      <Header title="Créer un compte" />
      <ErrorBanner message={error} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Field
          label="Prénom"
          value={firstName}
          onChangeText={setFirstName}
          autoComplete="given-name"
          textContentType="givenName"
          containerStyle={{ flex: 1 }}
        />
        <Field
          label="Nom"
          value={lastName}
          onChangeText={setLastName}
          autoComplete="family-name"
          textContentType="familyName"
          containerStyle={{ flex: 1 }}
        />
      </View>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        error={email.length > 3 && !emailOk ? 'Adresse email invalide' : null}
      />
      <Field
        label="Téléphone"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder={country.code === 'BJ' ? '01 46 97 25 65' : country.code === 'FR' ? '6 12 34 56 21' : 'Votre numéro'}
        left={
          <Text style={type.body}>
            {country.flag} {country.dial}
          </Text>
        }
      />
      <View style={{ gap: 6 }}>
        <Text style={styles.label}>Pays de résidence</Text>
        <Pressable style={styles.select} onPress={() => setPicker(true)} accessibilityRole="button">
          <Text style={[type.body, { flex: 1, color: colors.text }]}>
            {country.flag}  {country.name}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <Field
          label="Mot de passe"
          value={password}
          onChangeText={setPassword}
          secureToggle
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {password.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {[1, 2, 3].map((k) => (
                <View
                  key={k}
                  style={{
                    flex: 1,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: k <= strength ? STRENGTH[strength].color : colors.border,
                  }}
                />
              ))}
            </View>
            <Text style={[type.caption, { color: STRENGTH[strength].color }]}>
              {STRENGTH[strength].label}
              {strength < 2 ? ' · 8 caractères min., lettres et chiffres' : ''}
            </Text>
          </>
        ) : null}
      </View>
      <Pressable
        style={styles.checkRow}
        onPress={() => setAccepted((a) => !a)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
      >
        <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
          {accepted ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
        </View>
        <Text style={[type.bodySmall, { flex: 1, color: colors.text }]}>
          J'accepte les conditions d'utilisation{'\n'}
          <Text style={{ fontWeight: '700' }}>et la politique de confidentialité.</Text>
        </Text>
      </Pressable>

      <Modal visible={picker} animationType="slide" onRequestClose={() => setPicker(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, padding: space.xl }}>
          <Header title="Pays de résidence" onBack={() => setPicker(false)} />
          <Field
            label="Rechercher"
            value={search}
            onChangeText={setSearch}
            placeholder="Pays ou indicatif (ex. Bénin, +229)"
            containerStyle={{ marginTop: space.md }}
          />
          <FlatList
            data={
              search.trim()
                ? RESIDENCE_COUNTRIES.filter(
                    (c, i, all) =>
                      all.findIndex((x) => x.code === c.code) === i &&
                      (c.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(
                        search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
                      ) ||
                        c.dial.includes(search.trim().replace(/^00/, '+'))),
                  )
                : RESIDENCE_COUNTRIES
            }
            initialNumToRender={30}
            keyExtractor={(c, i) => `${c.region}-${c.code}-${i}`}
            contentContainerStyle={{ gap: space.sm, paddingTop: space.lg }}
            renderItem={({ item, index }) => (
              <View style={{ gap: space.sm }}>
                {!search.trim() && (index === 0 || RESIDENCE_COUNTRIES[index - 1].region !== item.region) ? (
                  <Text style={[type.caption, { color: colors.muted, marginTop: index ? space.md : 0 }]}>
                    {item.region.toUpperCase()}
                  </Text>
                ) : null}
              <Pressable
                style={[styles.select, item.code === country.code && { borderColor: colors.primary }]}
                onPress={() => {
                  setCountry(item);
                  setSearch('');
                  setPicker(false);
                }}
              >
                <Text style={[type.body, { flex: 1, color: colors.text }]}>
                  {item.flag}  {item.name}
                </Text>
                <Text style={[type.bodySmall, { color: colors.muted }]}>{item.dial}</Text>
              </Pressable>
              </View>
            )}
          />
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { ...type.label, color: colors.text },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  checkRow: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  footerText: { ...type.bodySmall, color: colors.muted },
  footerLink: { color: colors.primary, fontWeight: '600' },
});
