import { useEffect } from 'react'
import { useGame } from '../game/state'

/** 全局提示条：3 秒后自动消失 */
export default function Toast() {
  const { state, dispatch } = useGame()

  useEffect(() => {
    if (!state.toast) return
    const timer = window.setTimeout(() => dispatch({ type: 'clearToast' }), 2200)
    return () => window.clearTimeout(timer)
  }, [state.toast, dispatch])

  if (!state.toast) return null
  return <div className="toast">{state.toast}</div>
}
