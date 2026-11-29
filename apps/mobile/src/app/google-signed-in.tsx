// Where Google sign-in returns. On web this page runs in the pop-up and hands the result back.
import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { PixelText } from '../ui/components';

const result = WebBrowser.maybeCompleteAuthSession();

export default function GoogleSignedIn() {
  if (result.type === 'success') return <PixelText style={{ padding: 24 }}>Signed in. You can close this window.</PixelText>;
  return <Redirect href="/" />;
}
