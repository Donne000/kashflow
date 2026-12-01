import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorBanner, Header } from '../components/ui';
import { ExtraApi, SupportMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, radius, space, type } from '../theme';

const QUICK = ['Mon dépôt n’apparaît pas', 'Mon transfert est en attente', 'Je veux retirer mon solde', 'Problème de vérification d’identité'];

/** 50 — Chat support : les réponses arrivent depuis le tableau de bord admin. */
export default function Support() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);

  const load = useCallback(() => {
    ExtraApi.supportMessages()
      .then((m) => {
        setMessages(m);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);

  const send = async (body: string) => {
    const b = body.trim();
    if (!b || sending) return;
    setSending(true);
    try {
      const m = await ExtraApi.sendSupport(b);
      setMessages((cur) => [...(cur ?? []), m]);
      setText('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  const welcome: SupportMessage = {
    id: 'welcome',
    fromAdmin: true,
    body: `Bonjour ${user?.firstName ?? ''} 👋 Comment pouvons-nous vous aider ? Notre équipe vous répond ici, en général dans la journée.`,
    createdAt: new Date().toISOString(),
  };
  const all = [welcome, ...(messages ?? [])];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.xl }}>
          <Header title="Support KASHFLOW" />
          <View style={styles.status}>
            <View style={styles.dot} />
            <Text style={[type.bodySmall, { color: colors.muted }]}>Équipe KASHFLOW · réponse en général dans la journée</Text>
          </View>
        </View>
        <ScrollView
          ref={scroll as any}
          contentContainerStyle={{ padding: space.xl, gap: space.sm }}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {all.map((m) => (
            <View key={m.id} style={[styles.bubble, m.fromAdmin ? styles.them : styles.me]}>
              <Text style={[type.body, { color: m.fromAdmin ? colors.text : '#FFFFFF' }]}>{m.body}</Text>
              <Text style={[type.bodySmall, { fontSize: 10, color: m.fromAdmin ? colors.muted : 'rgba(255,255,255,0.7)', alignSelf: 'flex-end' }]}>
                {new Date(m.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          ))}
          {messages && messages.length === 0 ? (
            <View style={styles.quick}>
              {QUICK.map((q) => (
                <Pressable key={q} style={styles.chip} onPress={() => send(q)}>
                  <Text style={[type.label, { color: colors.primary }]}>{q}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <ErrorBanner message={error} />
        </ScrollView>
        <View style={styles.inputBar}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Écrivez votre message…"
            placeholderTextColor={colors.muted}
            style={[type.body, styles.input]}
            multiline
            maxLength={1000}
          />
          <Pressable
            style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}
            onPress={() => send(text)}
            disabled={!text.trim() || sending}
            accessibilityLabel="Envoyer"
          >
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -space.sm },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  bubble: { maxWidth: '82%', padding: space.md, borderRadius: radius.lg, gap: 4 },
  them: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  me: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  quick: { gap: space.sm, marginTop: space.sm },
  chip: { alignSelf: 'flex-start', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    padding: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, maxHeight: 120, minHeight: 44, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.background, color: colors.text },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
