// One-time flags on this device (tips seen). Stored with the token's store; web uses flags.web.ts.
import * as SecureStore from 'expo-secure-store';

const key = (name: string) => `playling.flag.${name}`;
export const getFlag = async (name: string) => (await SecureStore.getItemAsync(key(name)).catch(() => null)) === '1';
export const setFlag = (name: string) => SecureStore.setItemAsync(key(name), '1').catch(() => undefined);
/** A small saved value on this device (settings). */
export const getValue = (name: string) => SecureStore.getItemAsync(key(name)).catch(() => null);
export const setValue = (name: string, v: string) => SecureStore.setItemAsync(key(name), v).catch(() => undefined);
