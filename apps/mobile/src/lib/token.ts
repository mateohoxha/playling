import * as SecureStore from 'expo-secure-store';

const KEY = 'playling.token';
export const loadToken = () => SecureStore.getItemAsync(KEY);
export const saveToken = (t: string) => SecureStore.setItemAsync(KEY, t);
export const clearToken = () => SecureStore.deleteItemAsync(KEY);
