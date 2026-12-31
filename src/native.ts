import { Capacitor } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Keyboard, KeyboardResize } from '@capacitor/keyboard'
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
    // iOS only. Android rejects both, which would skip the listeners below.
    if (Capacitor.getPlatform() === 'ios') {
      await Keyboard.setResizeMode({ mode: KeyboardResize.Native })
      await Keyboard.setAccessoryBarVisible({ isVisible: true })
    }
    const setKeyboardOpen = (open: boolean) => {
      document.documentElement.classList.toggle('keyboard-open', open)
      if (open) revealFocusedField()
    }
    await Keyboard.addListener('keyboardWillShow', () => setKeyboardOpen(true))
    await Keyboard.addListener('keyboardDidShow', () => revealFocusedField())
    await Keyboard.addListener('keyboardWillHide', () => setKeyboardOpen(false))
    document.addEventListener('focusin', () => {
      if (document.documentElement.classList.contains('keyboard-open')) revealFocusedField()
    })
  } catch {
    /* optional */
  }
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back()
    else androidBack()
  })
  try {
    await SplashScreen.hide()
  } catch {
    /* optional */
  }
}

/**
 * Tabs replace the history entry instead of adding one, so the WebView never has
 * anywhere to go back to. Close the open sheet first, then return to Home, then
 * leave the app in the background like other Android apps.
 */
function androidBack() {
  const inner = document.querySelector('.session-sheet, .pose-overlay, .voice-log')
  if (!inner && !window.location.hash) {
    void App.minimizeApp()
    return
  }
  // Sheets, the camera overlay, the workout and the account page all close on Escape.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  if (inner || !window.location.hash) return
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function revealFocusedField() {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !el.matches('input, textarea, select')) return
  requestAnimationFrame(() => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
  })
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

/** Rest is over. iOS ignores navigator.vibrate, so native builds use Haptics. */
export async function hapticRest() {
  if (isNativeApp()) {
    try {
      await Haptics.notification({ type: NotificationType.Warning })
    } catch {
      /* ignore */
    }
    return
  }
  try {
    navigator.vibrate?.([180, 80, 180])
  } catch {
    /* no vibration */
  }
}

let awake = 0
let webLock: WakeLockSentinel | null = null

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
    if (want) {
      webLock = (await navigator.wakeLock?.request('screen')) ?? null
    } else {
      await webLock?.release()
      webLock = null
    }
  } catch {
    /* browser denied the lock */
  }
}
