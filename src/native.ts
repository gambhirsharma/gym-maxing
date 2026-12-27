import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Keyboard } from '@capacitor/keyboard'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { KeepAwake } from '@capacitor-community/keep-awake'

export const isNativeApp = () => Capacitor.isNativePlatform()

/** Status bar, splash, keyboard and hardware back. Safe to call on the web. */
export async function bootNative() {
  if (!isNativeApp()) return
  document.documentElement.classList.add('native')
  try {
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setOverlaysWebView({ overlay: true })
  } catch {
    /* plugin missing in a web build */
  }
  try {
    await Keyboard.setAccessoryBarVisible({ isVisible: true })
  } catch {
    /* optional */
  }
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
  })
  try {
    await SplashScreen.hide()
  } catch {
    /* optional */
  }
}

export async function hapticRep() {
  if (!isNativeApp()) return
  try {
    await Haptics.impact({ style: ImpactStyle.Light })
  } catch {
    /* ignore */
  }
}

export async function hapticSet() {
  if (!isNativeApp()) return
  try {
    await Haptics.notification({ type: NotificationType.Success })
  } catch {
    /* ignore */
  }
}

let awake = 0

/** Keep the screen on while a workout is open. Nested callers share one lock. */
export async function keepAwake(on: boolean) {
  awake = Math.max(0, awake + (on ? 1 : -1))
  const want = awake > 0
  if (isNativeApp()) {
    try {
      if (want) await KeepAwake.keepAwake()
      else await KeepAwake.allowSleep()
    } catch {
      /* ignore */
    }
    return
  }
  try {
    if (want) await navigator.wakeLock?.request('screen')
  } catch {
    /* browser denied the lock */
  }
}
