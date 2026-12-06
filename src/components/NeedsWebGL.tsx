import { Component, type ReactNode } from 'react'

/** can this browser draw 3D at all? */
export function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function Notice() {
  return (
    <div className="no-3d" role="alert">
      <h1>Spindle needs 3D graphics</h1>
      <p>
        This browser has 3D graphics (WebGL) switched off, so the record room can’t be drawn. Open Spindle in Chrome, Safari,
        Edge or Firefox on your phone or computer, or turn on hardware acceleration in this browser’s settings.
      </p>
    </div>
  )
}

/** shows a plain notice instead of a black screen when the room can't be drawn */
export class RoomGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: !hasWebGL() }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <Notice /> : this.props.children
  }
}
