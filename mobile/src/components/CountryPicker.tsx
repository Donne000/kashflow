import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space, type, webColumn, fonts } from '../theme';
import { Field, Header } from './ui';

export type PickerItem = { code: string; name: string; flag: string; dial?: string; region?: string; subtitle?: string };

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Liste de pays plein écran avec recherche par nom ou par indicatif (« Bénin », « +229 », « 00229 »). */
export function CountryPicker({
  visible,
  title,
  items,
  selected,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  items: PickerItem[];
  selected?: string;
  onSelect: (item: PickerItem) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const q = search.trim();
  const data = useMemo(() => {
    if (!q) return items;
    const dial = q.replace(/^00/, '+');
    const seen = new Set<string>();
    return items.filter((c) => {
      if (seen.has(c.code)) return false;
      const ok = norm(c.name).includes(norm(q)) || (!!c.dial && dial.startsWith('+') && c.dial.startsWith(dial));
      if (ok) seen.add(c.code);
      return ok;
    });
  }, [items, q]);

  const close = () => {
    setSearch('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType={Platform.OS === 'web' ? 'none' : 'slide'} onRequestClose={close}>
      <SafeAreaView style={[{ flex: 1, backgroundColor: colors.background, padding: space.xl }, webColumn]}>
        <Header title={title} onBack={close} />
        <Field
          label="Rechercher"
          value={search}
          onChangeText={setSearch}
          placeholder="Pays ou indicatif (ex. Bénin, +229)"
          containerStyle={{ marginTop: space.md }}
          autoCorrect={false}
        />
        <FlatList
          data={data}
          initialNumToRender={30}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(c, i) => `${c.region ?? ''}-${c.code}-${i}`}
          contentContainerStyle={{ gap: space.sm, paddingTop: space.lg, paddingBottom: space.xl }}
          renderItem={({ item, index }) => (
            <View style={{ gap: space.sm }}>
              {!q && item.region && (index === 0 || data[index - 1].region !== item.region) ? (
                <Text style={[type.caption, { color: colors.muted, marginTop: index ? space.md : 0 }]}>{item.region.toUpperCase()}</Text>
              ) : null}
              <Pressable
                style={[styles.row, item.code === selected && { borderColor: colors.primary, borderWidth: 1.5 }]}
                onPress={() => {
                  onSelect(item);
                  close();
                }}
                accessibilityRole="button"
              >
                <Text style={{ fontSize: 22, fontFamily: fonts.regular }}>{item.flag}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { color: colors.text }]}>{item.name}</Text>
                  {item.subtitle ? <Text style={[type.bodySmall, { color: colors.muted }]}>{item.subtitle}</Text> : null}
                </View>
                {item.dial ? <Text style={[type.bodySmall, { color: colors.muted }]}>{item.dial}</Text> : null}
              </Pressable>
            </View>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 54,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
