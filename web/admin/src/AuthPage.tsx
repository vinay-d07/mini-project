// Sign in / create account for officials: email + password.
// Supabase mode uses Supabase Auth (free); demo mode keeps accounts in this browser.
import { ListOrdered, MapPinned, Wrench } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { store } from '../../src/lib/store/index.ts'
import type { Official } from '../../src/lib/reports.ts'

const DEPARTMENTS = [
  'Road Infrastructure, GBA',
  'Ward Engineering Office',
  'Bengaluru Central City Corporation',
  'Bengaluru East City Corporation',
  'Bengaluru North City Corporation',
  'Bengaluru South City Corporation',
  'Bengaluru West City Corporation',
  'NHAI, Bengaluru',
  'Karnataka PWD',
]
const MIN_PASSWORD = 6 // Supabase's default minimum

type Mode = 'signin' | 'signup'
type FieldName = 'name' | 'department' | 'email' | 'password'

export default function AuthPage({ onSignedIn }: { onSignedIn: (o: Official) => void }) {
  const demo = store.kind === 'local'
  const [mode, setMode] = useState<Mode>('signin')
  const [values, setValues] = useState({ name: '', department: DEPARTMENTS[0], email: '', password: '' })
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const errors: Record<FieldName, string | null> = {
    name: mode === 'signup' && !values.name.trim() ? 'Enter your name and designation.' : null,
    department: mode === 'signup' && !values.department.trim() ? 'Enter your department.' : null,
    email: !values.email.trim()
      ? 'Enter your email.'
      : !/^\S+@\S+\.\S+$/.test(values.email.trim())
        ? 'Enter an email like name@example.com.'
        : null,
    password: !values.password
      ? 'Enter your password.'
      : mode === 'signup' && values.password.length < MIN_PASSWORD
        ? `Use at least ${MIN_PASSWORD} characters.`
        : null,
  }
  const shown = (f: FieldName) => (touched[f] ? errors[f] : null)
  const set = (f: FieldName, v: string) => setValues((x) => ({ ...x, [f]: v }))
  const blur = (f: FieldName) => setTouched((t) => ({ ...t, [f]: true }))

  function switchMode(m: Mode) {
    setMode(m)
    setTouched({})
    setError(null)
    setNotice(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const fields: FieldName[] = mode === 'signup' ? ['name', 'department', 'email', 'password'] : ['email', 'password']
    setTouched(Object.fromEntries(fields.map((f) => [f, true])))
    if (fields.some((f) => errors[f])) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (mode === 'signin') {
        onSignedIn(await store.signIn({ email: values.email, password: values.password }))
      } else {
        const res = await store.signUp(values)
        if (res.official) onSignedIn(res.official)
        else {
          setMode('signin')
          setValues((v) => ({ ...v, password: '' }))
          setTouched({})
          setNotice(`Account created. Open the confirmation link sent to ${values.email.trim()}, then sign in here.`)
        }
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth" aria-labelledby="auth-title">
      <ul className="feature-pills" aria-label="What the repair desk does">
        <li>
          <ListOrdered size={16} className="tone-orange" aria-hidden />
          Ranked work queue
        </li>
        <li>
          <Wrench size={16} className="tone-green" aria-hidden />
          Repair log with photos
        </li>
        <li>
          <MapPinned size={16} className="tone-violet" aria-hidden />
          Ward hotspots
        </li>
      </ul>
      <div className="auth-card">
        <div className="auth-head">
          <h1 id="auth-title">{mode === 'signin' ? 'Sign in to the repair desk' : 'Create your account'}</h1>
          <p className="muted">
            {mode === 'signin'
              ? 'For officials of GBA and its city corporations. Every update you log is shown on the public report.'
              : 'Use your work email. Your name and department are shown next to each update you log.'}
          </p>
        </div>

        <div className="segmented auth-switch" role="tablist" aria-label="Account">
          <button role="tab" aria-selected={mode === 'signin'} onClick={() => switchMode('signin')}>
            Sign in
          </button>
          <button role="tab" aria-selected={mode === 'signup'} onClick={() => switchMode('signup')}>
            Create account
          </button>
        </div>

        {demo && (
          <p className="banner info" role="note">
            Demo mode: accounts and reports are saved in this browser only. Connect Supabase to share them.
          </p>
        )}
        {notice && (
          <p className="banner ok" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode === 'signup' && (
            <>
              <Field id="auth-name" label="Name and designation" error={shown('name')}>
                <input
                  id="auth-name"
                  autoComplete="name"
                  value={values.name}
                  onChange={(e) => set('name', e.target.value)}
                  onBlur={() => blur('name')}
                  placeholder="e.g. R. Gowda, AEE"
                  aria-invalid={!!shown('name')}
                  aria-describedby={shown('name') ? 'auth-name-err' : undefined}
                />
              </Field>
              <Field id="auth-dept" label="Department" error={shown('department')}>
                <input
                  id="auth-dept"
                  list="auth-departments"
                  autoComplete="organization"
                  value={values.department}
                  onChange={(e) => set('department', e.target.value)}
                  onBlur={() => blur('department')}
                  aria-invalid={!!shown('department')}
                  aria-describedby={shown('department') ? 'auth-dept-err' : undefined}
                />
                <datalist id="auth-departments">
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </Field>
            </>
          )}
          <Field id="auth-email" label="Email" error={shown('email')}>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
              onBlur={() => blur('email')}
              aria-invalid={!!shown('email')}
              aria-describedby={shown('email') ? 'auth-email-err' : undefined}
            />
          </Field>
          <Field
            id="auth-password"
            label="Password"
            hint={mode === 'signup' ? `At least ${MIN_PASSWORD} characters.` : undefined}
            error={shown('password')}
          >
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={values.password}
              onChange={(e) => set('password', e.target.value)}
              onBlur={() => blur('password')}
              aria-invalid={!!shown('password')}
              aria-describedby={shown('password') ? 'auth-password-err' : mode === 'signup' ? 'auth-password-hint' : undefined}
            />
          </Field>
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? (mode === 'signin' ? 'Signing in…' : 'Creating account…') : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p className="muted small auth-foot">
          {mode === 'signin' ? (
            <>
              New here?{' '}
              <button className="link" onClick={() => switchMode('signup')}>
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button className="link" onClick={() => switchMode('signin')}>
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </main>
  )
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error: string | null; children: ReactNode }) {
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="field-error" id={`${id}-err`}>
          {error}
        </p>
      ) : (
        hint && (
          <p className="muted small" id={`${id}-hint`}>
            {hint}
          </p>
        )
      )}
    </div>
  )
}
