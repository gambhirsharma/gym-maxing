import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type CSSProperties } from 'react'
import { Vector3, type PerspectiveCamera } from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { ArrowCounterClockwise, Barbell, CaretDown, Moon, Plus, SignIn, X } from '@phosphor-icons/react'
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
import { ViewerBoundary } from './ViewerBoundary'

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

const DAY_FULL: Record<DayId, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
}

/** Eye-level camera aimed at the middle of the body, so it sits in the centre of the viewer. */
const CAM = { y: 0.98, targetY: 0.93, distance: 3.35 }

/** Phone layout: the plan sheet starts this far down the screen, or shows only this much when tucked away. */
const SHEET_TOP = 0.56
const SHEET_PEEK = 150

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

/**
 * Keeps the body centred in the part of the canvas that is actually visible. On phones the
 * canvas is the whole screen but the sheet covers the bottom, so the picture is shifted up
 * (`shift`, in px) and the camera pulled back until the body fits above the sheet.
 */
function Framing({ distance, shift }: { distance: number; shift: number }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const controls = useThree((s) => s.controls) as { update?: () => void } | null
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    if (shift) camera.setViewOffset(size.width, size.height, 0, shift, size.width, size.height)
    else camera.clearViewOffset()
    const target = new Vector3(0, CAM.targetY, 0)
    camera.position.sub(target).setLength(distance).add(target)
    camera.updateProjectionMatrix()
    controls?.update?.()
    invalidate()
  }, [camera, size, controls, distance, shift, invalidate])
  return null
}

const TOOLTIP_W = 280
const TOOLTIP_H = 120

export default function App() {
  const [plan, setPlan] = useState(loadPlan)
  const [day, setDay] = useState<DayId>(todayId)
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<HoverInfo>(null)
  const [side, setSide] = useState<'front' | 'back'>('front')
  const [peek, setPeek] = useState(false)
  const [stuck, setStuck] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const viewport = useViewport()
  const phone = viewport.w < 800
  const sheetTop = phone ? (peek ? viewport.h - SHEET_PEEK : Math.round(viewport.h * SHEET_TOP)) : null
  const framing = useMemo(() => {
    if (sheetTop == null) return { distance: CAM.distance, shift: 0 }
    const top = 44 // below the legend
    const bottom = sheetTop - 58 // above the Front / Back toggle
    return {
      distance: Math.min(7.5, Math.max(2.9, (2.5 * viewport.h) / Math.max(bottom - top, 1))),
      shift: Math.round(viewport.h / 2 - (top + bottom) / 2),
    }
  }, [sheetTop, viewport.h])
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
    const eye = new Vector3(0, CAM.y - CAM.targetY, side === 'front' ? CAM.distance : -CAM.distance).setLength(framing.distance)
    c.object.position.set(0, CAM.targetY + eye.y, eye.z)
    c.target.set(0, CAM.targetY, 0)
    c.update()
    setSide(side)
  }

  const primary = [...dayActivation].filter(([, a]) => a.level === 2).map(([r]) => r)
  const secondary = [...dayActivation].filter(([, a]) => a.level === 1).map(([r]) => r)

  const hoverAct = hover ? shownActivation.get(hover.region) : undefined
  const exName = (c: string) => `${c} ${EXERCISE_BY_CODE.get(c)?.name_en ?? ''}`

  return (
    <div className="app" style={sheetTop == null ? undefined : ({ '--sheet-top': `${sheetTop}px` } as CSSProperties)}>
      <section className="viewer">
        <ViewerBoundary>
        <Canvas shadows dpr={[1, 2]} frameloop={account.section ? "never" : "demand"} camera={{ position: [0, CAM.y, CAM.distance], fov: 38 }} onPointerMissed={() => setHover(null)}>
          <color attach="background" args={['#131312']} />
          <Framing distance={framing.distance} shift={framing.shift} />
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
            makeDefault
            target={[0, CAM.targetY, 0]}
            onEnd={() => setSide((controls.current?.object.position.z ?? 1) >= 0 ? 'front' : 'back')}
            enablePan={false}
            minDistance={0.6}
            maxDistance={8}
            minPolarAngle={0.2}
            maxPolarAngle={Math.PI / 1.8}
          />
        </Canvas>
        </ViewerBoundary>

        <div className="view-toggle glass" data-side={side} role="group" aria-label="Body view">
          <button aria-pressed={side === 'front'} onClick={() => setView('front')}>Front</button>
          <button aria-pressed={side === 'back'} onClick={() => setView('back')}>Back</button>
        </div>

        <div className="legend glass">
          <span><i className="p" /> Primary</span>
          <span><i className="s" /> Secondary</span>
          <span><i className="n" /> Not used</span>
        </div>

        {focus && (
          <div className="focus-banner glass">
            <span>
              Showing <b>{exName(focus)}</b>
            </span>
            <button onClick={() => setFocus(null)}>Show whole day</button>
          </div>
        )}

        {hover && (
          <div
            className={finePointer ? 'tooltip glass floating' : 'tooltip glass'}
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

      <div
        className="sheet-scroll"
        ref={scroller}
        onScroll={(e) => setStuck(e.currentTarget.scrollTop > (sheetTop ?? 0) - 4)}
      >
      <aside className="panel">
        <button
          className="grabber"
          aria-label={peek ? 'Show the plan' : 'Show the whole body'}
          aria-expanded={!peek}
          onClick={() => {
            scroller.current?.scrollTo({ top: 0 })
            setPeek((p) => !p)
          }}
        />
        <header className={stuck ? 'brand stuck' : 'brand'}>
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
                  <SignIn className="icon" size={15} aria-hidden /> Sign in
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

        <div className="hero">
          <div className="hero-tags">
            <span>{DAY_FULL[day]}</span>
            {day === todayId() && <span>Today</span>}
          </div>
          <input
            className="day-name"
            value={dayPlan.name}
            placeholder="Name this day"
            aria-label="Day name"
            onChange={(e) => updateDay({ name: e.target.value })}
          />
          <div className="hero-stats">
            <b>{dayPlan.exercises.length}</b>
            {dayPlan.exercises.length === 1 ? 'exercise' : 'exercises'}
            <span>· {dayActivation.size} muscle {dayActivation.size === 1 ? 'group' : 'groups'}</span>
          </div>
          <span className="hero-badge" aria-hidden>
            <Barbell size={20} />
          </span>
        </div>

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

        <h3>Exercises<small>{dayPlan.exercises.length}</small></h3>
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
          <CaretDown className="icon" size={18} aria-hidden />
        </div>

        <button
          className="reset"
          onClick={() => confirm('Reset the whole week to the starter plan?') && setPlan(structuredClone(DEFAULT_PLAN))}
        >
          <ArrowCounterClockwise className="icon" size={16} aria-hidden /> Reset week to starter plan
        </button>
      </aside>
      </div>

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
