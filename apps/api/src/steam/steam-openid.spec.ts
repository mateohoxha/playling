import { SteamOpenId, STEAM_OPENID } from './steam-openid.js';

const RETURN_TO = 'http://localhost:3000/steam/link/callback?state=abc';
const ID = 'https://steamcommunity.com/openid/id/76561197960287930';
const answer = (over: Record<string, string> = {}) => ({
  'openid.ns': 'http://specs.openid.net/auth/2.0',
  'openid.mode': 'id_res',
  'openid.op_endpoint': STEAM_OPENID,
  'openid.claimed_id': ID,
  'openid.identity': ID,
  'openid.return_to': RETURN_TO,
  'openid.response_nonce': '2026-11-29T00:00:00Zabc',
  'openid.assoc_handle': '1234567890',
  'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
  'openid.sig': 'sig=',
  ...over,
});

describe('SteamOpenId.verify', () => {
  const openid = new SteamOpenId();
  afterEach(() => vi.unstubAllGlobals());

  it('returns the SteamID when Steam confirms the signature', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(openid.verify(answer(), RETURN_TO)).resolves.toBe('76561197960287930');
    const sent = new URLSearchParams(fetchMock.mock.calls[0][1].body);
    expect(sent.get('openid.mode')).toBe('check_authentication');
    expect(sent.get('openid.sig')).toBe('sig=');
  });

  it('rejects when Steam says the signature is invalid', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('is_valid:false\n')));
    await expect(openid.verify(answer(), RETURN_TO)).resolves.toBeNull();
  });

  it('rejects answers meant for another return address, endpoint or identity, without asking Steam', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(openid.verify(answer({ 'openid.return_to': 'https://evil.example/cb' }), RETURN_TO)).resolves.toBeNull();
    await expect(openid.verify(answer({ 'openid.op_endpoint': 'https://evil.example/openid' }), RETURN_TO)).resolves.toBeNull();
    await expect(openid.verify(answer({ 'openid.claimed_id': 'https://evil.example/id/1', 'openid.identity': 'https://evil.example/id/1' }), RETURN_TO)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
