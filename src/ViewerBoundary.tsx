import { Component, type ReactNode } from 'react'

/** WebGL can't be created when hardware acceleration is off or the GPU is blocklisted. */
export function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function ViewerFallback({ detail }: { detail?: string }) {
  return (
    <div className="viewer-fallback" role="alert">
      <strong>The 3D body can’t be shown in this browser.</strong>
      <p>
        WebGL is unavailable — usually hardware acceleration is turned off. Enable it (Chrome:
        Settings → System → “Use graphics acceleration”, then relaunch) or try another browser.
        Your plan below still works.
      </p>
      {detail && <small className="muted">{detail}</small>}
    </div>
  )
}

/**
 * Keeps a failure inside the 3D viewer (e.g. "Error creating WebGL context") from
 * unmounting the whole app, which otherwise leaves a blank dark page.
 */
export class ViewerBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: webglAvailable() ? null : new Error('WebGL is not available') }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('3D viewer failed:', error)
  }

  render() {
    return this.state.error ? <ViewerFallback detail={this.state.error.message} /> : this.props.children
  }
}
