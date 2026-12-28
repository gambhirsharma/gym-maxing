import type { CapacitorConfig } from '@capacitor/cli'

const liveUrl = process.env.GYM_IOS_LIVE_URL || process.env.GYM_ANDROID_LIVE_URL

const config: CapacitorConfig = {
  appId: 'app.gymmaxing.ios',
  appName: 'GymMaxing',
  webDir: 'dist',
  backgroundColor: '#131312',
  ios: {
    backgroundColor: '#131312',
    contentInset: 'never',
    preferredContentMode: 'mobile',
    scheme: 'GymMaxing',
  },
  android: {
    // The Android project's own applicationId is app.gymmaxing.android (android/app/build.gradle).
    backgroundColor: '#131312',
  },
  server: {
    iosScheme: 'https',
    androidScheme: 'https',
    hostname: 'localhost',
    ...(liveUrl ? { url: liveUrl, cleartext: false } : {}),
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#131312',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#131312',
    },
    Keyboard: {
      // Native resize shrinks the WebView, so dvh layouts stay above the keyboard.
      resize: 'native',
    },
  },
}

export default config
