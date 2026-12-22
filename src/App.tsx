import { Suspense, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Canvas } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { ChevronDown, LogIn, Moon, Plus, RotateCcw, X } from 'lucide-react'
import { Body, type HoverInfo } from './Body'
import {
  EXERCISES,
  EXERCISE_BY_CODE,
  REGION_LABEL,
  computeActivation,
  type RegionId,
} from './muscles'
import { DAYS, DAY_LABEL, DEFAULT_PLAN, loadPlan, savePlan, todayId, type DayId } from './plan'
import { AccountPage, Avatar, isSection, type SectionId } from './account/AccountPage'
import { useSession } from './account/useSession'
import { BrandMark } from './BrandMark'

const GROUP_ORDER = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core']

/** True when the main input can hover (mouse/trackpad); false on phones and tablets. */
function useFinePointer() {
  const query = '(hover: hover) and (pointer: fine)'
  const [fine, setFine] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setFine(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return fine
}

const TOOLTIP_W = 280
const TOOLTIP_H = 120

export default function App() {
  const [plan, setPlan] = useState(loadPlan)
  const [day, setDay] = useState<DayId>(todayId)
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<HoverInfo>(null)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const finePointer = useFinePointer()
  const session = useSession()
  const account = useAccountRoute()

  useEffect(() => savePlan(plan), [plan])
  useEffect(() => setFocus(null), [day])

  const dayPlan = plan[day]
  const dayActivation = useMemo(() => computeActivation(dayPlan.exercises), [dayPlan.exercises])
  const shownActivation = useMemo(
    () => (focus ? computeActivation([focus]) : dayActivation),
    [focus, dayActivation],
  )

  const updateDay = (patch: Partial<typeof dayPlan>) =>
    setPlan((p) => ({ ...p, [day]: { ...p[day], ...patch } }))

  const setView = (side: 'front' | 'back') => {
    const c = controls.current
    if (!c) return
    c.object.position.set(0, 1.0, side === 'front' ? 2.9 : -2.9)
    c.target.set(0, 0.86, 0)
    c.update()
  }

  const primary = [...dayActivation].filter(([, a]) => a.level === 2).map(([r]) => r)
  const secondary = [...dayActivation].filter(([, a]) => a.level === 1).map(([r]) => r)

  const hoverAct = hover ? shownActivation.get(hover.region) : undefined
  const exName = (c: string) => `${c} ${EXERCISE_BY_CODE.get(c)?.name_en ?? ''}`

  return (
    <div className="app">
      <section className="viewer">
        <Canvas shadows dpr={[1, 2]} frameloop={account.section ? "never" : "always"} camera={{ position: [0, 1.0, 2.9], fov: 38 }} onPointerMissed={() => setHover(null)}>
          <color attach="background" args={['#141413']} />
          <hemisphereLight args={['#f3efe6', '#1c1c1a', 1.1]} />
          <directionalLight position={[2, 4, 3]} intensity={1.7} castShadow />
          <directionalLight position={[-2, 3, -3]} intensity={1.4} />
          <directionalLight position={[-3, 1, 1]} intensity={0.4} color="#f0d9c4" />
          <Suspense fallback={null}>
            <Body activation={shownActivation} hovered={hover?.region ?? null} onHover={setHover} />
          </Suspense>
          <ContactShadows position={[0, 0, 0]} opacity={0.5} scale={3} blur={2.5} far={1} />
          <OrbitControls
            ref={controls}
            target={[0, 0.86, 0]}
            enablePan={false}
            minDistance={0.6}
            maxDistance={5}
            minPolarAngle={0.2}
            maxPolarAngle={Math.PI / 1.8}
          />
        </Canvas>

        <div className="view-buttons">
          <button onClick={() => setView('front')}>Front</button>
          <button onClick={() => setView('back')}>Back</button>
        </div>

        <div className="legend">
          <span><i className="p" /> Primary</span>
          <span><i className="s" /> Secondary</span>
          <span><i className="n" /> Not used</span>
        </div>

        {focus && (
          <div className="focus-banner">
            <span>
              Showing <b>{exName(focus)}</b>
            </span>
            <button onClick={() => setFocus(null)}>Show whole day</button>
          </div>
        )}

        {hover && (
          <div
            className={finePointer ? 'tooltip floating' : 'tooltip'}
            style={
              finePointer
                ? {
                    left: Math.min(hover.x + 14, window.innerWidth - TOOLTIP_W - 8),
                    top: Math.min(hover.y + 14, window.innerHeight - TOOLTIP_H - 8),
                  }
                : undefined
            }
          >
            <strong>{REGION_LABEL[hover.region]}</strong>
            {hoverAct ? (
              <>
                {hoverAct.primaryIn.length > 0 && (
                  <div><em>Primary:</em> {hoverAct.primaryIn.map(exName).join(', ')}</div>
                )}
                {hoverAct.secondaryIn.length > 0 && (
                  <div><em>Secondary:</em> {hoverAct.secondaryIn.map(exName).join(', ')}</div>
                )}
              </>
            ) : (
              <div className="muted">Not trained {focus ? 'by this exercise' : 'this day'}</div>
            )}
          </div>
        )}
      </section>

      <aside className="panel">
        <header className="brand">
          <BrandMark className="brand-mark" />
          <h1>
            Gym<span>Maxing</span>
          </h1>
          {session.status !== 'disabled' && (
            <button
              className={`account-btn ${session.status === 'signed-in' ? 'signed-in' : ''}`}
              onClick={() => account.open()}
              aria-label={session.status === 'signed-in' ? 'Open your account' : 'Sign in'}
              title={session.status === 'signed-in' ? 'Account & settings' : 'Sign in'}
            >
              {session.status === 'signed-in' ? (
                <Avatar name={session.user?.name || session.user?.email || '?'} />
              ) : session.status === 'loading' ? (
                <span className="account-btn-spinner" aria-hidden />
              ) : (
                <>
                  <LogIn className="icon" size={15} aria-hidden /> Sign in
                </>
              )}
            </button>
          )}
        </header>

        <nav className="days">
          {DAYS.map((d) => (
            <button key={d} className={d === day ? 'active' : ''} onClick={() => setDay(d)}>
              <b>{DAY_LABEL[d]}</b>
              <small>{plan[d].name || '—'}</small>
              {d === todayId() && <span className="dot" />}
            </button>
          ))}
        </nav>

        <input
          className="day-name"
          value={dayPlan.name}
          placeholder="Name this day (e.g. Push)"
          onChange={(e) => updateDay({ name: e.target.value })}
        />

        {dayPlan.exercises.length > 0 && (
          <div className="summary">
            <div>
              <h3>Primary muscles</h3>
              <div className="chips">
                {primary.map((r) => <MuscleChip key={r} region={r} level={2} />)}
              </div>
            </div>
            {secondary.length > 0 && (
              <div>
                <h3>Secondary muscles</h3>
                <div className="chips">
                  {secondary.map((r) => <MuscleChip key={r} region={r} level={1} />)}
                </div>
              </div>
            )}
          </div>
        )}

        <h3>Exercises ({dayPlan.exercises.length})</h3>
        {dayPlan.exercises.length === 0 && (
          <p className="muted empty">
            <Moon className="icon" size={16} aria-hidden /> Rest day. Add an exercise below.
          </p>
        )}
        <ul className="exercises">
          {dayPlan.exercises.map((code) => {
            const ex = EXERCISE_BY_CODE.get(code)
            if (!ex) return null
            return (
              <li key={code} className={focus === code ? 'focused' : ''}>
                <button className="ex-main" onClick={() => setFocus(focus === code ? null : code)}>
                  <span className="code">{ex.code}</span>
                  <span>
                    <b>{ex.name_en}</b>
                    <small className="muted">{ex.name_it}</small>
                    <small>
                      <span className="p">{ex.primary.join(', ')}</span>
                      {ex.secondary.length > 0 && <span className="s"> · {ex.secondary.join(', ')}</span>}
                    </small>
                  </span>
                </button>
                <button
                  className="remove"
                  aria-label={`Remove ${ex.name_en}`}
                  onClick={() => {
                    if (focus === code) setFocus(null)
                    updateDay({ exercises: dayPlan.exercises.filter((c) => c !== code) })
                  }}
                >
                  <X className="icon" size={18} aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>

        <div className="add-wrap">
          <Plus className="icon" size={18} aria-hidden />
          <select
          className="add"
          value=""
          onChange={(e) => e.target.value && updateDay({ exercises: [...dayPlan.exercises, e.target.value] })}
        >
          <option value="">Add exercise</option>
          {GROUP_ORDER.map((g) => (
            <optgroup key={g} label={g[0].toUpperCase() + g.slice(1)}>
              {EXERCISES.filter((e) => e.group === g && !dayPlan.exercises.includes(e.code)).map((e) => (
                <option key={e.code} value={e.code}>
                  {e.code} · {e.name_en}
                </option>
              ))}
            </optgroup>
          ))}
          </select>
          <ChevronDown className="icon" size={18} aria-hidden />
        </div>

        <button
          className="reset"
          onClick={() => confirm('Reset the whole week to the starter plan?') && setPlan(structuredClone(DEFAULT_PLAN))}
        >
          <RotateCcw className="icon" size={16} aria-hidden /> Reset week to starter plan
        </button>
      </aside>

      {account.section && (
        <AccountPage session={session} section={account.section} onSection={account.open} onClose={account.close} />
      )}
    </div>
  )
}

/** `#/account/<section>` opens the account page, so the browser back button closes it. */
function useAccountRoute() {
  const read = (): SectionId | null => {
    const m = window.location.hash.match(/^#\/account(?:\/([\w-]+))?/)
    if (!m) return null
    return m[1] && isSection(m[1]) ? m[1] : 'profile'
  }
  const [section, setSection] = useState(read)
  // True when opening the page added a history entry we can go back over.
  const pushed = useRef(false)
  useEffect(() => {
    const onHash = () => {
      const s = read()
      if (!s) pushed.current = false
      setSection(s)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [])
  return {
    section,
    open: (s: SectionId = 'profile') => {
      if (section) history.replaceState(null, '', `#/account/${s}`)
      else {
        history.pushState(null, '', `#/account/${s}`)
        pushed.current = true
      }
      setSection(s)
    },
    close: () => {
      if (pushed.current) {
        history.back() // popstate clears `section`
      } else {
        history.replaceState(null, '', window.location.pathname + window.location.search)
        setSection(null)
      }
    },
  }
}

function MuscleChip({ region, level }: { region: RegionId; level: 1 | 2 }) {
  return <span className={`chip ${level === 2 ? 'p' : 's'}`}>{REGION_LABEL[region]}</span>
}
