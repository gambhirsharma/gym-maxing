import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { Vector3, type PerspectiveCamera } from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { ArrowArcRight, ArrowCounterClockwise, Barbell, CalendarBlank, CaretUp, CloudSlash, ForkKnife, Moon, NotePencil, Plus, Prohibit, SignIn, X } from '@phosphor-icons/react'
import { type HoverInfo } from './Body'
import {
  EXERCISE_BY_CODE,
  REGION_LABEL,
  computeActivation,
  type RegionId,
} from './muscles'
import {
  DEFAULT_PLAN, PULL_TODAY, PULL_TODAY_SEED, dayIdOf, fromISODate, isISODate, pullTodayOverride, resolveDay, todayISO, type DayId, type DayPlan, type Overrides,
} from './plan'
import { DayExtras } from './log/DayExtras'
import { DateStrip } from './log/DateStrip'
import { ExerciseLogger } from './log/ExerciseLogger'
import type { LoggedSet, NewSet } from './log/load'
import { targetLabel } from './log/cardio'
import { targetFor, type Target, type Targets } from './log/targets'
import { offlineStore, useSync, waitingChanges } from './log/offline'
import { SyncBanner } from './log/SyncBanner'
import { latestBodyWeight, normalizeBodyWeight } from './log/bodyWeight'
import { cloudStore, localLatestWeight, localPlan, localStore, localTargets, type SetPatch, type WorkoutStore } from './log/store'
import { loadProfile } from './account/profile'
import { AccountPage, Avatar, isSection, type SectionId } from './account/AccountPage'
import { AccountReady } from './account/AccountSetup'
import { AuthGate, SessionCheck } from './account/AuthGate'
import { UNREACHABLE } from './account/backend'
import { markTourSeen, tourSeen } from './account/onboarding'
import { refreshSession, useSession, type SessionState } from './account/useSession'
import { planProgress } from './workout/progress'
import { elapsedMs, loadTimer } from './workout/timer'
import { writeFinishedWorkout, writeHealthWeight } from './health/nativeHealth'
import { BrandMark } from './BrandMark'
import { ViewerBoundary } from './ViewerBoundary'
import { TabBar, type TabId } from './nav/TabBar'
import { StartSplash } from './StartSplash'
import { AppTour } from './AppTour'
import { markIntroSeen, nextStartIntro, type IntroKind, type IntroSessionStatus } from './intro'
import { isNativeApp } from './native'
import { FuelHomeCard } from './fuel/FuelHomeCard'
import { setPhotoOwner } from './photos/store'
import { MachineCard } from './MachineCard'
import { CoachCard } from './CoachCard'
import { dailyCoach } from './coach'
import { recoveryAppearance, recoveryByRegion } from './recovery'
import { gymTimeOn, loadFuelSchedule, saveFuelSchedule, scheduleFromPlan, type FuelSchedule } from './fuel/schedule'
import { suggestFuel } from './fuel/suggest'
import './fuel/fuel.css'

const Body = lazy(() => import('./Body').then((mod) => ({ default: mod.Body })))
const WorkoutPage = lazy(() => import('./workout/WorkoutPage').then((mod) => ({ default: mod.WorkoutPage })))
const FuelPage = lazy(() => import('./fuel/FuelPage').then((mod) => ({ default: mod.FuelPage })))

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
const DAY_PLURAL: Record<DayId, string> = {
  mon: 'Mondays', tue: 'Tuesdays', wed: 'Wednesdays', thu: 'Thursdays', fri: 'Fridays', sat: 'Saturdays', sun: 'Sundays',
}
const heroDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

/** Eye-level camera aimed at the middle of the body, so it sits in the centre of the viewer. */
const CAM = { y: 0.98, targetY: 0.93, distance: 3.35 }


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
  const session = useSession()
  const [intro, setIntro] = useState<IntroKind | null>(null)
  const introPrev = useRef<IntroSessionStatus | null>(null)
  useEffect(() => {
    const next = nextStartIntro(session.status, introPrev.current)
    if (session.status !== 'loading') introPrev.current = session.status
    if (next) setIntro(next)
  }, [session.status])

  const finishIntro = () => {
    if (!intro) return
    markIntroSeen(intro)
    if (intro === 'launch' && session.status === 'signed-in') markIntroSeen('login')
    setIntro(null)
  }

  const native = isNativeApp()

  return (
    <>
      {intro && <StartSplash onDone={finishIntro} />}
      {!native && <GymApp session={session} />}
      {native && session.status === 'loading' && <SessionCheck />}
      {native && session.status === 'signed-out' && <AuthGate />}
      {native && session.status === 'disabled' && <GymApp session={session} tour />}
      {native && session.status === 'signed-in' && session.user && (
        <AccountReady user={session.user}>
          <GymApp session={session} tour />
        </AccountReady>
      )}
    </>
  )
}

function GymApp({ session, tour = false }: { session: SessionState; tour?: boolean }) {
  const [plan, setPlan] = useState(localPlan)
  const [overrides, setOverrides] = useState<Overrides>({})
  const fuelSaved = useRef(loadFuelSchedule().saved)
  const [schedule, setSchedule] = useState<FuelSchedule>(() => {
    const loaded = loadFuelSchedule()
    return loaded.saved ? loaded.schedule : scheduleFromPlan(localPlan())
  })
  const [targets, setTargets] = useState<Targets>(localTargets)
  const [date, setDate] = useState(todayISO)
  const [daySets, setDaySets] = useState<LoggedSet[]>([])
  const [allSets, setAllSets] = useState<LoggedSet[]>([])
  const [fuelWeightKg, setFuelWeightKg] = useState<number | null>(null)
  const [fuelMinutes, setFuelMinutes] = useState<number | null>(null)
  const [fuelGoal, setFuelGoal] = useState<string | null>(null)
  const [endedDates, setEndedDates] = useState<string[]>([])
  const [openLog, setOpenLog] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [hover, setHover] = useState<HoverInfo>(null)
  const [side, setSide] = useState<'front' | 'back'>('front')
  const [stuck, setStuck] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const viewport = useViewport()
  const phone = viewport.w < 800
  const route = useAppRoute()
  const tab = route.tab
  const showBody = phone ? tab === 'home' : tab === 'home' || tab === 'plan'
  const showPlan = phone ? tab === 'plan' : tab === 'home' || tab === 'plan'
  const split = !phone && (tab === 'home' || tab === 'plan')
  const framing = useMemo(() => {
    if (!phone || tab !== 'home') return { distance: CAM.distance, shift: 0 }
    return { distance: 3.55, shift: 0 }
  }, [phone, tab])
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const finePointer = useFinePointer()
  const covered = tab === 'workout' || tab === 'profile' || tab === 'fuel'
  const tourUser = session.user?.id ?? 'local'
  const [tourOpen, setTourOpen] = useState(() => tour && !tourSeen(tourUser))

  // Signed in: the plan and log live in the backend. Signed out (or no backend): in this browser.
  const userId = session.status === 'signed-in' ? session.user?.id : undefined
  useEffect(() => {
    setPhotoOwner(userId ?? null)
  }, [userId])
  const store = useMemo<WorkoutStore | null>(
    () => (session.status === 'loading' ? null : userId ? offlineStore(userId, cloudStore(userId)) : localStore),
    [session.status, userId],
  )
  useEffect(() => store?.sync?.start(), [store])
  const { epoch } = useSync(store)
  const signIn = async () => {
    await refreshSession()
    route.openProfile()
  }
  // Changes made while signed in that a sign-out left on this device.
  const leftBehind = session.status === 'signed-out' ? waitingChanges() : 0
  // The store whose targets are on screen. Saving before they load would overwrite them.
  const targetsReady = useRef<WorkoutStore | null>(null)
  const targetSave = useRef<Promise<void>>(Promise.resolve())
  // The plan as last read from / written to `store`, so loading it doesn't write it straight back.
  const savedPlan = useRef<{ store: WorkoutStore; json: string } | null>(null)
  const planNow = useRef(plan)
  planNow.current = plan

  useEffect(() => {
    if (!store) return
    let alive = true
    // When the connection returns this runs again for the same store, and edits stay possible.
    if (savedPlan.current?.store !== store) savedPlan.current = null
    if (targetsReady.current !== store) targetsReady.current = null
    Promise.all([store.loadPlan(), store.loadOverrides(), store.loadTargets(), store.loadEndedDates()]).then(async ([p, o, t, ended]) => {
      if (!alive) return
      // A new account starts from the plan already in this browser.
      const next = p.plan ?? (p.error ? null : localPlan())
      if (next) {
        if (!p.plan) {
          await store.savePlan(next)
          const mine = localTargets()
          if (store.kind === 'cloud' && Object.keys(mine).length) {
            t = { targets: mine, error: await store.saveTargets(mine) }
          }
        }
        if (!fuelSaved.current) setSchedule(scheduleFromPlan(next))
        // An edit still waiting for typing to pause wins over what was just read.
        const editing = savedPlan.current && savedPlan.current.json !== JSON.stringify(planNow.current)
        if (!editing) {
          savedPlan.current = { store, json: JSON.stringify(next) }
          setPlan(next)
        }
      }
      let nextOverrides = o.overrides
      let seedError: string | null = null
      // One-time: today is pull. A later "Use weekly plan" stays, because the seed flag is already set.
      if (!o.error) {
        let seeded = false
        try { seeded = localStorage.getItem(PULL_TODAY_SEED) === '1' } catch { /* private mode */ }
        if (!seeded) {
          if (!nextOverrides[PULL_TODAY]) {
            const pull = pullTodayOverride()
            seedError = await store.saveOverride(pull)
            if (!seedError) {
              nextOverrides = { ...nextOverrides, [PULL_TODAY]: pull }
              try { localStorage.setItem(PULL_TODAY_SEED, '1') } catch { /* ignore */ }
            }
          } else {
            try { localStorage.setItem(PULL_TODAY_SEED, '1') } catch { /* ignore */ }
          }
        }
      }
      if (!alive) return
      setOverrides(nextOverrides)
      setTargets(t.targets)
      setEndedDates(ended.dates)
      targetsReady.current = t.error ? null : store
      const error = p.error ?? o.error ?? t.error ?? ended.error ?? seedError
      // The sync banner already says there is no connection.
      setSyncError(error === UNREACHABLE ? null : error)
    })
    return () => {
      alive = false
    }
  }, [store, epoch])

  useEffect(() => {
    const saved = savedPlan.current
    if (!store || saved?.store !== store) return
    const json = JSON.stringify(plan)
    if (json === saved.json) return
    // Typing a day name shouldn't send one request per key.
    const t = setTimeout(async () => {
      const err = await store.savePlan(plan)
      if (!err) savedPlan.current = { store, json }
      setSyncError(err)
    }, store.kind === 'cloud' ? 600 : 0)
    return () => clearTimeout(t)
  }, [plan, store])

  useEffect(() => setDaySets([]), [store, date])
  useEffect(() => {
    if (!store) return
    let alive = true
    store.setsOn(date).then(({ sets, error }) => {
      if (!alive) return
      setDaySets(sets)
      if (error) setSyncError(error)
    })
    return () => {
      alive = false
    }
  }, [store, date, epoch])

  useEffect(() => {
    if (!store) return
    let alive = true
    store.allSets().then(({ sets, error }) => {
      if (!alive) return
      if (!error || sets.length) setAllSets(sets)
    })
    return () => {
      alive = false
    }
  }, [store, epoch, daySets])

  useEffect(() => {
    setFocus(null)
    setOpenLog(null)
  }, [date])

  useEffect(() => {
    let alive = true
    Promise.all([
      store?.loadBodyWeights() ?? Promise.resolve({ rows: [], error: null }),
      userId ? loadProfile(userId) : Promise.resolve({ profile: null, error: null }),
      store?.kind === 'local' ? localLatestWeight() : Promise.resolve(null),
    ]).then(([weights, profile, localKg]) => {
      if (!alive) return
      const kg = latestBodyWeight(weights.rows)?.weight_kg ?? profile.profile?.weight_kg ?? localKg
      setFuelWeightKg(normalizeBodyWeight(kg))
      setFuelMinutes(profile.profile?.session_minutes ?? null)
      setFuelGoal(profile.profile?.goal ?? null)
    })
    return () => {
      alive = false
    }
  }, [store, userId])

  const dayPlan = resolveDay(plan, overrides, date)
  const day = dayIdOf(date)
  const isToday = date === todayISO()
  const fuelPlan = suggestFuel({
    date,
    gymClock: gymTimeOn(schedule, date),
    today: todayISO(),
    now: new Date(),
    weightKg: fuelWeightKg,
    sessionMinutes: fuelMinutes,
    goal: fuelGoal,
  })

  const writeSchedule = (next: FuelSchedule) => {
    fuelSaved.current = true
    setSchedule(next)
    const err = saveFuelSchedule(next)
    if (err) setSyncError(err)
  }
  const dayActivation = useMemo(() => computeActivation(dayPlan.exercises), [dayPlan.exercises])
  const shownActivation = useMemo(
    () => (focus ? computeActivation([focus]) : dayActivation),
    [focus, dayActivation],
  )

  const overrideTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  /** Sets (or with null, removes) one date's own session. `debounce` waits for typing to pause before saving. */
  const writeOverride = (d: string, value: DayPlan | null, debounce = false) => {
    if (!store) return
    setOverrides((all) => {
      const next = { ...all }
      if (value) next[d] = { date: d, name: value.name.slice(0, 40), exercises: value.exercises }
      else delete next[d]
      return next
    })
    clearTimeout(overrideTimers.current.get(d))
    const save = async () => {
      overrideTimers.current.delete(d)
      const err = value
        ? await store.saveOverride({ date: d, name: value.name.slice(0, 40), exercises: value.exercises })
        : await store.deleteOverride(d)
      setSyncError(err)
    }
    if (debounce && store.kind === 'cloud') overrideTimers.current.set(d, setTimeout(save, 600))
    else void save()
  }

  /** Edits the date's own session if it has one, otherwise the weekly plan for that weekday. */
  const updateDay = (patch: Partial<DayPlan>) => {
    if (dayPlan.overridden) writeOverride(date, { name: dayPlan.name, exercises: dayPlan.exercises, ...patch }, 'name' in patch)
    else setPlan((p) => ({ ...p, [day]: { ...p[day], ...patch } }))
  }

  const setTarget = (code: string, t: Target) => {
    if (!store || targetsReady.current !== store) {
      setSyncError('Your targets haven’t loaded yet. Reload the page and try again.')
      return
    }
    const next = { ...targets, [code]: t }
    setTargets(next)
    // One at a time, so the last change is the one that stays.
    targetSave.current = targetSave.current.then(async () => setSyncError(await store.saveTargets(next)))
  }

  const moveSession = (to: string) => {
    if (!isISODate(to) || to === date) return
    writeOverride(to, { name: dayPlan.name, exercises: dayPlan.exercises })
    writeOverride(date, { name: `Moved to ${shortDay.format(fromISODate(to))}`.slice(0, 40), exercises: [] })
    setDate(to)
  }

  // A save can finish after the user has moved to another date; its set belongs to the old one.
  const shown = useRef({ date, store })
  shown.current = { date, store }

  const insertSet = async (s: NewSet) => {
    if (!store) return { set: null, error: 'Still loading. Try again in a moment.' }
    const { set, error } = await store.addSet(s)
    if (set && shown.current.date === set.performed_on && shown.current.store === store) {
      setDaySets((all) => (all.some((x) => x.id === set.id) ? all : [...all, set]))
    }
    return { set, error }
  }

  const updateSet = async (id: string, patch: SetPatch) => {
    if (!store) return null
    const error = await store.updateSet(id, patch)
    if (!error) setDaySets((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)))
    return error
  }

  const addSet = async (s: NewSet) => {
    if (!store) return 'Still loading. Try again in a moment.'
    return (await insertSet(s)).error
  }

  const deleteSet = async (id: string) => {
    if (!store) return null
    const error = await store.deleteSet(id)
    if (!error) setDaySets((all) => all.filter((s) => s.id !== id))
    return error
  }

  // Exercises logged on this date that aren't in its plan (e.g. logged from an AI assistant).
  const extraLogged = [...new Set(daySets.map((s) => s.exercise_code))].filter((c) => !dayPlan.exercises.includes(c))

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

  const progress = planProgress(dayPlan.exercises, daySets, targets)
  const sessionEnded = endedDates.includes(date)
  const workoutLabel = sessionEnded ? 'Session done' : progress.doneSets === 0 ? 'Start workout' : progress.percent === 100 ? 'Workout complete' : 'Continue workout'
  const recovery = recoveryByRegion(allSets, todayISO())
  const coach = dailyCoach({ name: dayPlan.name, exercises: dayPlan.exercises }, allSets, recovery, fuelGoal)

  const removeFromToday = async (code: string, deleteSets: boolean) => {
    if (!store) return { undo: async () => 'Still loading. Try again in a moment.', error: 'Still loading. Try again in a moment.' }
    const previous = overrides[date] ?? null
    const logged = daySets.filter((s) => s.exercise_code === code)
    writeOverride(date, {
      name: dayPlan.exercises.length || dayPlan.overridden ? dayPlan.name : 'Extra session',
      exercises: dayPlan.exercises.filter((c) => c !== code),
    })
    if (deleteSets) {
      for (const s of logged) {
        const err = await deleteSet(s.id)
        if (err) return { undo: async () => err, error: err }
      }
    }
    const undo = async () => {
      writeOverride(date, previous ? { name: previous.name, exercises: previous.exercises } : null)
      if (deleteSets) {
        for (const s of logged) {
          const { error } = await insertSet({
            performed_on: s.performed_on,
            exercise_code: s.exercise_code,
            reps: s.reps,
            weight_kg: s.weight_kg,
          })
          if (error) return error
        }
      }
      return null
    }
    return { undo, error: null }
  }

  const endSession = async (weightKg: number | null) => {
    if (!store) return 'Still loading. Try again in a moment.'
    const endedError = await store.endSession(date)
    if (endedError) return endedError
    setEndedDates((all) => (all.includes(date) ? all : [...all, date]))
    if (weightKg != null) {
      const kg = normalizeBodyWeight(weightKg)
      if (kg == null) return 'Enter a body weight between 20 and 400 kg.'
      const weightError = await store.saveBodyWeight({ measured_on: date, weight_kg: kg })
      if (weightError) return weightError
      void writeHealthWeight(kg, date)
    }
    const minutes = Math.round(elapsedMs(loadTimer(todayISO()), Date.now()) / 60_000)
    const calories = daySets.reduce((sum, set) => sum + (set.calories ?? 0), 0)
    void writeFinishedWorkout({ minutes, calories })
    route.go('home')
    return null
  }

  const hoverAct = hover ? shownActivation.get(hover.region) : undefined
  const exName = (c: string) => `${c} ${EXERCISE_BY_CODE.get(c)?.name_en ?? ''}`

  return (
    <div className={['app', phone ? 'phone' : 'desktop', `tab-${tab}`, split ? 'split' : ''].join(' ')}>
      {tourOpen && (
        <AppTour
          onTab={route.go}
          onDone={() => {
            markTourSeen(tourUser)
            setTourOpen(false)
            route.go('home')
          }}
        />
      )}
      {showBody && (
      <section className="viewer">
        <ViewerBoundary>
        <Canvas shadows dpr={[1, 2]} frameloop={covered ? "never" : "demand"} camera={{ position: [0, CAM.y, CAM.distance], fov: 38 }} onPointerMissed={() => setHover(null)}>
          <color attach="background" args={['#131312']} />
          <Framing distance={framing.distance} shift={framing.shift} />
          <hemisphereLight args={['#f3efe6', '#1c1c1a', 1.1]} />
          <directionalLight position={[2, 4, 3]} intensity={1.7} castShadow />
          <directionalLight position={[-2, 3, -3]} intensity={1.4} />
          <directionalLight position={[-3, 1, 1]} intensity={0.4} color="#f0d9c4" />
          <Suspense fallback={null}>
            <Body activation={shownActivation} recovery={focus ? null : recovery} hovered={hover?.region ?? null} onHover={setHover} />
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
        <button type="button" className="reset-view glass" onClick={() => { controls.current?.reset(); setView('front') }}>
          Reset view
        </button>

        <div className="legend glass">
          <span><i className="p" /> Primary</span>
          <span><i className="s" /> Secondary</span>
          {focus ? <span><i className="n" /> Not used</span> : <span><i className="f" /> Fatigued</span>}
        </div>

        {focus && (
          <div className="focus-banner glass">
            <span>
              Showing <b>{exName(focus)}</b>
            </span>
            <button onClick={() => setFocus(null)}>Show whole day</button>
          </div>
        )}
        {focus && EXERCISE_BY_CODE.get(focus) && (
          <div className="focus-machine glass">
            <MachineCard exercise={EXERCISE_BY_CODE.get(focus)!} />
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
            {!focus && recovery.get(hover.region) && (
              <div className="muted">{recoveryAppearance(recovery.get(hover.region)!.readiness).label} · {recovery.get(hover.region)!.readiness}% ready</div>
            )}
          </div>
        )}
      </section>
      )}

      {phone && tab === 'home' && (
        <div className="home-dock">
          <DateStrip date={date} onDate={setDate} plan={plan} overrides={overrides} />
          <SyncBanner store={store} onSignIn={signIn} />
          <div className="home-day">
            <b>{dayPlan.name || 'Rest day'}</b>
            <span>{DAY_FULL[day]} {heroDate.format(fromISODate(date))}{isToday ? ' · Today' : ''}</span>
            <small>{dayPlan.exercises.length} {dayPlan.exercises.length === 1 ? 'exercise' : 'exercises'} · {dayActivation.size} muscle {dayActivation.size === 1 ? 'group' : 'groups'}{daySets.length > 0 ? ` · ${daySets.length} ${daySets.length === 1 ? 'set' : 'sets'} logged` : ''}</small>
          </div>
          <div className="home-metrics">
            <div><b>{progress.doneSets}</b><span>sets done</span></div>
            <div><b>{progress.percent}%</b><span>of plan</span></div>
            <div><b>{dayPlan.exercises.length}</b><span>machines</span></div>
          </div>
          <div className="home-actions">
            <button className="start-workout" onClick={() => route.go('workout')}>
              <Barbell className="icon" size={20} aria-hidden />
              {workoutLabel}
            </button>
            <button className="pill" onClick={() => route.go('plan')}>
              <CalendarBlank className="icon" size={16} aria-hidden /> Plan
            </button>
          </div>
          <FuelHomeCard plan={fuelPlan} onOpen={() => route.go('fuel')} />
          <CoachCard advice={coach} />
          {(primary.length > 0 || secondary.length > 0) && (
            <div className="chips">
              {primary.map((r) => <MuscleChip key={r} region={r} level={2} />)}
              {secondary.map((r) => <MuscleChip key={`s-${r}`} region={r} level={1} />)}
            </div>
          )}
        </div>
      )}

      {showPlan && (
      <div
        className={phone ? 'plan-page' : 'sheet-scroll'}
        ref={scroller}
        onScroll={(e) => setStuck(e.currentTarget.scrollTop > 4)}
      >
      <aside className="panel">
        <header className={stuck ? 'brand stuck' : 'brand'}>
          <BrandMark className="brand-mark" />
          <h1>
            Gym<span>Maxing</span>
          </h1>
          {session.status !== 'disabled' && (
            <button
              className={`account-btn ${session.status === 'signed-in' ? 'signed-in' : ''}`}
              onClick={() => route.openProfile()}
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

        <DateStrip date={date} onDate={setDate} plan={plan} overrides={overrides} />
        {!phone && <CoachCard advice={coach} />}

        <SyncBanner store={store} onSignIn={signIn} />
        {leftBehind > 0 && (
          <p className="sync-banner" role="status">
            <CloudSlash className="icon" size={18} aria-hidden />
            <span>{leftBehind} {leftBehind === 1 ? 'change' : 'changes'} from your account saved on this device. Sign in to upload.</span>
            <button className="pill" onClick={() => route.openProfile()}>Sign in</button>
          </p>
        )}
        {syncError && (
          <p className="form-msg error sync-error" role="alert">
            {syncError}
            <button onClick={() => setSyncError(null)} aria-label="Dismiss">
              <X size={14} aria-hidden />
            </button>
          </p>
        )}

        <button className="start-workout" onClick={() => route.go('workout')}>
          <Barbell className="icon" size={20} aria-hidden />
          {workoutLabel}
          {progress.doneSets > 0 && <small>{progress.doneSets}/{progress.totalSets} sets · {progress.percent}%</small>}
        </button>
        <button className="pill" onClick={() => route.go('fuel')}>
          <ForkKnife className="icon" size={16} aria-hidden />
          Fuel · meals and calories
        </button>

        <div className="hero">
          <div className="hero-tags">
            <span>{DAY_FULL[day]} {heroDate.format(fromISODate(date))}</span>
            {isToday && <span>Today</span>}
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
            {daySets.length > 0 && <span>· {daySets.length} {daySets.length === 1 ? 'set' : 'sets'} logged</span>}
          </div>
          <span className="hero-badge" aria-hidden>
            <Barbell size={20} />
          </span>
        </div>

        <div className="session-bar">
          <span className="muted">
            {dayPlan.overridden ? 'Changed for this date only' : `Weekly plan · edits apply to all ${DAY_PLURAL[day]}`}
          </span>
          <div className="session-actions">
            {dayPlan.overridden ? (
              <button className="pill" onClick={() => writeOverride(date, null)}>
                <ArrowCounterClockwise size={14} aria-hidden /> Use weekly plan
              </button>
            ) : (
              <button className="pill" onClick={() => writeOverride(date, { name: dayPlan.name, exercises: dayPlan.exercises })}>
                <NotePencil size={14} aria-hidden /> Change this date only
              </button>
            )}
            {dayPlan.exercises.length > 0 && (
              <>
                <label className="pill">
                  <ArrowArcRight size={14} aria-hidden /> Move to…
                  <input type="date" aria-label="Move this session to" value="" onChange={(e) => moveSession(e.target.value)} />
                </label>
                <button className="pill" onClick={() => writeOverride(date, { name: 'Skipped', exercises: [] })}>
                  <Prohibit size={14} aria-hidden /> Skip
                </button>
              </>
            )}
          </div>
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
          {[...dayPlan.exercises, ...extraLogged].map((code) => {
            const ex = EXERCISE_BY_CODE.get(code)
            if (!ex) return null
            const planned = dayPlan.exercises.includes(code)
            const logged = daySets.filter((s) => s.exercise_code === code)
            const open = openLog === code
            return (
              <li key={code} className={[focus === code ? 'focused' : '', open ? 'open' : ''].join(' ')}>
                <button className="ex-main" onClick={() => setFocus(focus === code ? null : code)}>
                  <span className="code">{ex.code}</span>
                  <span>
                    <b>{ex.name_en}</b>
                    <small className="muted">
                      {planned ? `${targetLabel(ex, targetFor(targets, code))} · ${ex.name_it}` : 'Logged, not in the plan'}
                    </small>
                    <small>
                      <span className="p">{ex.primary.join(', ')}</span>
                      {ex.secondary.length > 0 && <span className="s"> · {ex.secondary.join(', ')}</span>}
                    </small>
                  </span>
                </button>
                <button
                  className={`log-toggle ${logged.length ? 'has-sets' : ''}`}
                  aria-expanded={open}
                  aria-label={`${open ? 'Close' : 'Log sets for'} ${ex.name_en}`}
                  onClick={() => setOpenLog(open ? null : code)}
                >
                  {logged.length > 0 ? <b>{logged.length}</b> : open ? null : <Plus size={16} aria-hidden />}
                  {open ? <CaretUp size={14} aria-hidden /> : <span>{logged.length ? (logged.length === 1 ? 'set' : 'sets') : 'Log'}</span>}
                </button>
                {planned && (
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
                )}
                {phone && focus === code && (
                  <div className="plan-machine">
                    <MachineCard exercise={ex} />
                  </div>
                )}
                {open && store && (
                  <ExerciseLogger ex={ex} date={date} store={store} sets={logged} target={targetFor(targets, code)} onTarget={(t) => setTarget(code, t)} onAdd={addSet} onDelete={deleteSet} onUpdate={updateSet} />
                )}
              </li>
            )
          })}
        </ul>

        <DayExtras dayPlan={dayPlan} exclude={dayPlan.exercises} onAdd={(code) => updateDay({ exercises: [...dayPlan.exercises, code] })} />

        <button
          className="reset"
          onClick={() => confirm('Reset the whole week to the starter plan?') && setPlan(structuredClone(DEFAULT_PLAN))}
        >
          <ArrowCounterClockwise className="icon" size={16} aria-hidden /> Reset week to starter plan
        </button>
      </aside>
      </div>
      )}

      {tab === 'workout' && (
        <Suspense fallback={null}>
        <WorkoutPage
          embedded={phone}
          date={date}
          onDate={setDate}
          plan={plan}
          overrides={overrides}
          dayPlan={dayPlan}
          muscles={primary}
          progress={progress}
          sets={daySets}
          allSets={allSets}
          targets={targets}
          onTarget={setTarget}
          store={store}
          actions={{ add: insertSet, update: updateSet, remove: deleteSet }}
          syncError={syncError}
          onSignIn={signIn}
          onAddExercise={(code) => writeOverride(date, {
            name: dayPlan.exercises.length || dayPlan.overridden ? dayPlan.name : 'Extra session',
            exercises: [...dayPlan.exercises, code],
          })}
          onRemoveExercise={removeFromToday}
          onEndSession={endSession}
          sessionEnded={sessionEnded}
          userId={userId}
          onClose={() => route.go('home')}
        />
        </Suspense>
      )}

      {tab === 'fuel' && (
        <Suspense fallback={null}>
        <FuelPage
          embedded={phone}
          date={date}
          onDate={setDate}
          plan={plan}
          overrides={overrides}
          schedule={schedule}
          onSchedule={writeSchedule}
          store={store}
          userId={userId}
          signedIn={Boolean(userId)}
          onSignIn={signIn}
          sets={daySets}
          onClose={() => route.go('home')}
        />
        </Suspense>
      )}

      {tab === 'profile' && (
        <AccountPage
          embedded={phone}
          session={session}
          store={store}
          section={route.section}
          onSection={route.openProfile}
          onClose={() => route.go('home')}
        />
      )}

      {phone && <TabBar tab={tab} onTab={route.go} />}
    </div>
  )
}

type Route = { tab: TabId; section: SectionId }

function readRoute(): Route {
  const hash = window.location.hash
  if (hash === '#/workout') return { tab: 'workout', section: 'profile' }
  if (hash === '#/food' || hash === '#/fuel') return { tab: 'fuel', section: 'profile' }
  if (hash === '#/plan') return { tab: 'plan', section: 'profile' }
  const account = hash.match(/^#\/account(?:\/([\w-]+))?/)
  if (account) {
    return { tab: 'profile', section: account[1] && isSection(account[1]) ? account[1] : 'profile' }
  }
  return { tab: 'home', section: 'profile' }
}

function hashFor(tab: TabId, section: SectionId = 'profile') {
  if (tab === 'workout') return '#/workout'
  if (tab === 'plan') return '#/plan'
  if (tab === 'fuel') return '#/fuel'
  if (tab === 'profile') return `#/account/${section}`
  return window.location.pathname + window.location.search
}

/** Hash routes keep reloads on the same tab: Home, Plan, Fuel, Workout, Profile. */
function useAppRoute() {
  const [route, setRoute] = useState(readRoute)
  useEffect(() => {
    const sync = () => setRoute(readRoute())
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  const go = useCallback((tab: TabId) => {
    history.replaceState(null, '', hashFor(tab))
    setRoute(readRoute())
  }, [])
  const openProfile = useCallback((section: SectionId = 'profile') => {
    history.replaceState(null, '', hashFor('profile', section))
    setRoute({ tab: 'profile', section })
  }, [])
  return { ...route, go, openProfile }
}

function MuscleChip({ region, level }: { region: RegionId; level: 1 | 2 }) {
  return <span className={`chip ${level === 2 ? 'p' : 's'}`}>{REGION_LABEL[region]}</span>
}
