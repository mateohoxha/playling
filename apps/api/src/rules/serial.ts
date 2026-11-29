// Creature codes like KITO-7F3A. See docs/growth-rules.md section 3.
import { createHash } from 'node:crypto';

const CONSONANTS = 'BDFGHKLMNPRSTVZ';
const VOWELS = 'AEIOU';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SYLLABLES = [...CONSONANTS].flatMap((c) => [...VOWELS].map((v) => c + v)); // 75

// Two-syllable words we never print. Short on purpose; extend as needed.
const BLOCKLIST = new Set(['FAGO', 'NIGA', 'NIGE', 'RAPE', 'PENI', 'KIKE', 'SUKA', 'PUTA', 'POOP', 'HOMO', 'DAMN', 'ZIPA']);

/** The code for a seed; `attempt` > 0 rehashes after a collision or a blocked word. */
export function creatureCode(seed: bigint, attempt = 0): string {
  const h = createHash('sha256').update(`code:${seed}:${attempt}`).digest();
  const word = SYLLABLES[h.readUInt16BE(0) % 75] + SYLLABLES[h.readUInt16BE(2) % 75];
  const bits = h.readUInt32BE(4);
  const tail = [15, 10, 5, 0].map((s) => CROCKFORD[(bits >>> s) & 31]).join('');
  return `${word}-${tail}`;
}

export const isBlocked = (code: string) => BLOCKLIST.has(code.slice(0, 4));

export const formatHatchNumber = (n: number) => `#${String(n).padStart(6, '0')}`;
