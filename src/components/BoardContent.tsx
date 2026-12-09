import { useEffect, useRef, useState, type DragEvent } from 'react'
import { api, useDesktop } from '../desktop/client'
import type { AgentId, ChatSession, RecentProject } from '../desktop/types'
import { CARD_MAX_ITEMS, cardSourceUrl, cardStatuses, stageOf, type CardDocument, type CardItem, type CardStage, type CardStatus } from '../../desktop/service/card-schema.mjs'
import { MarkdownView } from './MarkdownDocument'
import { ZoomImage } from './ImagePreview'
import { boardStatusLabels } from '../lib/card-labels'

/** Present only in the desktop preview. Every change is saved at once. */
export interface BoardActions {
  entityId: string
  step: number
  /** True while a draft is unsaved or a save is running. */
  disabled: boolean
  change: (update: (document: CardDocument) => CardDocument) => void
  start: (itemId: string, options: { agent: AgentId; cwd?: string }) => Promise<void>
}

// Only these CLIs accept a first message when a chat opens.
const startAgents: AgentId[] = ['claude', 'codex']
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

function chatState(session: ChatSession) {
  if (!session.open) return { label: 'Chat closed · kept in History', tone: 'closed' }
  if (session.activity === 'working') return { label: 'Agent is working', tone: 'working' }
  if (session.activity === 'waiting') return { label: 'Waiting for your answer', tone: 'waiting' }
  if (session.unread || session.attention) return { label: 'Finished · unread reply', tone: 'waiting' }
  return { label: 'Chat open · idle', tone: 'idle' }
}

function TaskChat({ item, actions }: { item: CardItem; actions: BoardActions }) {
  const { sessions, agents, settings, repo } = useDesktop()
  const available = agents.filter(agent => startAgents.includes(agent.id) && agent.available)
  const folderKey = `mrmak.board-folder.${actions.entityId}`
  const [choosing, setChoosing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [agent, setAgent] = useState<AgentId | ''>('')
  const [cwd, setCwd] = useState(() => { try { return localStorage.getItem(folderKey) || '' } catch { return '' } })
  const [projects, setProjects] = useState<RecentProject[] | null>(null)
  useEffect(() => {
    if (!choosing || projects) return
    let alive = true
    api<RecentProject[]>('/recent-projects').then(value => { if (alive) setProjects(value) }).catch(() => { if (alive) setProjects([]) })
    return () => { alive = false }
  }, [choosing, projects])
  const linked = sessions
    .filter(session => session.task?.entityId === actions.entityId && session.task.step === actions.step && session.task.itemId === item.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const latest = linked[0]
  const selectedAgent = agent || (available.some(entry => entry.id === settings.defaultAgent) ? settings.defaultAgent : available[0]?.id) || ''
  const folders = [...(projects || [])]
  if (cwd && !folders.some(project => project.path === cwd)) folders.push({ path: cwd, name: cwd.split(/[\\/]/).filter(Boolean).pop() || cwd, sources: ['mrmak'], pinned: false, lastUsedAt: null })
  async function open(session: ChatSession) {
    setBusy(true); setError('')
    try { await api(`/sessions/${session.id}/${session.open ? 'focus' : 'resume'}`, {}) }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  async function start() {
    if (!selectedAgent || busy) return
    setBusy(true); setError('')
    try {
      try { if (cwd) localStorage.setItem(folderKey, cwd); else localStorage.removeItem(folderKey) } catch { /* The choice simply is not remembered. */ }
      await actions.start(item.id, { agent: selectedAgent, cwd: cwd || undefined })
      setChoosing(false)
    } catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  const state = latest && chatState(latest)
  return <div className="board-chat">
    {state && <p className={`board-chat-state tone-${state.tone}`} role="status"><span aria-hidden="true" />{state.label}{linked.length > 1 && <small> · {linked.length} chats</small>}</p>}
    {!choosing && <div className="board-chat-buttons">
      {latest && <button type="button" disabled={busy} onClick={() => void open(latest)}>Open chat</button>}
      <button type="button" className={latest ? '' : 'card-primary'} disabled={busy || actions.disabled} title={actions.disabled ? 'Save or discard your draft first' : undefined} onClick={() => { setChoosing(true); setError('') }}>{latest ? 'New chat' : 'Start chat'}</button>
    </div>}
    {choosing && <div className="board-chat-start" role="group" aria-label={`Start a chat for ${item.title}`}>
      {available.length ? <>
        <label>Agent<select aria-label="Agent" value={selectedAgent} disabled={busy} onChange={event => setAgent(event.target.value as AgentId)}>{available.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
        <label>Project folder<select aria-label="Project folder" value={cwd} disabled={busy} onChange={event => setCwd(event.target.value)}><option value="">This Workspace</option>{folders.filter(project => project.path !== repo).map(project => <option key={project.path} value={project.path} title={project.path}>{project.name}</option>)}</select></label>
        <p className="board-chat-hint">The agent reads this task from the board and reports back on it.</p>
      </> : <p className="board-chat-hint">Install and sign in to Claude Code or Codex to start a chat from a task.</p>}
      <div className="board-chat-buttons"><button type="button" disabled={busy} onClick={() => setChoosing(false)}>Cancel</button>{available.length > 0 && <button type="button" className="card-primary" disabled={busy || actions.disabled} onClick={() => void start()}>{busy ? 'Starting…' : 'Start'}</button>}</div>
    </div>}
    {error && <p className="card-error" role="alert">{error}</p>}
  </div>
}

function AddTask({ stage, actions, full }: { stage: CardStage; actions: BoardActions; full: boolean }) {
  const [title, setTitle] = useState('')
  const add = () => {
    const value = title.trim()
    if (!value || actions.disabled || full) return
    actions.change(document => ({ ...document, items: [...document.items, { id: crypto.randomUUID(), title: value, status: 'idea', stage: stage.id }] }))
    setTitle('')
  }
  return <form className="board-add" onSubmit={event => { event.preventDefault(); add() }}>
    <input aria-label={`New task in ${stage.name}`} placeholder="Add a task…" maxLength={200} value={title} disabled={full} onChange={event => setTitle(event.target.value)} />
    <button type="submit" disabled={!title.trim() || actions.disabled || full}>Add</button>
  </form>
}

export default function BoardContent({ document, baseUrl, actions }: { document: CardDocument; baseUrl: string; actions?: BoardActions }) {
  const base = new URL(baseUrl, window.location.href).href
  const stages = document.stages || []
  const dragged = useRef<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const done = document.items.filter(item => item.status === 'done').length
  const move = (id: string, stage: string) => actions?.change(current => ({ ...current, items: current.items.map(item => item.id === id ? { ...item, stage } : item) }))
  const setStatus = (id: string, status: CardStatus) => actions?.change(current => ({ ...current, items: current.items.map(item => item.id === id ? { ...item, status } : item) }))
  function dragOver(event: DragEvent, stage: string) {
    // Accept only a task dragged from this board, tracked locally.
    if (!dragged.current || actions?.disabled) return
    event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(stage)
  }
  function drop(event: DragEvent, stage: string) {
    const id = dragged.current
    dragged.current = null; setOver(null)
    if (!id || actions?.disabled) return
    event.preventDefault()
    const item = document.items.find(entry => entry.id === id)
    if (item && stageOf(document, item)?.id !== stage) move(id, stage)
  }
  return <article className="card-content card-template-board">
    <header className="card-document-heading">
      <div className="card-kicker"><span>Board</span><span>{document.items.length} {document.items.length === 1 ? 'task' : 'tasks'}</span>{document.items.length > 0 && <span>{done} done</span>}</div>
      <h1>{document.title}</h1>
      {document.summary && <div className="card-prose card-introduction"><MarkdownView text={document.summary} baseUrl={base} /></div>}
      {document.items.length > 0 && <div className="board-progress" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={document.items.length} aria-valuenow={done}><span style={{ width: `${(done / document.items.length) * 100}%` }} /></div>}
    </header>
    <div className="board-columns">
      {stages.map((stage, index) => {
        const tasks = document.items.filter(item => stageOf(document, item)?.id === stage.id)
        return <section key={stage.id} className={`board-column${over === stage.id ? ' drop-target' : ''}`} aria-label={`Stage: ${stage.name}`} data-stage-id={stage.id} onDragOver={event => dragOver(event, stage.id)} onDragLeave={() => setOver(current => current === stage.id ? null : current)} onDrop={event => drop(event, stage.id)}>
          <h2><span className="board-stage-number">{String(index + 1).padStart(2, '0')}</span>{stage.name}<span className="board-stage-count">{tasks.length}</span></h2>
          <div className="board-tasks">
            {tasks.map(item => <div className={`board-task status-${item.status || 'idea'}`} key={item.id} data-entry-id={item.id} draggable={!!actions && !actions.disabled} onDragStart={event => { dragged.current = item.id; event.dataTransfer.setData('text/plain', item.id); event.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => { dragged.current = null; setOver(null) }}>
              <div className="board-task-meta">
                {actions
                  ? <select aria-label={`Status of ${item.title}`} className={`board-status status-${item.status || 'idea'}`} value={item.status || 'idea'} disabled={actions.disabled} onChange={event => setStatus(item.id, event.target.value as CardStatus)}>{cardStatuses.map(status => <option key={status} value={status}>{boardStatusLabels[status]}</option>)}</select>
                  : <span className={`card-entry-status status-${item.status || 'idea'}`}>{boardStatusLabels[item.status || 'idea']}</span>}
                {actions && <span className="board-move"><button type="button" disabled={index === 0 || actions.disabled} aria-label={`Move ${item.title} to ${stages[index - 1]?.name || 'the previous stage'}`} title={index ? `Move to ${stages[index - 1].name}` : undefined} onClick={() => move(item.id, stages[index - 1].id)}>←</button><button type="button" disabled={index === stages.length - 1 || actions.disabled} aria-label={`Move ${item.title} to ${stages[index + 1]?.name || 'the next stage'}`} title={index < stages.length - 1 ? `Move to ${stages[index + 1].name}` : undefined} onClick={() => move(item.id, stages[index + 1].id)}>→</button></span>}
              </div>
              <h3>{item.title}</h3>
              {item.image && <div className="board-task-image"><ZoomImage src={new URL(item.image, base).href} alt={item.alt || item.title} /></div>}
              {(item.body || item.prompt || cardSourceUrl(item.url)) && <details className="board-task-brief"><summary>Brief</summary>
                {item.body && <div className="card-prose"><MarkdownView text={item.body} baseUrl={base} /></div>}
                {item.prompt && <pre>{item.prompt}</pre>}
                {cardSourceUrl(item.url) && <a className="card-source" href={cardSourceUrl(item.url)} target="_blank" rel="noopener noreferrer">{item.linkLabel || 'Source'} <span aria-hidden="true">↗</span></a>}
              </details>}
              {actions && <TaskChat item={item} actions={actions} />}
            </div>)}
            {!tasks.length && <p className="board-empty">No tasks in this stage.</p>}
          </div>
          {actions && <AddTask stage={stage} actions={actions} full={document.items.length >= CARD_MAX_ITEMS} />}
        </section>
      })}
    </div>
    {!stages.length && <p className="card-empty">This board has no stages yet. Add them in Edit.</p>}
  </article>
}
