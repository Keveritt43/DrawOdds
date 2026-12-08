import { emailSignIn } from '@/app/actions';
import { signInDestination, testAccountConfig } from '@/lib/accountNumberSignIn';
import { accountNumberSignIn } from './accountNumberAction';

export const metadata = { title: 'Sign In' };

export default async function Login({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; next?: string }> }) {
  const sp = await searchParams;
  const next = signInDestination(sp.next);
  const accountNumbersEnabled = !!testAccountConfig();
  return (
    <main className="wrap" style={{ maxWidth: 440, margin: '48px auto' }}>
      <div className="card">
        <h1>Sign in</h1>
        {accountNumbersEnabled && <form action={accountNumberSignIn} style={{marginBottom:24}}>
          <h2>Sign in with an account number</h2>
          <label className="small" htmlFor="account-number">Account number</label>
          <input id="account-number" name="accountNumber" type="password" inputMode="numeric" autoComplete="off"
            required maxLength={59} style={{width:'100%',marginTop:4}}/>
          <div style={{marginTop:12}}><button className="btn primary" type="submit">Sign in</button></div>
        </form>}
        {sp.sent ? (
          <p>Check your email for a sign-in link. It expires in 24 hours.</p>
        ) : (
          <form action={emailSignIn}>
            {accountNumbersEnabled&&<h2>Sign in by email</h2>}
            <p className="muted small">No password. We email you a one-time link. Your account stores your residency and your favorite hunts and units.</p>
            <input type="hidden" name="next" value={next} />
            <input type="email" name="email" required placeholder="you@example.com" autoComplete="email" aria-label="Email" />
            <div style={{ marginTop: 12 }}><button className="btn primary" type="submit">Email me a link</button></div>
          </form>
        )}
        {sp.error && <p className="small" role="alert" style={{ color: 'var(--bad)' }}>{sp.error==='account-number'?'That account number could not be used. Check the digits and try again.':'Email sign-in failed. Try again.'}</p>}
      </div>
    </main>
  );
}
