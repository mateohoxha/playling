// Web has no secure store; localStorage is fine for the development web build.
const KEY = 'playling.token';
export const loadToken = async () => globalThis.localStorage?.getItem(KEY) ?? null;
export const saveToken = async (t: string) => globalThis.localStorage?.setItem(KEY, t);
export const clearToken = async () => globalThis.localStorage?.removeItem(KEY);
