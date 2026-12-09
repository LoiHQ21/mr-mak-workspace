import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../desktop/client'
import { entityHash } from '../lib/route'
import type { WorkspaceEntity } from '../types'
import type { CardTemplate } from '../../desktop/service/card-schema.mjs'
import '../styles/editable-cards.css'

const templates: { value: CardTemplate; name: string; about: string }[] = [
  { value: 'gallery', name: 'Gallery', about: 'Images, reference notes and saved prompts.' },
  { value: 'research', name: 'Research', about: 'Findings, source links and decisions.' },
  { value: 'board', name: 'Board', about: 'Stages and tasks for a project, with an agent chat per task.' },
]

function NewCardDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(''), [template, setTemplate] = useState<CardTemplate>('gallery')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close() }, [])
  async function create() {
    if (busy || !title.trim()) return
    setBusy(true); setError('')
    try {
      const { entity } = await api<{ entity: WorkspaceEntity }>('/workspace/cards', { title, template })
      window.dispatchEvent(new Event('mrmak-workspace-changed')); location.hash = entityHash(entity.id)
      onClose()
    } catch (error) { setError(error instanceof Error ? error.message : String(error)); setBusy(false) }
  }
  return createPortal(<dialog ref={dialog} className="new-card-dialog" aria-label="New Workspace card" onCancel={event => { event.preventDefault(); if (!busy) onClose() }} onKeyDown={event => event.stopPropagation()}><form onSubmit={event => { event.preventDefault(); void create() }}>
    <div className="new-card-heading"><div><span>Create in Workspace</span><h2>A place for your next idea.</h2></div><button type="button" aria-label="Close new card" disabled={busy} onClick={onClose}>×</button></div>
    <label>Card title<input autoFocus required maxLength={200} placeholder="Character references, tool research, project board…" value={title} disabled={busy} onChange={event => setTitle(event.target.value)} /></label>
    <fieldset disabled={busy} className="new-card-templates"><legend>Choose a starting view</legend>{templates.map(option => <label key={option.value} className={template === option.value ? 'selected' : ''}><input type="radio" name="template" value={option.value} checked={template === option.value} onChange={() => setTemplate(option.value)} /><strong>{option.name}</strong><span>{option.about}</span></label>)}</fieldset>
    <p className="new-card-hint">Edit it yourself or ask your agent to update it. You can switch views later.</p>
    {error && <p className="card-error" role="alert">{error}</p>}
    <footer><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="card-primary" disabled={busy || !title.trim()}>{busy ? 'Creating…' : 'Create card'}</button></footer>
  </form></dialog>, document.body)
}

export default function NewCard() {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  return <><button ref={button} className="new-card-button" onClick={() => setOpen(true)}>+ New card</button>{open && <NewCardDialog onClose={() => { setOpen(false); button.current?.focus() }} />}</>
}
