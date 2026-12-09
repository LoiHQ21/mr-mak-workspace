import { useEffect, useRef, useState, type DragEvent } from 'react'
import { api, isDesktop, onServiceEvent, uploadCardImage } from '../desktop/client'
import { CARD_MAX_ITEMS, CARD_MAX_STAGES, cardStatuses, defaultBoardStages, validateCard, validateCardDraft, type CardDocument, type CardItem, type CardStage } from '../../desktop/service/card-schema.mjs'
import type { AgentId, ChatSession } from '../desktop/types'
import CardContent from './CardContent'
import type { BoardActions } from './BoardContent'
import { boardStatusLabels, statusLabels } from '../lib/card-labels'

interface Snapshot { document: CardDocument; revision: string; warning?: string }
interface EditorState { saved: Snapshot | null; draft: CardDocument | null; latest: Snapshot | null; editing: boolean; saving: boolean; message: string; error: string }
const changed = (state: EditorState) => !!state.saved && JSON.stringify(state.draft) !== JSON.stringify(state.saved.document)
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

export default function EditableCard({ url, entityId, step }: { url: string; entityId: string; step: number }) {
  const route = `/workspace/cards/${encodeURIComponent(entityId)}/${step}`
  const draftKey = `mrmak.card-draft.${entityId}.${step}`
  const [state, setState] = useState<EditorState>({ saved: null, draft: null, latest: null, editing: false, saving: false, message: '', error: '' })
  const [removed, setRemoved] = useState<{ item: CardItem; index: number } | null>(null)
  const mutation = useRef(0)
  const scroller = useRef<HTMLElement>(null)
  const dragged = useRef<string | null>(null)
  const dirty = changed(state)
  useEffect(() => { scroller.current?.scrollTo(0, 0) }, [state.editing])
  useEffect(() => {
    let current = true, loading = false
    async function load() {
      if (loading || mutation.current % 2 || document.visibilityState === 'hidden') return
      const generation = mutation.current
      loading = true
      try {
        let snapshot: Snapshot
        if (isDesktop) snapshot = await api<Snapshot>(route)
        else {
          const response = await fetch(url, { cache: 'no-store' })
          if (!response.ok) throw new Error(`This card is unavailable (${response.status}).`)
          snapshot = { document: validateCard(await response.json()), revision: '' }
        }
        validateCard(snapshot.document)
        if (!current || generation !== mutation.current) return
        setState(previous => {
          if (previous.saving || generation !== mutation.current) return previous
          if (!previous.saved) {
            let recovery: { document: CardDocument; revision: string } | null = null
            if (isDesktop) {
              try { const stored = JSON.parse(sessionStorage.getItem(draftKey) || 'null'); if (stored?.document && typeof stored.revision === 'string') recovery = { document: validateCardDraft(stored.document), revision: stored.revision } } catch { /* A malformed recovery draft never replaces a valid source. */ }
            }
            return { ...previous, saved: recovery && recovery.revision !== snapshot.revision ? { ...snapshot, revision: recovery.revision } : snapshot, draft: recovery?.document || snapshot.document, latest: recovery && recovery.revision !== snapshot.revision ? snapshot : null, editing: !!recovery, message: recovery ? 'Recovered your unsaved draft.' : '', error: '' }
          }
          if (changed(previous)) return { ...previous, latest: snapshot.revision !== previous.saved.revision ? snapshot : null }
          return { ...previous, saved: snapshot, draft: snapshot.document, latest: null, error: '' }
        })
      } catch (error) { if (current && generation === mutation.current) setState(previous => ({ ...previous, error: errorText(error) })) }
      finally { loading = false }
    }
    void load()
    const timer = window.setInterval(() => void load(), 5000)
    const refresh = () => void load()
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh)
    const off = onServiceEvent(event => { if (event.type === 'workspace-changed') void load() })
    return () => { current = false; clearInterval(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); off() }
  }, [route, url, draftKey])
  useEffect(() => {
    if (!isDesktop || !state.saved) return
    try { if (dirty) sessionStorage.setItem(draftKey, JSON.stringify({ document: state.draft, revision: state.saved.revision })); else sessionStorage.removeItem(draftKey) } catch { /* Keep the live draft even if session storage is full. */ }
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, state.draft, state.saved, draftKey])
  function edit(update: (document: CardDocument) => CardDocument) {
    setState(previous => previous.draft && !previous.saving ? { ...previous, draft: update(previous.draft), message: '', error: '' } : previous)
  }
  const itemEdit = (id: string, patch: Partial<CardItem>) => edit(document => ({ ...document, items: document.items.map(item => item.id === id ? { ...item, ...patch } : item) }))
  function add() { edit(document => ({ ...document, items: [...document.items, { id: crypto.randomUUID(), title: document.template === 'board' ? 'Untitled task' : 'Untitled entry', body: '', status: 'idea', ...(document.template === 'board' && document.stages?.length ? { stage: document.stages[0].id } : {}) }] })); setState(previous => ({ ...previous, editing: true })) }
  // A board always has stages. They stay in the file when the view changes.
  const setTemplate = (template: CardDocument['template']) => edit(document => ({ ...document, template, ...(template === 'board' && !document.stages?.length ? { stages: defaultBoardStages() } : {}) }))
  const stagesEdit = (update: (stages: CardStage[]) => CardStage[]) => edit(document => {
    const stages = update(document.stages || [])
    // A task of a removed stage returns to the first stage.
    return { ...document, stages, items: document.items.map(item => { if (!item.stage || stages.some(stage => stage.id === item.stage)) return item; const rest = { ...item }; delete rest.stage; return rest }) }
  })
  function moveStage(id: string, to: number) {
    stagesEdit(stages => { const next = [...stages], index = next.findIndex(stage => stage.id === id); if (index < 0 || to < 0 || to >= next.length) return stages; next.splice(to, 0, next.splice(index, 1)[0]); return next })
  }
  function move(id: string, to: number) {
    edit(document => { const items = [...document.items], index = items.findIndex(item => item.id === id); if (index < 0 || to < 0 || to >= items.length) return document; items.splice(to, 0, items.splice(index, 1)[0]); return { ...document, items } })
  }
  function dragStart(event: DragEvent, id: string) {
    dragged.current = id
    event.dataTransfer.setData('text/plain', id)
    event.dataTransfer.effectAllowed = 'move'
  }
  function dragOver(event: DragEvent) {
    // WebKit hides custom MIME data during dragover. Accept only a drag that
    // started in this editor, tracked locally; never interpret an external drop.
    if (dragged.current && !state.saving) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }
  }
  function drop(event: DragEvent, index: number) {
    const id = dragged.current
    if (id && !state.saving) { event.preventDefault(); move(id, index) }
    dragged.current = null
  }
  const save = () => { if (dirty && state.draft) void commit(state.draft) }
  // Board controls in Preview save at once. They wait while a draft is open.
  const quiet = !!state.saved && !dirty && !state.saving && !state.latest
  const boardChange = (update: (document: CardDocument) => CardDocument) => { if (quiet && !(mutation.current % 2)) void commit(update(state.saved!.document)) }
  async function boardStart(itemId: string, options: { agent: AgentId; cwd?: string }) {
    if (!quiet || mutation.current % 2) throw new Error('Save or discard your draft before starting a chat.')
    mutation.current++
    try {
      const result = await api<{ session: ChatSession; card: Snapshot | null; warning?: string }>(`${route}/tasks/${encodeURIComponent(itemId)}/start`, { ...options, revision: state.saved!.revision })
      setState(previous => ({ ...previous, ...(result.card ? { saved: result.card, draft: result.card.document, latest: null } : {}), message: result.warning || 'Chat started', error: '' }))
      window.dispatchEvent(new Event('mrmak-workspace-changed'))
    } finally { mutation.current++ }
  }
  const board: BoardActions = { entityId, step, disabled: !quiet, change: boardChange, start: boardStart }
  async function commit(next: CardDocument) {
    if (!state.saved || state.saving || mutation.current % 2 || state.latest) return
    try { validateCard(next) } catch (error) { setState(previous => ({ ...previous, error: errorText(error) })); return }
    mutation.current++
    setState(previous => ({ ...previous, draft: next, saving: true, error: '', message: '' }))
    try {
      const saved = await api<Snapshot>(route, { document: next, revision: state.saved.revision }, 'PUT')
      // Clear recovery synchronously: a navigation immediately after Save must not resurrect it.
      try { sessionStorage.removeItem(draftKey) } catch { /* Storage is optional. */ }
      setState(previous => ({ ...previous, saved, draft: saved.document, latest: null, saving: false, message: saved.warning || 'Saved', error: '' }))
      setRemoved(null); window.dispatchEvent(new Event('mrmak-workspace-changed'))
    } catch (error) {
      setState(previous => ({ ...previous, saving: false, error: errorText(error) }))
      try { const latest = await api<Snapshot>(route); setState(previous => ({ ...previous, latest: latest.revision !== previous.saved?.revision ? latest : null })) } catch { /* The draft remains available while offline. */ }
    } finally { mutation.current++ }
  }
  async function image(id: string, file: File) {
    if (state.saving || mutation.current % 2) return
    mutation.current++
    setState(previous => ({ ...previous, saving: true, error: '' }))
    try {
      const result = await uploadCardImage(entityId, step, file)
      setState(previous => ({ ...previous, saving: false, draft: previous.draft && { ...previous.draft, items: previous.draft.items.map(item => item.id === id ? { ...item, image: result.image } : item) }, message: 'Image added to your draft. Save when ready.' }))
    } catch (error) { setState(previous => ({ ...previous, saving: false, error: errorText(error) })) }
    finally { mutation.current++ }
  }
  const latest = state.latest
  if (!state.draft) return <div className="report-loading" role={state.error ? 'alert' : 'status'}>{state.error || 'Opening card…'}</div>
  const card = state.draft
  const isBoard = card.template === 'board', stages = card.stages || []
  return <section ref={scroller} className="editable-card" aria-label={`Editable card: ${card.title}`} onKeyDown={event => { if (isDesktop && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save() } }}>
    <div className="card-editor-toolbar">
      {isDesktop ? <div className="card-mode-buttons" aria-label="Card mode"><button aria-pressed={!state.editing} disabled={state.saving} onClick={() => setState(previous => ({ ...previous, editing: false }))}>Preview</button><button aria-pressed={state.editing} disabled={state.saving} onClick={() => setState(previous => ({ ...previous, editing: true }))}>Edit</button></div> : <span className="card-readonly">Open the desktop app to edit this card.</span>}
      <span className="card-save-status" role="status">{state.saving ? 'Saving…' : dirty ? 'Unsaved draft' : state.message || 'Up to date'}</span>
      {isDesktop && <><button disabled={!dirty || state.saving} onClick={() => { mutation.current += 2; setState(previous => ({ ...previous, saved: previous.latest || previous.saved, draft: (previous.latest || previous.saved)!.document, latest: null, message: 'Draft discarded.', error: '' })); setRemoved(null) }}>Discard</button><button className="card-primary" disabled={!dirty || state.saving || !!latest} onClick={save}>Save</button></>}
    </div>
    {state.error && <p className="card-feedback card-error" role="alert">{state.error}</p>}
    {state.message && dirty && <p className="card-feedback">{state.message}</p>}
    {latest && <div className="card-conflict" role="alert"><strong>This card changed while you were editing.</strong><p>Your draft is kept. Compare it with the latest version below before choosing which content to keep.</p><details><summary>Review latest version</summary><CardContent document={latest.document} baseUrl={url} /></details><button disabled={state.saving} onClick={() => { mutation.current += 2; setState(previous => ({ ...previous, saved: latest, draft: latest.document, latest: null, message: 'Loaded the latest version.', error: '' })); setRemoved(null) }}>Discard my draft and load latest</button><button onClick={() => { const link = document.createElement('a'), objectUrl = URL.createObjectURL(new Blob([JSON.stringify(card, null, 2)], { type: 'application/json' })); link.href = objectUrl; link.download = 'recovered-draft.card.json'; link.click(); setTimeout(() => URL.revokeObjectURL(objectUrl), 1000) }}>Download my draft</button></div>}
    {state.editing && isDesktop ? <fieldset className="card-editor-form" disabled={state.saving}>
      <legend className="sr-only">Edit card content</legend>
      <div className="card-document-fields"><label>Page title<input maxLength={200} value={card.title} onChange={event => edit(document => ({ ...document, title: event.target.value }))} /></label><label>View<select aria-label="View" value={card.template} onChange={event => setTemplate(event.target.value as CardDocument['template'])}><option value="gallery">Gallery</option><option value="research">Research</option><option value="board">Board</option></select></label><label className="card-wide-field">Introduction <small>Markdown supported</small><textarea rows={3} maxLength={20000} value={card.summary || ''} onChange={event => edit(document => ({ ...document, summary: event.target.value }))} /></label></div>
      {isBoard && <><div className="card-editor-section-heading"><h2>Stages <span>{stages.length}</span></h2><button type="button" onClick={() => stagesEdit(current => [...current, { id: crypto.randomUUID(), name: 'New stage' }])} disabled={stages.length >= CARD_MAX_STAGES}>+ Add stage</button></div>
      <ol className="card-stage-editor">{stages.map((stage, index) => <li key={stage.id}><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><input aria-label={`Stage ${index + 1} name`} maxLength={80} value={stage.name} onChange={event => stagesEdit(current => current.map(entry => entry.id === stage.id ? { ...entry, name: event.target.value } : entry))} /><button type="button" disabled={index === 0} onClick={() => moveStage(stage.id, index - 1)} aria-label={`Move stage ${stage.name} earlier`}>↑</button><button type="button" disabled={index === stages.length - 1} onClick={() => moveStage(stage.id, index + 1)} aria-label={`Move stage ${stage.name} later`}>↓</button><button type="button" className="card-remove" disabled={stages.length === 1} onClick={() => stagesEdit(current => current.filter(entry => entry.id !== stage.id))} aria-label={`Remove stage ${stage.name}`}>Remove</button></li>)}</ol></>}
      <div className="card-editor-section-heading"><h2>{isBoard ? 'Tasks' : 'Entries'} <span>{card.items.length}</span></h2><button onClick={add} disabled={card.items.length >= CARD_MAX_ITEMS}>{isBoard ? '+ Add task' : '+ Add entry'}</button></div>
      {card.items.length > 1 && <div className="card-entry-order" aria-label="Entry order">{card.items.map((item, index) => <button key={item.id} type="button" draggable aria-label={`Reorder ${item.title}`} onDragStart={event => dragStart(event, item.id)} onDragEnd={() => { dragged.current = null }} onDragOver={dragOver} onDrop={event => drop(event, index)}>{index + 1}<span>{item.title}</span><span aria-hidden="true">⠿</span></button>)}</div>}
      {removed && <div className="card-undo" role="status">Entry removed from this draft. <button onClick={() => { edit(document => { const items = [...document.items]; items.splice(Math.min(removed.index, items.length), 0, removed.item); return { ...document, items } }); setRemoved(null) }}>Undo remove</button></div>}
      <div className="card-editor-entries">{card.items.map((item, index) => <fieldset className="card-entry-editor" key={item.id} aria-label={`Entry ${index + 1}`} data-entry-id={item.id} onDragOver={dragOver} onDrop={event => drop(event, index)}>
        <legend>{String(index + 1).padStart(2, '0')} · {item.title || 'Entry'}</legend>
        <div className="card-entry-actions"><button type="button" className="card-drag-handle" draggable onDragStart={event => dragStart(event, item.id)} onDragEnd={() => { dragged.current = null }} aria-label={`Drag ${item.title} to reorder`}>⠿ <span>Drag to reorder</span></button><button type="button" disabled={index === 0} onClick={() => move(item.id, index - 1)} aria-label={`Move ${item.title} up`}>↑</button><button type="button" disabled={index === card.items.length - 1} onClick={() => move(item.id, index + 1)} aria-label={`Move ${item.title} down`}>↓</button><button type="button" className="card-remove" onClick={() => { setRemoved({ item, index }); edit(document => ({ ...document, items: document.items.filter(entry => entry.id !== item.id) })) }}>Remove</button></div>
        <div className="card-entry-fields"><label>Entry title<input maxLength={200} value={item.title} onChange={event => itemEdit(item.id, { title: event.target.value })} /></label><label>Status<select aria-label="Status" value={item.status || (isBoard ? 'idea' : '')} onChange={event => itemEdit(item.id, { status: event.target.value ? event.target.value as CardItem['status'] : undefined })}>{!isBoard && <option value="">No status</option>}{cardStatuses.map(status => <option key={status} value={status}>{(isBoard ? boardStatusLabels : statusLabels)[status]}</option>)}</select></label>{isBoard && <label>Stage<select aria-label="Stage" value={item.stage && stages.some(stage => stage.id === item.stage) ? item.stage : stages[0]?.id || ''} onChange={event => itemEdit(item.id, { stage: event.target.value })}>{stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>}<label className="card-wide-field">Notes <small>Markdown supported</small><textarea rows={4} maxLength={40000} value={item.body || ''} onChange={event => itemEdit(item.id, { body: event.target.value })} /></label><label>Source URL<input type="url" placeholder="https://" maxLength={2000} value={item.url || ''} onChange={event => itemEdit(item.id, { url: event.target.value })} /></label><label>Link label<input placeholder="Source" maxLength={120} value={item.linkLabel || ''} onChange={event => itemEdit(item.id, { linkLabel: event.target.value })} /></label></div>
        <details className="card-entry-extras" open={!!item.image || card.template === 'gallery'}><summary>Image and prompt</summary>{item.image && <div className="card-edit-image"><img src={new URL(item.image, new URL(url, location.href)).href} alt={item.alt || item.title} /><button onClick={() => itemEdit(item.id, { image: '', alt: '' })}>Remove image</button></div>}<label className="card-upload">{item.image ? 'Replace image' : 'Add image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => { const file = event.target.files?.[0]; if (file) void image(item.id, file); event.target.value = '' }} /></label><label>Image description<input maxLength={500} value={item.alt || ''} onChange={event => itemEdit(item.id, { alt: event.target.value })} /></label><label>Prompt<textarea rows={4} maxLength={40000} value={item.prompt || ''} onChange={event => itemEdit(item.id, { prompt: event.target.value })} /></label></details>
      </fieldset>)}</div>
      {!card.items.length && <div className="card-empty"><p>{isBoard ? 'Add the first task of this project.' : 'Add a reference, an idea or a research finding.'}</p><button className="card-primary" onClick={add}>{isBoard ? 'Add first task' : 'Add first entry'}</button></div>}
    </fieldset> : <><CardContent document={card} baseUrl={url} board={isDesktop ? board : undefined} />{isDesktop && !isBoard && !card.items.length && <div className="card-empty-action"><button className="card-primary" onClick={add}>Add first entry</button></div>}</>}
  </section>
}
