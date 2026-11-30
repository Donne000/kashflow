import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { ALL_COUNTRIES } from '../lib/all-countries';
import { Country, countryFromDial, stripDial } from '../lib/countries';
import { colors, space, type } from '../theme';
import { CountryPicker, PickerItem } from './CountryPicker';
import { Field } from './ui';

/**
 * Numéro de téléphone avec pays.
 * - On peut toucher le drapeau pour choisir le pays.
 * - Si on tape ou colle un numéro international (« +229… », « 00 33… »), le pays se met tout seul.
 * - `countries` limite les pays possibles (ex. pays où le Mobile Money existe) ; `lockCountry` fige le pays.
 */
export function PhoneField({
  label,
  value,
  onChangeText,
  country,
  onChangeCountry,
  countries,
  lockCountry,
  error,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  country: Country;
  onChangeCountry?: (c: Country) => void;
  countries?: string[];
  lockCountry?: boolean;
  error?: string | null;
  placeholder?: string;
}) {
  const [picker, setPicker] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const items = useMemo<PickerItem[]>(
    () => ALL_COUNTRIES.filter((c) => !countries || countries.includes(c.code)),
    [countries],
  );

  const change = (v: string) => {
    setHint(null);
    const detected = countryFromDial(v);
    if (detected && detected.code !== country.code) {
      if (lockCountry || (countries && !countries.includes(detected.code))) {
        setHint(`Les numéros ${detected.dial} (${detected.name}) ne sont pas acceptés ici.`);
      } else {
        onChangeCountry?.(detected);
        onChangeText(stripDial(v, detected.dial));
        return;
      }
    }
    if (detected && detected.code === country.code) {
      onChangeText(stripDial(v, detected.dial));
      return;
    }
    onChangeText(v);
  };

  return (
    <>
      <Field
        label={label}
        value={value}
        onChangeText={change}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder={placeholder ?? (country.code === 'BJ' ? '01 67 34 30 57' : country.code === 'FR' ? '6 12 34 56 21' : 'Votre numéro')}
        error={error ?? hint}
        left={
          <Pressable
            onPress={() => !lockCountry && setPicker(true)}
            disabled={lockCountry}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: space.xs }}
            accessibilityRole="button"
            accessibilityLabel={`Pays : ${country.name}. Changer`}
          >
            <Text style={type.body}>
              {country.flag} {country.dial}
            </Text>
            {!lockCountry ? <Ionicons name="chevron-down" size={14} color={colors.muted} /> : null}
          </Pressable>
        }
      />
      <CountryPicker
        visible={picker}
        title="Indicatif du pays"
        items={items}
        selected={country.code}
        onSelect={(c) => onChangeCountry?.(c as Country)}
        onClose={() => setPicker(false)}
      />
    </>
  );
}
