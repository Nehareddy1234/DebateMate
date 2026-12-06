import { useCallback, useEffect, useRef, useState } from 'react'
import Dialog from './Dialog'
import Icon from './Icon'
import RecoveryNotice from './RecoveryNotice'

export default function HistoryView({ authFetch, onBack }) {
    const [items, setItems] = useState(null), [error, setError] = useState('')
    const [openId, setOpenId] = useState(null), [detail, setDetail] = useState(null), [detailLoading, setDetailLoading] = useState(false)
    const [search, setSearch] = useState(''), [deleteId, setDeleteId] = useState(null), [deleting, setDeleting] = useState(false)
    const generation = useRef(0)
    const load = useCallback(async () => {
        setError('')
        try { const response = await authFetch('/transcripts'); if (!response.ok) throw new Error(); const data = await response.json(); setItems(data.transcripts || []) }
        catch { setError('Could not load your saved debates. Check your connection and try again.') }
    }, [authFetch])
    useEffect(() => { load(); return () => { generation.current++ } }, [load])
    const toggle = async id => {
        const request = ++generation.current
        if (openId === id) { setOpenId(null); setDetail(null); setDetailLoading(false); return }
        setOpenId(id); setDetail(null); setDetailLoading(true); setError('')
        try { const response = await authFetch(`/transcripts/${id}`); if (!response.ok) throw new Error(); const data = await response.json(); if (request === generation.current) setDetail(data) }
        catch { if (request === generation.current) setError('Could not open this transcript. Close and reopen it to try again.') }
        finally { if (request === generation.current) setDetailLoading(false) }
    }
    const remove = async () => {
        setDeleting(true); setError('')
        try {
            const response = await authFetch(`/transcripts/${deleteId}`, { method: 'DELETE' })
            if (!response.ok) throw new Error()
            setItems(prev => prev.filter(item => item.id !== deleteId))
            if (openId === deleteId) { generation.current++; setOpenId(null); setDetail(null) }
            setDeleteId(null)
        } catch { setError('Could not delete the transcript. It has not been removed from this list.'); setDeleteId(null) }
        finally { setDeleting(false) }
    }
    const download = () => {
        const text = `${detail.topic}\n\n` + (detail.transcript || []).map(l => `[${l.speaker === 'user' ? 'You' : 'AI'}] ${l.text}`).join('\n\n')
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })), a = document.createElement('a')
        a.href = url; a.download = 'debatemate-transcript.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    const filtered = (items || []).filter(item => item.topic?.toLowerCase().includes(search.toLowerCase()))
    return <main className="history-page" id="main-content"><div className="history-heading"><div><p className="eyebrow">Keep building your voice</p><h1 tabIndex="-1">Your past conversations</h1><p className="muted">Revisit a point. Find a stronger argument.</p></div><button className="dm-button primary" onClick={onBack}>New debate <Icon name="arrow" /></button></div>
        <div className="history-search"><label htmlFor="history-search" className="sr-only">Search saved debates</label><input id="history-search" type="search" placeholder="Search by topic" value={search} onChange={e => setSearch(e.target.value)} /><button className="dm-button secondary" onClick={load}><Icon name="retry" />Refresh</button></div>
        {error && <RecoveryNotice title="Something needs attention" onRetry={load}>{error}</RecoveryNotice>}
        {items === null && !error && <p role="status">Loading your saved debates…</p>}
        {items?.length === 0 && <div className="dm-panel"><h2>No saved debates yet</h2><p className="muted">Finish a practice round to save its completed turns here.</p></div>}
        {items?.length > 0 && filtered.length === 0 && <p role="status">No debates match that topic.</p>}
        <div className="history-list">{filtered.map(item => <article className="dm-panel" key={item.id}><div className="history-item-heading"><button className="history-expand" aria-expanded={openId === item.id} aria-controls={`history-${item.id}`} onClick={() => toggle(item.id)}><span className="field-help">{item.total_turns} turns · {new Date(item.saved_at).toLocaleDateString()} · {item.user_side === 'Pro' ? 'For' : 'Against'}</span><h2>{item.topic}</h2></button><button className="dm-button ghost" onClick={() => setDeleteId(item.id)} aria-label={`Delete debate: ${item.topic}`}>Delete</button></div><div id={`history-${item.id}`} hidden={openId !== item.id}>{openId === item.id && detailLoading && <p role="status">Loading transcript…</p>}{openId === item.id && detail && <><button className="dm-button secondary" onClick={download}><Icon name="download" />Download transcript</button><ol className="history-transcript">{(detail.transcript || []).map((line,i) => <li key={i} className={`transcript-turn ${line.speaker === 'user' ? 'user-turn' : 'ai-turn'}`}><div className="turn-meta"><strong>{line.speaker === 'user' ? 'You' : 'AI opponent'}</strong></div><p>{line.text}</p></li>)}</ol></>}</div></article>)}</div>
        <Dialog open={!!deleteId} onClose={() => !deleting && setDeleteId(null)} title="Delete this transcript?"><p>This removes the saved copy from your account.</p><div className="button-row"><button className="dm-button secondary" disabled={deleting} onClick={() => setDeleteId(null)} autoFocus>Keep transcript</button><button className="dm-button danger" disabled={deleting} onClick={remove}>{deleting ? 'Deleting…' : 'Delete transcript'}</button></div></Dialog>
    </main>
}
