// "Sign in through Steam" (OpenID 2.0). Proves which Steam account the player owns. No API key needed.
import { Injectable } from '@nestjs/common';

export const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const CLAIMED_ID = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

@Injectable()
export class SteamOpenId {
  /** The Steam sign-in page, which sends the player back to returnTo. */
  authUrl(returnTo: string, realm: string): string {
    const q = new URLSearchParams({
      'openid.ns': 'http://specs.openid.net/auth/2.0',
      'openid.mode': 'checkid_setup',
      'openid.return_to': returnTo,
      'openid.realm': realm,
      'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
      'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
    });
    return `${STEAM_OPENID}?${q}`;
  }

  /**
   * Checks Steam's answer and returns the 64-bit SteamID, or null if it doesn't hold up.
   * Steam itself confirms the signature (check_authentication), so a forged answer fails.
   */
  async verify(params: Record<string, string>, expectedReturnTo: string): Promise<string | null> {
    if (params['openid.mode'] !== 'id_res') return null;
    if (params['openid.op_endpoint'] !== STEAM_OPENID) return null;
    if (params['openid.return_to'] !== expectedReturnTo) return null;
    const match = CLAIMED_ID.exec(params['openid.claimed_id'] ?? '');
    if (!match || params['openid.identity'] !== params['openid.claimed_id']) return null;

    const body = new URLSearchParams({ ...params, 'openid.mode': 'check_authentication' });
    const res = await fetch(STEAM_OPENID, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    return /^is_valid\s*:\s*true$/m.test(text) ? match[1] : null;
  }
}
