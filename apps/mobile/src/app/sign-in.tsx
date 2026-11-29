import * as Linking from 'expo-linking';
import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { API_URL, request } from '../lib/api';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText } from '../ui/components';
import { Egg } from '../ui/Egg';
import { colors, font } from '../ui/theme';

const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was cancelled.',
  unverified_email: 'Your Google account needs a verified email address.',
};

export default function SignIn() {
  const { token, signIn, signInWithGoogleCode } = useSession();
  const [google, setGoogle] = useState(false);
  useEffect(() => {
    request<{ google: boolean }>('/auth/providers').then((p) => setGoogle(p.google)).catch(() => undefined);
  }, []);
  const [mode, setMode] = useState<'sign-in' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (token) return <Redirect href="/" />;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password, mode);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // The API runs the Google flow and sends the browser back here with a one-time code.
  async function continueWithGoogle() {
    const returnTo = Linking.createURL('google-signed-in');
    setBusy(true);
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(`${API_URL}/auth/google/start?${new URLSearchParams({ returnTo })}`, returnTo);
      if (result.type !== 'success') return;
      const q = Linking.parse(result.url).queryParams ?? {};
      if (q.google === 'ok' && typeof q.code === 'string') await signInWithGoogleCode(q.code);
      else setError(GOOGLE_ERRORS[String(q.reason)] ?? 'Google sign-in failed. Try again.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
      <View style={styles.inner}>
        <PixelText bold style={styles.logo}>Playling</PixelText>
        <PixelText style={styles.tagline}>A tiny creature that grows from the games you play.</PixelText>
        <View style={{ alignItems: 'center', marginVertical: 8 }}>
          <Egg />
        </View>
        <Panel>
          {google ? (
            <>
              <GoldButton label="Continue with Google" onPress={continueWithGoogle} busy={busy} kind="plain" />
              <PixelText style={styles.or}>or use your email</PixelText>
            </>
          ) : null}
          <PixelText bold style={styles.title}>{mode === 'register' ? 'Create your account' : 'Welcome back'}</PixelText>
          <TextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            style={styles.input}
            placeholder={mode === 'register' ? 'Password (8+ characters)' : 'Password'}
            placeholderTextColor={colors.muted}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={submit}
          />
          {error ? <PixelText style={styles.error}>{error}</PixelText> : null}
          <GoldButton label={mode === 'register' ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} disabled={!email || !password} />
          <Pressable onPress={() => { setMode(mode === 'register' ? 'sign-in' : 'register'); setError(null); }} accessibilityRole="button">
            <PixelText style={styles.switch}>{mode === 'register' ? 'I already have an account' : 'Create a new account'}</PixelText>
          </Pressable>
        </Panel>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.night, justifyContent: 'center' },
  inner: { padding: 20, gap: 12, maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { fontSize: 40, color: colors.gold, textAlign: 'center' },
  tagline: { textAlign: 'center', color: colors.parchment },
  title: { fontSize: 20, color: colors.parchment },
  input: {
    backgroundColor: colors.parchment,
    borderWidth: 2,
    borderColor: colors.woodDark,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: font.regular,
    fontSize: 16,
    color: colors.woodDark,
  },
  error: { color: colors.cream, backgroundColor: colors.danger, padding: 8 },
  or: { textAlign: 'center', color: colors.muted },
  switch: { textAlign: 'center', color: colors.parchment, textDecorationLine: 'underline' },
});
