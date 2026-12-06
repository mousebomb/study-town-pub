import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../../game/state'
import { buildQuestions } from '../../content'
import { isCorrect } from '../../game/norm'
import { playPraise } from '../../game/audio'
import { pushQuizResult } from '../../game/push'
import { ECON, quizCoins, stars } from '../../game/economy'
import type { Question, QuizResult } from '../../game/types'
import './Quiz.css'
import Icon from '../../components/Icon'

/** 作答阶段：答题 / 单题反馈 / 整轮结算 */
type Phase = 'answer' | 'feedback' | 'settle'

const CONFETTI_COLORS = ['#eeb12e', '#f2a4b8', '#8fbc6d', '#7aa7d9', '#9b8ac9']

interface ConfettiPiece {
  left: number
  delay: number
  duration: number
  size: number
  color: string
  round: boolean
}

/** 撒花位置用固定算法生成，重渲染时不会乱跳 */
function makeConfetti(): ConfettiPiece[] {
  return Array.from({ length: 28 }, (_, i) => ({
    left: (i * 37 + 7) % 100,
    delay: (i % 7) * 0.25,
    duration: 2.8 + (i % 5) * 0.45,
    size: 7 + (i % 3) * 4,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: i % 4 === 0,
  }))
}

/** 重练时把题目顺序打乱，同一批次两次练习不完全一样 */
function shuffleQuestions(list: Question[]): Question[] {
  const arr = list.slice()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/** 错题列表只展示纯文本，内联 SVG 压成「图」 */
function plainText(html: string): string {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, '（图）')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 顶部常驻信息条 */
function QuizTopBar({
  index,
  total,
  streak,
  coins,
  onExit,
}: {
  index: number
  total: number
  streak: number
  coins: number
  onExit: () => void
}) {
  return (
    <header className="topbar quiz-topbar">
      <button
        type="button"
        className="btn btn--ghost btn--sm quiz-exit"
        onClick={onExit}
        aria-label="退出答题，回到小镇"
      >
        ← 回小镇
      </button>
      <span className="pill">
        第 <b>{index + 1}</b> / {total} 题
      </span>
      <span className="spacer" />
      <span className={`pill quiz-streak-pill${streak >= 3 ? ' is-hot' : ''}`}>
        🔥 连对 <b>{streak}</b>
      </span>
      <span className="pill">
        <Icon name="coin" size={18} /> <b>{coins}</b>
      </span>
    </header>
  )
}

export default function Quiz() {
  const { state, dispatch } = useGame()
  const run = state.quiz

  // 进入场景时生成一整轮题目；重玩时在 restart 里重新生成
  const firstQuestions = useMemo(
    // 错题重练直接用传进来的题目，普通答题格才现场出题
    () => (run ? (run.questions ?? buildQuestions(run.unitId, run.count)) : []),
    // 只在进入答题场景时出一轮题
    [],
  )

  const [questions, setQuestions] = useState<Question[]>(firstQuestions)
  const [index, setIndex] = useState(0)
  const [input, setInput] = useState('')
  const [picked, setPicked] = useState('')
  const [phase, setPhase] = useState<Phase>('answer')
  const [streak, setStreak] = useState(0)
  const [correctCount, setCorrectCount] = useState(0)
  const [wrong, setWrong] = useState<Question[]>([])
  /** 本轮答对的题，错题重练时用来从错题本移除。用 ref 是因为自动跳题的定时器读不到最新 state */
  const rightRef = useRef<Question[]>([])
  const [wasRight, setWasRight] = useState(false)

  const timerRef = useRef<number | null>(null)
  const lockRef = useRef(false)
  const finishedRef = useRef(false)
  const pushedRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const total = questions.length
  const question = questions[index]
  const result = state.result

  // 卸载时清掉自动跳题的定时器
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    },
    [],
  )

  // 下一题出现时自动聚焦输入框，选择题不需要
  useEffect(() => {
    if (phase === 'answer' && question && question.inputType !== 'choice') {
      // 避免聚焦时页面被键盘顶动
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [phase, index, question])

  // 飞书推送：同一轮结算只发一次
  useEffect(() => {
    if (phase !== 'settle' || !result || !run || pushedRef.current) return
    pushedRef.current = true
    pushQuizResult(result, run.cellName, state.save.player.coins)
  }, [phase, result, run, state.save.player.coins])

  // 只有满星才撒花
  const confetti = useMemo(() => (result?.perfect ? makeConfetti() : []), [result])

  function clearTimer() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  /** 进入下一题；已是最后一题则结算 */
  function goNext(finalCorrect: number, finalWrong: Question[]) {
    clearTimer()
    if (!run) return

    if (index + 1 >= total) {
      if (finishedRef.current) return
      finishedRef.current = true
      const nextResult: QuizResult = {
        cellId: run.cellId,
        unitId: run.unitId,
        correct: finalCorrect,
        total,
        // 错题重练只给基础奖励，避免反复刷金币
        coins: run.retry ? finalCorrect * ECON.retry.perCorrect : quizCoins(finalCorrect, total, run.bonus),
        wrong: finalWrong,
        perfect: finalCorrect === total,
        retry: run.retry,
        corrected: rightRef.current,
      }
      dispatch({ type: 'finishQuiz', result: nextResult })
      setPhase('settle')
      return
    }

    setIndex(index + 1)
    setInput('')
    setPicked('')
    setWasRight(false)
    setPhase('answer')
    lockRef.current = false
  }

  /** 提交一道题 */
  function submit(value: string) {
    if (!question || phase !== 'answer' || lockRef.current) return
    const answer = value.trim()
    if (question.inputType !== 'choice' && answer === '') return
    lockRef.current = true

    const ok = isCorrect(answer, question.answer)
    setWasRight(ok)
    setPhase('feedback')

    if (ok) {
      const nextStreak = streak + 1
      const nextCorrect = correctCount + 1
      setStreak(nextStreak)
      setCorrectCount(nextCorrect)
      rightRef.current = [...rightRef.current, question]
      // 答对最后一题且一道没错 → 满星，换 top 档语音，普通连对走 low / mid / high
      playPraise(nextStreak, nextCorrect === total)
      // 留 900ms 让孩子看到答对的反馈，再自动走下一题
      timerRef.current = window.setTimeout(() => goNext(nextCorrect, wrong), 900)
    } else {
      setStreak(0)
      setWrong([...wrong, question])
    }
  }

  /** 答错看完解析后继续 */
  function continueAfterWrong() {
    if (!question) return
    goNext(correctCount, wrong)
  }

  /** 再玩一次：重新出题并清空本轮状态 */
  function restart() {
    if (!run) return
    clearTimer()
    lockRef.current = false
    finishedRef.current = false
    pushedRef.current = false
    setQuestions(
      run.questions ? shuffleQuestions(run.questions) : buildQuestions(run.unitId, run.count),
    )
    setIndex(0)
    setInput('')
    setPicked('')
    setPhase('answer')
    setStreak(0)
    setCorrectCount(0)
    setWrong([])
    rightRef.current = []
    setWasRight(false)
    dispatch({ type: 'startQuiz', run })
  }

  function backToTown() {
    clearTimer()
    // 没结算就退出：棋子退回掷骰前的位置，这一步也不算数。
    // 否则落到答题格后一键退出就能接着掷骰，靠反复刷圈白拿零花钱。
    if (!result) dispatch({ type: 'abandonQuiz' })
    dispatch({ type: 'closeResult' })
    dispatch({ type: 'go', scene: 'town' })
  }

  // 没有题目或没有答题配置时，只留一个回小镇的出口
  if (!run || total === 0 || !question) {
    return (
      <div className="screen quiz-screen">
        <div className="panel quiz-empty">
          <p>这个关卡还没有题目，先回小镇逛逛吧。</p>
          <button type="button" className="btn btn--primary" onClick={backToTown}>
            回小镇
          </button>
        </div>
      </div>
    )
  }

  // 整轮结算
  if (phase === 'settle' && result) {
    const starCount = stars(result.correct, result.total)
    const title = result.retry
      ? result.correct === result.total
        ? '错题全消灭！'
        : '又改对几道！'
      : starCount === 3
        ? '满星通关！'
        : starCount === 2
          ? '闯关成功！'
          : starCount === 1
            ? '过关啦！'
            : '再试一次吧'

    return (
      <div className="screen quiz-screen">
        <QuizTopBar index={index} total={total} streak={streak} coins={state.save.player.coins} onExit={backToTown} />

        <div className="quiz-settle">
          {result.perfect && (
            <div className="quiz-confetti" aria-hidden="true">
              {confetti.map((piece, i) => (
                <span
                  key={i}
                  style={{
                    left: `${piece.left}%`,
                    width: piece.size,
                    height: piece.round ? piece.size : piece.size * 1.6,
                    background: piece.color,
                    borderRadius: piece.round ? '50%' : 3,
                    animationDelay: `${piece.delay}s`,
                    animationDuration: `${piece.duration}s`,
                  }}
                />
              ))}
            </div>
          )}

          <div className="panel quiz-result">
            <div className="quiz-stars" role="img" aria-label={`${starCount} 颗星`}>
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`quiz-star${n <= starCount ? ' is-on' : ''}`}
                  style={{ animationDelay: `${(n - 1) * 0.12}s` }}
                >
                  <Icon name="star" size={56} />
                </span>
              ))}
            </div>

            <h2 className="quiz-result-title">{title}</h2>
            <p className="quiz-result-sub">
              {run.cellName} · 答对 {result.correct}/{result.total} 题
            </p>
            <div className="quiz-result-coins">
              <Icon name="coin" size={18} /> +{result.coins}
            </div>

            {result.wrong.length > 0 ? (
              <div className="quiz-result-wrong">
                <div className="quiz-result-wrong-title">这轮错题 {result.wrong.length} 道，已经收进错题本</div>
                <ul className="quiz-wrong-list">
                  {result.wrong.slice(0, 5).map((q, i) => (
                    <li key={`${q.tag}-${i}`} className="quiz-wrong-item">
                      {i + 1}. {plainText(q.html)} → <b>{q.answer}</b>
                    </li>
                  ))}
                </ul>
                {result.wrong.length > 5 && (
                  <div className="quiz-wrong-more">还有 {result.wrong.length - 5} 道，去错题本看看吧</div>
                )}
              </div>
            ) : (
              <div className="quiz-result-perfect">全部答对，太厉害了！</div>
            )}

            <div className="quiz-result-actions">
              <button type="button" className="btn btn--primary" onClick={restart}>
                再玩一次
              </button>
              <button type="button" className="btn" onClick={backToTown}>
                回小镇
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 结算中但 result 尚未落到状态里（实际不会停留，兜底避免白屏）
  if (phase === 'settle') {
    return (
      <div className="screen quiz-screen">
        <QuizTopBar index={index} total={total} streak={streak} coins={state.save.player.coins} onExit={backToTown} />
        <div className="panel quiz-empty">
          <p>正在结算这一轮的奖励…</p>
        </div>
      </div>
    )
  }

  // 数字题题干短时放大字号，更像口算卡片
  const bigStem = question.inputType === 'number' && plainText(question.html).length <= 20

  return (
    <div className="screen quiz-screen">
      <QuizTopBar index={index} total={total} streak={streak} coins={state.save.player.coins} onExit={backToTown} />

      <main
        className={`panel quiz-card${
          phase === 'feedback' ? (wasRight ? ' quiz-card--right' : ' quiz-card--wrong') : ''
        }`}
      >
        <div className="quiz-stem-wrap">
          <div
            className={`quiz-stem${bigStem ? ' quiz-stem--big' : ''}`}
            dangerouslySetInnerHTML={{ __html: question.html }}
          />
        </div>

        <div className="quiz-answers">
          {question.inputType === 'choice' ? (
            <div className={`quiz-choices${question.row ? ' quiz-choices--row' : ''}`}>
              {(question.options ?? []).map((option) => {
                let cls = 'quiz-choice'
                if (phase !== 'answer') {
                  if (isCorrect(option, question.answer)) cls += ' is-right'
                  else if (option === picked) cls += ' is-wrong'
                }
                return (
                  <button
                    key={option}
                    type="button"
                    className={cls}
                    disabled={phase !== 'answer'}
                    onClick={() => {
                      setPicked(option)
                      submit(option)
                    }}
                  >
                    {option}
                  </button>
                )
              })}
            </div>
          ) : (
            <form
              className="quiz-input-row"
              onSubmit={(e) => {
                e.preventDefault()
                submit(input)
              }}
            >
              <div
                className={`quiz-field${
                  phase === 'feedback' ? (wasRight ? ' is-right' : ' is-wrong') : ''
                }`}
              >
                <input
                  ref={inputRef}
                  className={`quiz-input${question.inputType === 'text' ? ' quiz-input--text' : ''}`}
                  value={input}
                  disabled={phase !== 'answer'}
                  inputMode={question.inputType === 'number' ? 'decimal' : 'text'}
                  autoComplete="off"
                  enterKeyHint="done"
                  aria-label="答案"
                  placeholder="在这里输入"
                  onChange={(e) => {
                    const next = e.target.value
                    // 数字题只留数字和常见符号，避免误按到字母
                    if (question.inputType === 'number' && !/^[0-9.,\-+\s]*$/.test(next)) return
                    setInput(next.slice(0, 20))
                  }}
                />
                {question.suffix && <span className="quiz-suffix">{question.suffix}</span>}
              </div>
              <button
                type="submit"
                className="btn btn--primary quiz-submit"
                disabled={phase !== 'answer' || input.trim() === ''}
              >
                确认
              </button>
            </form>
          )}

          {phase === 'feedback' && wasRight && (
            <div className="quiz-feedback quiz-feedback--right" aria-live="polite">
              <span className="quiz-feedback-emoji">🎉</span>
              <span>答对啦！</span>
              {streak >= 3 && <span className="quiz-streak-note">连对 {streak} 题</span>}
            </div>
          )}

          {phase === 'feedback' && !wasRight && (
            <div className="quiz-feedback quiz-feedback--wrong" aria-live="polite">
              <div className="quiz-feedback-title">差一点点～</div>
              <div className="quiz-answer-line">
                正确答案：<b>{question.answer}</b>
              </div>
              <div className="quiz-explain">{question.explain}</div>
              <button type="button" className="btn btn--primary quiz-next-btn" onClick={continueAfterWrong}>
                我明白了
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
