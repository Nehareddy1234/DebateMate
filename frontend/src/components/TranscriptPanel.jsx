import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'

export default function TranscriptPanel({ lines = [], onSave, saving = false }) {
    const feed = useRef(null), follow = useRef(true)
    const [following, setFollowing] = useState(true)
    const [search, setSearch] = useState(''), [filter, setFilter] = useState('all')
    const filtered = lines.filter(l => (filter === 'all' || l.speaker === filter) && l.text.toLowerCase().includes(search.toLowerCase()))
    useEffect(() => {
        if (follow.current && feed.current) feed.current.scrollTop = feed.current.scrollHeight
    }, [lines, search, filter])
    const jump = () => { follow.current = true; setFollowing(true); if (feed.current) feed.current.scrollTop = feed.current.scrollHeight }
    const onScroll = () => {
        const el = feed.current
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        setFollowing(follow.current)
    }
    return <section className="transcript-panel" aria-labelledby="transcript-title">
        <header className="transcript-header"><div><p className="eyebrow">Every perspective, in words</p><h2 id="transcript-title">Live transcript <span>{lines.filter(l => !l.isPartial).length}</span></h2></div><button className="dm-button ghost" onClick={onSave} disabled={saving || !lines.some(l => !l.isPartial)} aria-label="Download transcript"><Icon name="download" /></button></header>
        <div className="transcript-filters"><div><label htmlFor="transcript-search" className="sr-only">Search transcript</label><input id="transcript-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Find something in the conversation…" /></div><label className="sr-only" htmlFor="transcript-filter">Filter by speaker</label><select id="transcript-filter" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Everyone</option><option value="user">You</option><option value="ai">AI opponent</option></select></div>
        <div ref={feed} className="transcript-feed" onScroll={onScroll} tabIndex="0" aria-label="Conversation transcript">
            {lines.length === 0 ? <div className="transcript-empty"><Icon name="transcript" size={32} /><h3>The floor is yours.</h3><p>Your words and the AI’s replies will appear here as the debate unfolds.</p><span className="speaker-key"><span>You</span><span>AI opponent</span></span></div> : filtered.length === 0 ? <p className="muted">No matching turns. Try another search.</p> : <ol>{filtered.map(line => <li key={line.id} className={`transcript-turn ${line.speaker === 'user' ? 'user-turn' : 'ai-turn'}`}><div className="turn-meta"><strong>{line.speaker === 'user' ? 'You' : 'AI opponent'}</strong><span>{line.isPartial ? 'Transcribing…' : new Date(line.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div><p className={line.isPartial ? 'interim' : ''}>{line.text}</p></li>)}</ol>}
        </div>
        {!following && <button className="dm-button jump-latest" onClick={jump}>Jump to latest <Icon name="chevron" size={16} /></button>}
        <div className="transcript-footer"><span className="status-dot" />{following ? 'Following the conversation' : 'Auto-scroll paused'}<span>Live captions</span></div>
    </section>
}
