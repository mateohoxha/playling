import { Redirect } from 'expo-router';
import { useSession } from '../lib/session';
import { Home } from '../screens/Home';

export default function Index() {
  const { token } = useSession();
  if (!token) return <Redirect href="/sign-in" />;
  return <Home />;
}
