// Web has no secure store; localStorage is fine for the development web build.
const key = (name: string) => `playling.flag.${name}`;
export const getFlag = async (name: string) => globalThis.localStorage?.getItem(key(name)) === '1';
export const setFlag = async (name: string) => globalThis.localStorage?.setItem(key(name), '1');
/** A small saved value on this device (settings). */
export const getValue = async (name: string) => globalThis.localStorage?.getItem(key(name)) ?? null;
export const setValue = async (name: string, v: string) => globalThis.localStorage?.setItem(key(name), v);
