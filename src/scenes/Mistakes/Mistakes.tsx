import { useGame } from '../../game/state'
import type { Question } from '../../game/types'
import './Mistakes.css'
import Icon from '../../components/Icon'

/** 一次重练最多带这么多题，避免一口气做太久 */
const RETRY_LIMIT = 12

/** 题干去标签，内联 SVG 压成「图」 */
function plain(html: string): string {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, '（图）')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 错题优先按「错得多」排，同次数按最近出错排 */
function sortWrong(list: { q: Question; count: number; lastAt: number }[]) {
  return list.slice().sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
}

export default function Mistakes() {
  const { state, dispatch } = useGame()
  const book = state.save.quiz.wrongBook
  const sorted = sortWrong(book)
  const retryQuestions = sorted.slice(0, RETRY_LIMIT).map((it) => it.q)

  function backToTown() {
    dispatch({ type: 'go', scene: 'town' })
  }

  function startRetry() {
    if (retryQuestions.length === 0) return
    dispatch({
      type: 'startQuiz',
      run: {
        cellId: -1,
        cellName: '错题重练',
        unitId: 'retry',
        count: retryQuestions.length,
        bonus: 1,
        retry: true,
        questions: retryQuestions,
      },
    })
  }

  return (
    <div className="screen mistakes-screen">
      <header className="topbar">
        <button type="button" className="btn btn--ghost btn--sm" onClick={backToTown}>
          ← 回小镇
        </button>
        <span className="spacer" />
        <h1 className="mistakes-title">
          <Icon name="mistakes" size={22} /> 错题本
        </h1>
        <span className="spacer" />
        <span className="pill">
          <Icon name="coin" size={18} /> <b>{state.save.player.coins}</b>
        </span>
      </header>

      <div className="mistakes-body">
        {sorted.length === 0 ? (
          <div className="panel mistakes-empty">
            <span aria-hidden="true">🌱</span>
            <p>还没有错题，继续保持！</p>
          </div>
        ) : (
          <>
            <div className="mistakes-toolbar">
              <span className="mistakes-count">
                共 <b>{sorted.length}</b> 道错题
              </span>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={startRetry}
                disabled={retryQuestions.length === 0}
              >
                重练 {retryQuestions.length} 道
              </button>
            </div>

            <ul className="mistakes-list">
              {sorted.map((item, i) => (
                <li key={`${item.q.tag}-${i}`} className="mistakes-item">
                  <div className="mistakes-index">{i + 1}</div>
                  <div className="mistakes-main">
                    <p className="mistakes-stem">{plain(item.q.html)}</p>
                    <p className="mistakes-answer">
                      正确答案：<b>{item.q.answer}</b>
                      <span className="mistakes-tag">{item.q.tag}</span>
                    </p>
                  </div>
                  <div className="mistakes-times">
                    错 <b>{item.count}</b> 次
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <p className="mistakes-hint">重练答对的题会自动从错题本里消失。</p>
    </div>
  )
}
