import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';

export const TEST_ACCOUNT_EMAIL = 'account-testing@drawodds.invalid';
export const ACCOUNT_NUMBER_SESSION_PREFIX = 'drawodds-test.';
const SESSION_MS = 12 * 60 * 60 * 1000;

export const sessionCookie = {
 name: (process.env.NODE_ENV === 'production' ? '__Secure-' : '') + 'authjs.session-token',
 options: {httpOnly:true, secure:process.env.NODE_ENV === 'production', sameSite:'lax' as const, path:'/'},
};

export function testAccountConfig(value = process.env.DRAWODDS_ACCOUNT_NUMBER_SIGN_IN, now = Date.now()) {
 const parts = value?.split(',');
 if (!parts || parts.length!==2) return null;
 const [digest, rawExpiry] = parts;
 const expires = Date.parse(rawExpiry);
 return /^[0-9a-f]{64}$/.test(digest) && Number.isFinite(expires) && expires > now
  ? {digest, expires, prefix:ACCOUNT_NUMBER_SESSION_PREFIX+digest.slice(0,24)+'.'} : null;
}

export function validatesAccountNumber(raw: unknown, config: NonNullable<ReturnType<typeof testAccountConfig>>) {
 if (typeof raw !== 'string' || raw.length > 59 || !/^[0-9 -]+$/.test(raw)) return false;
 const digits = raw.replace(/[ -]/g,'');
 if (!/^\d{39}$/.test(digits)) return false;
 const actual = createHash('sha256').update(digits).digest();
 return timingSafeEqual(actual, Buffer.from(config.digest,'hex'));
}

export function newTestAccountSession(config: NonNullable<ReturnType<typeof testAccountConfig>>, now=Date.now()) {
 return {sessionToken:config.prefix + randomBytes(32).toString('base64url'),
  expires:new Date(Math.min(config.expires,now+SESSION_MS))};
}

export function signInDestination(value: unknown): string {
 if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') ||
  value.length>4000 || /[\\\x00-\x1f\x7f]/.test(value)) return '/account';
 const url = new URL(value,'https://drawodds.local');
 return url.origin==='https://drawodds.local' && !url.pathname.startsWith('//') ? url.pathname+url.search+url.hash : '/account';
}
