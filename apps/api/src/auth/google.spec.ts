import { UnauthorizedException } from '@nestjs/common';
import { checkClaims, type GoogleClaims } from './google.js';

const NOW = Date.UTC(2026, 10, 29);
const claims = (over: Partial<GoogleClaims> = {}): GoogleClaims => ({
  iss: 'https://accounts.google.com', aud: 'web-client', sub: '123', email: 'Mateo@Example.com', email_verified: true,
  exp: NOW / 1000 + 600, ...over,
});

describe('Google ID token claims', () => {
  it('accepts a fresh token for our client and lower-cases the email', () => {
    expect(checkClaims(claims(), ['web-client'], NOW).email).toBe('mateo@example.com');
    expect(checkClaims(claims({ iss: 'accounts.google.com', email_verified: 'true' }), ['web-client'], NOW).sub).toBe('123');
  });
  it.each([
    ['another issuer', { iss: 'https://evil.example' }],
    ['another app', { aud: 'other-client' }],
    ['an expired token', { exp: NOW / 1000 - 3600 }],
    ['an unverified email', { email_verified: false }],
    ['no email', { email: undefined }],
  ])('rejects %s', (_label, over) => {
    expect(() => checkClaims(claims(over), ['web-client'], NOW)).toThrow(UnauthorizedException);
  });
});
