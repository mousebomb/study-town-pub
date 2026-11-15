import { useEffect } from 'react'
import { useGame } from './game/state'
import { initAudio } from './game/audio'
import { loadPushConfig } from './game/push'
import Town from './scenes/Town/Town'
import Quiz from './scenes/Quiz/Quiz'
import Shop from './scenes/Shop/Shop'
import Wardrobe from './scenes/Wardrobe/Wardrobe'
import Pet from './scenes/Pet/Pet'
import Room from './scenes/Room/Room'
import Mistakes from './scenes/Mistakes/Mistakes'
import Toast from './components/Toast'

export default function App() {
  const { state } = useGame()

  // 音频与推送配置只初始化一次
  useEffect(() => {
    initAudio()
    loadPushConfig()
  }, [])

  return (
    <>
      {state.scene === 'town' && <Town />}
      {state.scene === 'quiz' && <Quiz />}
      {state.scene === 'shop' && <Shop />}
      {state.scene === 'wardrobe' && <Wardrobe />}
      {state.scene === 'pet' && <Pet />}
      {state.scene === 'room' && <Room />}
      {state.scene === 'mistakes' && <Mistakes />}
      <Toast />
    </>
  )
}
