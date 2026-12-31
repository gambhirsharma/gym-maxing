import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, Barbell, Check, Copy, Database, DownloadSimple, Key, Robot, Ruler, ShieldCheck, SignOut, SlidersHorizontal, Trash, User } from '@phosphor-icons/react'
import { AuthForm } from './AuthForm'
import { BrandMark } from '../BrandMark'
import { backend, friendlyError } from './backend'
import {
  EMPTY_PROFILE, GOALS, LEVELS, SEXES, bmi, deleteProfile, fromDisplayHeight, fromDisplayWeight,
  loadProfile, saveProfile, toDisplayHeight, toDisplayWeight, type Profile, type Units,
} from './profile'
import { refreshSession, type SessionState, type SessionUser } from './useSession'
import { latestBodyWeight, normalizeBodyWeight, type BodyWeight } from '../log/bodyWeight'
import { WeightSpark } from '../log/WeightSpark'
import { HealthImport } from '../health/HealthImport'
import { HealthSync } from '../health/HealthSync'
import { writeHealthWeight } from '../health/nativeHealth'
import { deleteAllMealPhotos, keepPhotosEnabled, setKeepPhotos } from '../photos/store'
import { collectExport, download, exportFilename, setsToCsv } from '../log/export'
import { waitingChanges } from '../log/offline'
import type { WorkoutStore } from '../log/store'
import { todayISO } from '../plan'
import { createToken, listTokens, mcpEndpoint, revokeToken, type McpToken } from './mcpTokens'
import './account.css'

export const SECTIONS = [
  { id: 'profile', label: 'Profile', icon: User, hint: 'Name and home gym' },
  { id: 'body', label: 'Body', icon: Ruler, hint: 'Height, weight, age' },
  { id: 'training', label: 'Training', icon: Barbell, hint: 'Goal and schedule' },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal, hint: 'Units' },
  { id: 'assistants', label: 'AI assistants', icon: Robot, hint: 'Claude & MCP' },
  { id: 'data', label: 'Your data', icon: Database, hint: 'Export everything' },
  { id: 'security', label: 'Account & security', icon: ShieldCheck, hint: 'Password, sign out' },
] as const
export type SectionId = (typeof SECTIONS)[number]['id']

export const isSection = (s: string): s is SectionId => SECTIONS.some((x) => x.id === s)

type Props = {
  session: SessionState
  store: WorkoutStore | null
  section: SectionId
  onSection: (s: SectionId) => void
  onClose: () => void
  /** Tab layout: the page sits above the bottom menu instead of covering the plan. */
  embedded?: boolean
}

export function AccountPage({ session, store, section, onSection, onClose, embedded }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className={embedded ? 'account-page embedded' : 'account-page'} role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : true} aria-label="Account">
      <header className="account-topbar">
        {embedded ? <span className="topbar-spacer" /> : (
        <button className="back-btn" onClick={onClose} aria-label="Back">
          <ArrowLeft className="icon" size={18} aria-hidden /> Back
        </button>
        )}
        <div className="account-title">
          <BrandMark size={22} />
          <span>Account</span>
        </div>
        <span className="topbar-spacer" />
      </header>

      {session.status === 'loading' && <div className="account-center muted">Checking sign-in…</div>}
      {session.status === 'disabled' && (
        <div className="account-center">
          <div className="auth-card">
            <h2>Accounts unavailable</h2>
            <p className="muted">
              No backend is configured. Start the app with <code>aws amplifygen3 local run</code> to enable sign-in.
            </p>
          </div>
        </div>
      )}
      {session.status === 'signed-out' && (
        <div className="account-center">
          <AuthForm />
        </div>
      )}
      {session.status === 'signed-in' && session.user && (
        <SignedIn user={session.user} store={store} section={section} onSection={onSection} />
      )}
    </div>
  )
}

function SignedIn({ user, store, section, onSection }: {
  user: SessionUser
  store: WorkoutStore | null
  section: SectionId
  onSection: (s: SectionId) => void
}) {
  const [saved, setSaved] = useState<Profile | null>(null)
  const [draft, setDraft] = useState<Profile | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let alive = true
    loadProfile(user.id).then(({ profile, error }) => {
      if (!alive) return
      setLoadError(error)
      const p = profile ?? { ...EMPTY_PROFILE, display_name: user.name ?? null }
      setSaved(p)
      setDraft(p)
    })
    return () => {
      alive = false
    }
  }, [user.id, user.name])

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft])

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => {
    setSaveMsg(null)
    setDraft((d) => (d ? { ...d, [k]: v } : d))
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!draft) return
    setSaving(true)
    setSaveMsg(null)
    const error = await saveProfile(user.id, draft)
    // Keep the sign-in name in step with the display name (used by the header avatar).
    if (!error && draft.display_name && draft.display_name !== user.name) {
      await backend().auth.updateUser({ name: draft.display_name })
      await refreshSession()
    }
    if (!error && store && draft.weight_kg !== saved?.weight_kg) {
      const kg = normalizeBodyWeight(draft.weight_kg)
      if (kg != null) {
        await store.saveBodyWeight({ measured_on: todayISO(), weight_kg: kg })
        void writeHealthWeight(kg, todayISO())
      }
    }
    setSaving(false)
    if (error) setSaveMsg({ ok: false, text: error })
    else {
      setSaved(draft)
      setSaveMsg({ ok: true, text: 'Changes saved.' })
    }
  }

  const name = draft?.display_name || user.name || user.email?.split('@')[0] || 'Athlete'
  const completeness = draft ? profileCompleteness(draft) : 0

  return (
    <div className="account-body">
      <nav className="account-nav" aria-label="Account sections">
        <div className="nav-profile">
          <Avatar name={name} size="lg" />
          <div className="nav-profile-text">
            <b>{name}</b>
            <small className="muted">{user.email}</small>
          </div>
        </div>
        <div className="completeness" title="How much of your profile is filled in">
          <div className="completeness-label">
            <span>Profile</span>
            <span>{completeness}%</span>
          </div>
          <div className="meter"><i style={{ width: `${completeness}%` }} /></div>
        </div>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button className={section === s.id ? 'active' : ''} aria-current={section === s.id ? 'page' : undefined} onClick={() => onSection(s.id)}>
                <s.icon className="icon nav-icon" size={18} weight={section === s.id ? 'fill' : 'bold'} aria-hidden />
                <span className="nav-text">
                  <b>{s.label}</b>
                  <small>{s.hint}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main className="account-content">
        {loadError && <p className="form-msg error" role="alert">{loadError}</p>}
        {!draft ? (
          <p className="muted">Loading your profile…</p>
        ) : section === 'assistants' ? (
          <AssistantsSection user={user} />
        ) : section === 'data' ? (
          <DataSection user={user} store={store} profile={saved} />
        ) : section === 'security' ? (
          <SecuritySection user={user} onProfileDeleted={() => {
            const fresh = { ...EMPTY_PROFILE, display_name: user.name ?? null }
            setSaved(fresh)
            setDraft(fresh)
          }} />
        ) : (
          <form onSubmit={save} className="section-form">
            {section === 'profile' && <ProfileSection user={user} draft={draft} set={set} name={name} />}
            {section === 'body' && <BodySection draft={draft} set={set} store={store} />}
            {section === 'training' && <TrainingSection draft={draft} set={set} />}
            {section === 'preferences' && <PreferencesSection draft={draft} set={set} />}

            <div className={`save-bar ${dirty || saveMsg ? 'show' : ''}`} aria-live="polite">
              {saveMsg ? (
                <span className={saveMsg.ok ? 'ok' : 'error'}>{saveMsg.text}</span>
              ) : (
                <span>You have unsaved changes</span>
              )}
              {dirty && (
                <div className="save-actions">
                  <button type="button" className="btn ghost" onClick={() => { setDraft(saved); setSaveMsg(null) }} disabled={saving}>
                    Discard
                  </button>
                  <button type="submit" className="btn primary" disabled={saving}>
                    {!saving && <Check className="icon" size={16} aria-hidden />}
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              )}
            </div>
          </form>
        )}
      </main>
    </div>
  )
}

type SectionProps = { draft: Profile; set: <K extends keyof Profile>(k: K, v: Profile[K]) => void }

function ProfileSection({ user, draft, set, name }: SectionProps & { user: SessionUser; name: string }) {
  const goal = GOALS.find(([v]) => v === draft.goal)?.[1]
  const level = LEVELS.find(([v]) => v === draft.experience)?.[1]
  const b = bmi(draft.height_cm, draft.weight_kg)
  return (
    <>
      <div className="profile-hero">
        <Avatar name={name} size="xl" />
        <div>
          <h2>{name}</h2>
          <p className="muted">{user.email}</p>
          <div className="hero-chips">
            {goal && <span className="tag">{goal}</span>}
            {level && <span className="tag">{level}</span>}
            {draft.training_days != null && <span className="tag">{draft.training_days}× / week</span>}
            {b && <span className="tag">BMI {b}</span>}
          </div>
        </div>
      </div>

      <Card title="Public profile" description="How you appear in GymMaxing.">
        <label className="field">
          <span>Display name</span>
          <input value={draft.display_name ?? ''} maxLength={60} onChange={(e) => set('display_name', text(e.target.value))} autoComplete="nickname" />
        </label>
        <label className="field">
          <span>Home gym</span>
          <input value={draft.home_gym ?? ''} maxLength={80} placeholder="Where do you usually train?" onChange={(e) => set('home_gym', text(e.target.value))} />
          <small className="muted">Used later to match exercises to the machines you have.</small>
        </label>
      </Card>
    </>
  )
}

function BodySection({ draft, set, store }: SectionProps & { store: WorkoutStore | null }) {
  const u = draft.units
  const b = bmi(draft.height_cm, draft.weight_kg)
  const thisYear = new Date().getFullYear()
  const age = draft.birth_year ? thisYear - draft.birth_year : null
  const hIn = u === 'imperial' ? toDisplayHeight(draft.height_cm, u) : null
  const [history, setHistory] = useState<BodyWeight[]>([])
  const [historyReady, setHistoryReady] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [editDay, setEditDay] = useState<string | null>(null)
  const [editWeight, setEditWeight] = useState('')
  const reloadHistory = () => {
    if (!store) return
    store.loadBodyWeights().then(({ rows, error }) => {
      setHistory(rows)
      setHistoryError(error)
      setHistoryReady(true)
    })
  }
  const saveEditedWeight = (measuredOn: string) => {
    if (!store) return
    const kg = normalizeBodyWeight(fromDisplayWeight(Number(editWeight.replace(',', '.')), u))
    if (kg == null) {
      setHistoryError('Enter a weight between 20 and 400 kg.')
      return
    }
    void store.saveBodyWeight({ measured_on: measuredOn, weight_kg: kg }).then((err) => {
      if (!err) void writeHealthWeight(kg, measuredOn)
      if (err) setHistoryError(err)
      else {
        setEditDay(null)
        reloadHistory()
      }
    })
  }
  useEffect(() => {
    if (!store) return
    let alive = true
    store.loadBodyWeights().then(({ rows, error }) => {
      if (!alive) return
      setHistory(rows)
      setHistoryError(error)
      setHistoryReady(true)
    })
    return () => {
      alive = false
    }
  }, [store, draft.weight_kg])
  return (
    <>
      <SectionHeader title="Body" description="Used for calorie and load estimates. Only you can see this." />
      <Card title="Measurements">
        <div className="grid-2">
          <UnitNumberField
            label={`Height (${u === 'metric' ? 'cm' : 'in'})`}
            value={draft.height_cm}
            units={u}
            toDisplay={toDisplayHeight}
            fromDisplay={fromDisplayHeight}
            min={u === 'metric' ? 50 : 20}
            max={u === 'metric' ? 260 : 102}
            onChange={(v) => set('height_cm', v)}
            hint={hIn ? `${Math.floor(hIn / 12)}′ ${Math.round(hIn % 12)}″` : undefined}
          />
          <UnitNumberField
            label={`Weight (${u === 'metric' ? 'kg' : 'lb'})`}
            value={draft.weight_kg}
            units={u}
            toDisplay={toDisplayWeight}
            fromDisplay={fromDisplayWeight}
            min={u === 'metric' ? 20 : 44}
            max={u === 'metric' ? 400 : 880}
            onChange={(v) => set('weight_kg', v)}
          />
        </div>
        {b && (
          <div className="stat-row">
            <div className="stat"><small>BMI</small><b>{b}</b><small className="muted">{bmiLabel(b)}</small></div>
            {age != null && <div className="stat"><small>Age</small><b>{age}</b><small className="muted">years</small></div>}
          </div>
        )}
      </Card>
      <Card title="Weight history" description="Dated weigh-ins, including the one asked for when a session ends.">
        <WeightSpark rows={history} />
        {!historyReady ? (
          <p className="muted">Loading weigh-ins…</p>
        ) : historyError && history.length === 0 ? (
          <p className="form-msg error" role="alert">{historyError}</p>
        ) : history.length === 0 ? (
          <p className="muted">No dated weigh-ins yet. End a workout, or save a weight above.</p>
        ) : (
          <ul className="weight-history">
            {history.slice(0, 12).map((row) => (
              <li key={row.measured_on}>
                <span>{row.measured_on}</span>
                {editDay === row.measured_on ? (
                  <div className="weight-edit">
                    <input
                      inputMode="decimal"
                      value={editWeight}
                      aria-label={`Weight on ${row.measured_on}`}
                      onChange={(e) => setEditWeight(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          saveEditedWeight(row.measured_on)
                        }
                      }}
                    />
                    <button type="button" className="pill" onClick={() => saveEditedWeight(row.measured_on)}>
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="linkish"
                    onClick={() => {
                      setEditDay(row.measured_on)
                      setEditWeight(String(toDisplayWeight(row.weight_kg, u)))
                    }}
                  >
                    {toDisplayWeight(row.weight_kg, u)} {u === 'metric' ? 'kg' : 'lb'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {latestBodyWeight(history) && (
          <small className="muted">Latest: {toDisplayWeight(latestBodyWeight(history)!.weight_kg, u)} {u === 'metric' ? 'kg' : 'lb'} on {latestBodyWeight(history)!.measured_on}.</small>
        )}
      </Card>
      <Card title="About you">
        <div className="grid-2">
          <label className="field">
            <span>Year of birth</span>
            <input
              type="number" inputMode="numeric" min={thisYear - 100} max={thisYear - 10} placeholder="e.g. 1995"
              value={draft.birth_year ?? ''} onChange={(e) => set('birth_year', num(e.target.value))}
            />
          </label>
          <label className="field">
            <span>Sex</span>
            <select value={draft.sex ?? ''} onChange={(e) => set('sex', text(e.target.value))}>
              <option value="">Not set</option>
              {SEXES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </Card>
    </>
  )
}

function TrainingSection({ draft, set }: SectionProps) {
  return (
    <>
      <SectionHeader title="Training" description="Tell us what you train for and how often." />
      <Card title="Main goal">
        <div className="choice-grid">
          {GOALS.map(([v, l]) => (
            <button type="button" key={v} className={`choice ${draft.goal === v ? 'active' : ''}`} aria-pressed={draft.goal === v} onClick={() => set('goal', draft.goal === v ? null : v)}>
              {l}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Experience">
        <div className="choice-grid three">
          {LEVELS.map(([v, l, d]) => (
            <button type="button" key={v} className={`choice ${draft.experience === v ? 'active' : ''}`} aria-pressed={draft.experience === v} onClick={() => set('experience', draft.experience === v ? null : v)}>
              <b>{l}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Schedule">
        <div className="field">
          <span>Training days per week</span>
          <div className="day-picker" role="radiogroup" aria-label="Training days per week">
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button type="button" key={n} role="radio" aria-checked={draft.training_days === n} className={draft.training_days === n ? 'active' : ''} onClick={() => set('training_days', draft.training_days === n ? null : n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          <span>Typical session length</span>
          <select value={draft.session_minutes ?? ''} onChange={(e) => set('session_minutes', num(e.target.value))}>
            <option value="">Not set</option>
            {[30, 45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </label>
      </Card>
    </>
  )
}

function PhotoPrivacyCard() {
  const [keep, setKeep] = useState(() => keepPhotosEnabled())
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <Card title="Photos" description="Meal and machine photos are analysed and not stored. Meal photos can be kept on this device if you turn that on.">
      <label className="check">
        <input
          type="checkbox"
          checked={keep}
          onChange={(e) => {
            const on = e.target.checked
            setKeepPhotos(on)
            setKeep(on)
            if (!on) void deleteAllMealPhotos().catch(() => undefined)
          }}
        />
        <span>Keep meal photos on this device</span>
      </label>
      <button
        type="button"
        className="btn ghost"
        onClick={() => void deleteAllMealPhotos().then(() => setMsg('Photos on this device were deleted.')).catch(() => setMsg('Photos on this device could not be deleted.'))}
      >
        Delete all my photos
      </button>
      {msg && <p className="form-msg ok" role="status">{msg}</p>}
    </Card>
  )
}

function PreferencesSection({ draft, set }: SectionProps) {
  const opts: [Units, string, string][] = [
    ['metric', 'Metric', 'kg · cm'],
    ['imperial', 'Imperial', 'lb · in'],
  ]
  return (
    <>
      <SectionHeader title="Preferences" description="How GymMaxing shows things to you." />
      <PhotoPrivacyCard />
      <Card title="Units" description="Your measurements are converted automatically.">
        <div className="choice-grid">
          {opts.map(([v, l, d]) => (
            <button type="button" key={v} className={`choice ${draft.units === v ? 'active' : ''}`} aria-pressed={draft.units === v} onClick={() => set('units', v)}>
              <b>{l}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
      </Card>
    </>
  )
}

function SecuritySection({ user, onProfileDeleted }: { user: SessionUser; onProfileDeleted: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (key: string, fn: () => Promise<string | null>, okText?: string) => {
    setBusy(key)
    setMsg(null)
    const err = await fn()
    setBusy(null)
    if (err) setMsg({ ok: false, text: err })
    else if (okText) setMsg({ ok: true, text: okText })
  }

  /** Changes not uploaded yet stay on this device, so say so before signing out. */
  const okToLeave = () => {
    const n = waitingChanges(user.id)
    return n === 0 || confirm(`${n} ${n === 1 ? 'change hasn’t' : 'changes haven’t'} uploaded yet. They stay on this device and upload when you sign in here again. Sign out?`)
  }

  const signOut = () =>
    okToLeave() && run('signout', async () => {
      const { error } = await backend().auth.signOut()
      if (!error) await refreshSession()
      return friendlyError(error)
    })

  const signOutEverywhere = () =>
    confirm('Sign out on every device, including this one?') && okToLeave() &&
    run('all', async () => {
      const { error } = await backend().auth.revokeSessions()
      await refreshSession()
      return friendlyError(error)
    })

  const removeProfile = () =>
    confirm('Delete your profile, body and training details? Your sign-in stays. This can’t be undone.') &&
    run('delete', async () => {
      const err = await deleteProfile(user.id)
      if (!err) {
        await deleteAllMealPhotos().catch(() => undefined)
        onProfileDeleted()
      }
      return err
    }, 'Your profile data was deleted.')

  return (
    <>
      <SectionHeader title="Account & security" description="Manage how you sign in." />
      <Card title="Sign-in">
        <div className="kv">
          <span className="muted">Email</span>
          <b>{user.email ?? '—'}</b>
        </div>
      </Card>

      <ChangePassword />

      <Card title="Sessions">
        <div className="row-actions">
          <div>
            <b>Sign out</b>
            <small className="muted">Sign out of GymMaxing on this device.</small>
          </div>
          <button type="button" className="btn ghost" onClick={signOut} disabled={busy !== null}>
            <SignOut className="icon" size={15} aria-hidden />
            {busy === 'signout' ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
        <div className="row-actions">
          <div>
            <b>Sign out everywhere</b>
            <small className="muted">Ends every session, on all your devices.</small>
          </div>
          <button type="button" className="btn ghost" onClick={signOutEverywhere} disabled={busy !== null}>
            {busy === 'all' ? 'Signing out…' : 'Sign out all'}
          </button>
        </div>
      </Card>

      <Card title="Danger zone" tone="danger">
        <div className="row-actions">
          <div>
            <b>Delete profile data</b>
            <small className="muted">Removes your profile, body and training details. To close your account completely, contact the app owner.</small>
          </div>
          <button type="button" className="btn danger" onClick={removeProfile} disabled={busy !== null}>
            <Trash className="icon" size={15} aria-hidden />
            {busy === 'delete' ? 'Deleting…' : 'Delete data'}
          </button>
        </div>
      </Card>

      {msg && <p className={`form-msg ${msg.ok ? 'ok' : 'error'}`} role="status">{msg.text}</p>}
    </>
  )
}

const dateTime = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="btn ghost"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? <Check className="icon" size={15} aria-hidden /> : <Copy className="icon" size={15} aria-hidden />}
      {done ? 'Copied' : label}
    </button>
  )
}

function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div className="snippet">
      <div className="snippet-head">
        <b>{title}</b>
        <CopyButton text={code} />
      </div>
      <pre><code>{code}</code></pre>
    </div>
  )
}

/** Personal MCP tokens, so Claude or any MCP client can log workouts and import routines. */
function AssistantsSection({ user }: { user: SessionUser }) {
  const [tokens, setTokens] = useState<McpToken[] | null>(null)
  const [label, setLabel] = useState('Claude')
  const [fresh, setFresh] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const endpoint = mcpEndpoint()

  const reload = async () => {
    const { tokens, error } = await listTokens(user.id)
    setTokens(tokens)
    setMsg(error)
  }
  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id])

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('create')
    const { token, error } = await createToken(user.id, label)
    setBusy(null)
    setMsg(error)
    if (token) {
      setFresh(token)
      await reload()
    }
  }

  const revoke = async (t: McpToken) => {
    if (!confirm(`Revoke "${t.label}"? Assistants using it lose access straight away.`)) return
    setBusy(t.id)
    const error = await revokeToken(user.id, t.id)
    setBusy(null)
    setMsg(error)
    await reload()
  }

  const shown = fresh ?? '<your token>'
  const claudeCode = `claude mcp add --transport http gymmaxing ${endpoint} \\\n  --header "Authorization: Bearer ${shown}"`
  const desktop = JSON.stringify(
    {
      mcpServers: {
        gymmaxing: {
          command: 'npx',
          args: ['-y', 'mcp-remote', endpoint, '--header', 'Authorization:${AUTH_HEADER}'],
          env: { AUTH_HEADER: `Bearer ${shown}` },
        },
      },
    },
    null,
    2,
  )

  return (
    <>
      <SectionHeader
        title="AI assistants"
        description="Connect Claude or any MCP client. Then just tell it what you did, or hand it your routine as a Markdown or text file, and it lands here as structured data."
      />

      <Card title="Create a token" description="Each assistant gets its own token. It can read and change your plan and workout log, nothing else.">
        <form className="token-form" onSubmit={create}>
          <label className="field">
            <span>Name</span>
            <input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Claude Desktop" />
          </label>
          <button type="submit" className="btn primary" disabled={busy !== null || !label.trim()}>
            <Key className="icon" size={15} aria-hidden />
            {busy === 'create' ? 'Creating…' : 'Create token'}
          </button>
        </form>

        {fresh && (
          <div className="fresh-token" role="status">
            <b>Copy your token now. It won’t be shown again.</b>
            <div className="token-row">
              <code>{fresh}</code>
              <CopyButton text={fresh} />
            </div>
          </div>
        )}
      </Card>

      <Card title="Connect" description={`Server URL: ${endpoint}`}>
        <Snippet title="Claude Code" code={claudeCode} />
        <Snippet title="Claude Desktop (claude_desktop_config.json)" code={desktop} />
        <p className="muted small-print">
          Other MCP clients: use the URL above with the header <code>Authorization: Bearer &lt;token&gt;</code> (Streamable HTTP).
        </p>
      </Card>

      <Card title="Try asking">
        <ul className="examples">
          <li>“Log today: chest press 3×10 at 40 kg, then butterfly 3×12 at 30.”</li>
          <li>“Here’s my routine (routine.md). Set it up as my weekly plan.”</li>
          <li>“Move tomorrow’s session to Saturday.”</li>
          <li>“What did I lift on lat pulldown last time, and what should I try next?”</li>
        </ul>
      </Card>

      <Card title="Your tokens">
        {tokens == null ? (
          <p className="muted">Loading…</p>
        ) : tokens.length === 0 ? (
          <p className="muted">No tokens yet.</p>
        ) : (
          tokens.map((t) => (
            <div className="row-actions" key={t.id}>
              <div>
                <b>{t.label}</b>
                <small className="muted">
                  <code>{t.token_prefix}…</code> · created {dateTime.format(new Date(t.created_at))} ·{' '}
                  {t.last_used_at ? `last used ${dateTime.format(new Date(t.last_used_at))}` : 'never used'}
                </small>
              </div>
              <button type="button" className="btn danger" onClick={() => revoke(t)} disabled={busy !== null}>
                <Trash className="icon" size={15} aria-hidden />
                {busy === t.id ? 'Revoking…' : 'Revoke'}
              </button>
            </div>
          ))
        )}
      </Card>

      {msg && <p className="form-msg error" role="alert">{msg}</p>}
    </>
  )
}

function DataSection({ user, store, profile }: { user: SessionUser; store: WorkoutStore | null; profile: Profile | null }) {
  const [busy, setBusy] = useState<'json' | 'csv' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (kind: 'json' | 'csv') => {
    if (!store) return
    setBusy(kind)
    setMsg(null)
    const { data, error } = await collectExport(store, {
      account: { id: user.id, email: user.email, name: user.name },
      profile,
    })
    setBusy(null)
    if (!data) return setMsg({ ok: false, text: error ?? 'Export failed.' })
    if (kind === 'json') download(exportFilename('json'), JSON.stringify(data, null, 2), 'application/json')
    else download(exportFilename('csv'), setsToCsv(data.workout_sets), 'text/csv')
    const n = data.workout_sets.length
    setMsg({ ok: true, text: `Exported ${n} logged ${n === 1 ? 'set' : 'sets'}.` })
  }

  return (
    <>
      <SectionHeader title="Your data" description="Download a copy of everything GymMaxing stores about you." />
      <Card title="Export">
        <div className="row-actions">
          <div>
            <b>Everything (JSON)</b>
            <small className="muted">Profile, weekly plan, date changes, logged sets, body-weight history and food log. Readable by other apps and AI assistants.</small>
          </div>
          <button type="button" className="btn ghost" onClick={() => run('json')} disabled={!store || busy !== null}>
            <DownloadSimple className="icon" size={15} aria-hidden />
            {busy === 'json' ? 'Preparing…' : 'JSON'}
          </button>
        </div>
        <div className="row-actions">
          <div>
            <b>Workout log (CSV)</b>
            <small className="muted">One row per set, for Excel, Numbers or Google Sheets.</small>
          </div>
          <button type="button" className="btn ghost" onClick={() => run('csv')} disabled={!store || busy !== null}>
            <DownloadSimple className="icon" size={15} aria-hidden />
            {busy === 'csv' ? 'Preparing…' : 'CSV'}
          </button>
        </div>
      </Card>
      {msg && <p className={`form-msg ${msg.ok ? 'ok' : 'error'}`} role="status">{msg.text}</p>}
      <Card title="Apple Health" description="On iPhone, import from Apple Health. On the website, upload the Health zip or export.xml. Weights are saved to your history. Heart rate, sleep and steps are previewed only.">
        <HealthSync
          onImport={(result) => {
            if (!store) return
            void (async () => {
              let saved = 0
              for (const row of result.weights) {
                const failed = await store.saveBodyWeight({ measured_on: row.date, weight_kg: row.kg })
                if (failed) {
                  setMsg({ ok: false, text: saved ? `Saved ${saved} weigh-in${saved === 1 ? '' : 's'}, then stopped: ${failed}` : failed })
                  return
                }
                saved++
              }
              const extra = result.restingHr.length + result.sleepHours.length + result.steps.length
              const weights = `Imported ${saved} weigh-in${saved === 1 ? '' : 's'} from Apple Health.`
              setMsg({
                ok: true,
                text: extra ? `${weights} Heart rate, sleep and steps were previewed and not saved.` : weights,
              })
            })()
          }}
        />
        <HealthImport
          onImport={(result) => {
            if (!store) return
            void (async () => {
              let saved = 0
              for (const row of result.weights) {
                const failed = await store.saveBodyWeight({ measured_on: row.date, weight_kg: row.kg })
                if (failed) {
                  setMsg({ ok: false, text: saved ? `Saved ${saved} weigh-in${saved === 1 ? '' : 's'}, then stopped: ${failed}` : failed })
                  return
                }
                saved++
              }
              const extra = result.restingHr.length + result.sleepHours.length + result.steps.length
              const weights = `Imported ${saved} weigh-in${saved === 1 ? '' : 's'}.`
              setMsg({
                ok: true,
                text: extra ? `${weights} Heart rate, sleep and steps were previewed and not saved.` : weights,
              })
            })()
          }}
        />
      </Card>
    </>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [others, setOthers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next !== confirmPw) return setMsg({ ok: false, text: 'The new passwords don’t match.' })
    if (next === current) return setMsg({ ok: false, text: 'Choose a password different from your current one.' })
    setBusy(true)
    setMsg(null)
    const { error } = await backend().auth.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: others })
    setBusy(false)
    if (error) {
      setMsg({ ok: false, text: error.code === 'INVALID_PASSWORD' || error.code === 'INVALID_EMAIL_OR_PASSWORD' ? 'Your current password is wrong.' : friendlyError(error)! })
    } else {
      setCurrent('')
      setNext('')
      setConfirmPw('')
      setMsg({ ok: true, text: 'Password changed.' })
    }
  }

  return (
    <Card title="Change password">
      <form className="stack" onSubmit={submit}>
        <label className="field">
          <span>Current password</span>
          <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>New password</span>
            <input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input type="password" required minLength={8} autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={others} onChange={(e) => setOthers(e.target.checked)} />
          Sign out of my other devices
        </label>
        {msg && <p className={`form-msg ${msg.ok ? 'ok' : 'error'}`} role="status">{msg.text}</p>}
        <div>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
        </div>
      </form>
    </Card>
  )
}

// ---------- Small building blocks ----------

export function Avatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'lg' | 'xl' }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'
  return <span className={`avatar ${size}`} aria-hidden>{initials}</span>
}

function SectionHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="section-header">
      <h2>{title}</h2>
      <p className="muted">{description}</p>
    </div>
  )
}

function Card({ title, description, tone, children }: { title: string; description?: string; tone?: 'danger'; children: ReactNode }) {
  return (
    <section className={`card ${tone ?? ''}`}>
      <div className="card-head">
        <h3>{title}</h3>
        {description && <p className="muted">{description}</p>}
      </div>
      <div className="card-body">{children}</div>
    </section>
  )
}

/** A number input shown in the user's units, stored metric. Keeps what the user typed while typing. */
function UnitNumberField(props: {
  label: string
  value: number | null
  units: Units
  toDisplay: (v: number | null, u: Units) => number | null
  fromDisplay: (v: number | null, u: Units) => number | null
  min: number
  max: number
  onChange: (metric: number | null) => void
  hint?: string
}) {
  const { label, value, units, toDisplay, fromDisplay, min, max, onChange, hint } = props
  const [textValue, setTextValue] = useState(() => toDisplay(value, units)?.toString() ?? '')
  useEffect(() => {
    // Re-sync only when the stored value no longer matches what's typed (units switched, discard).
    if (fromDisplay(num(textValue), units) !== value) setTextValue(toDisplay(value, units)?.toString() ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, units])
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number" inputMode="decimal" step={0.1} min={min} max={max} value={textValue}
        onChange={(e) => {
          setTextValue(e.target.value)
          onChange(fromDisplay(num(e.target.value), units))
        }}
      />
      {hint && <small className="muted">{hint}</small>}
    </label>
  )
}

const text = (v: string) => (v.trim() === '' ? null : v)
const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v))

function bmiLabel(b: number) {
  if (b < 18.5) return 'Underweight'
  if (b < 25) return 'Healthy range'
  if (b < 30) return 'Overweight'
  return 'Obese range'
}

function profileCompleteness(p: Profile) {
  const fields: (keyof Profile)[] = ['display_name', 'home_gym', 'goal', 'experience', 'training_days', 'session_minutes', 'sex', 'birth_year', 'height_cm', 'weight_kg']
  return Math.round((fields.filter((f) => p[f] != null && p[f] !== '').length / fields.length) * 100)
}
