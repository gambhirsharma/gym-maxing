import type { TabId } from './nav/TabBar'

export type TourStep = {
  id: string
  tab: TabId
  title: string
  body: string
}

/** First-login walkthrough of the main screens. */
export const TOUR_STEPS: TourStep[] = [
  {
    id: 'home',
    tab: 'home',
    title: 'Home shows today’s muscles',
    body: 'The 3D body lights up what this day trains: rust for the main movers, tan for assisting muscles. Rotate it, then tap a muscle to see which machines hit it.',
  },
  {
    id: 'plan',
    tab: 'plan',
    title: 'Plan is your week',
    body: 'Name each day, add or remove machines, and change one date without rewriting the weekly split. Your plan is saved to this account.',
  },
  {
    id: 'fuel',
    tab: 'fuel',
    title: 'Fuel times meals around the gym',
    body: 'Keep a usual gym time for each weekday. If one day moves, change only that date — meal times and amounts follow the new start.',
  },
  {
    id: 'workout',
    tab: 'workout',
    title: 'Workout is where you log sets',
    body: 'Start the day’s session, count reps, and save weight as you go. Treadmill blocks use time, speed and calories. End workout marks the session done and can log body weight.',
  },
  {
    id: 'profile',
    tab: 'profile',
    title: 'Only you can open this account',
    body: 'Profile holds your body stats, training settings, export, and sign-out. After you sign in, GymMaxing uses this account and no one else’s.',
  },
]
