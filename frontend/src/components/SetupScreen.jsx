import { useState } from 'react'
import { useMicCheck } from '../hooks/useMicCheck'
import Icon from './Icon'
import MicCheck from './MicCheck'

const topics = [
    ['Technology', 'AI will create more jobs than it replaces'],
    ['Society', 'Social media does more harm than good'],
    ['Work & life', 'The four-day workweek should be the standard'],
]

export default function SetupScreen({ onStart }) {
    const [topic, setTopic] = useState(topics[0][1])
    const [side, setSide] = useState('Pro')
    const [length, setLength] = useState('5')
    const [first, setFirst] = useState('AI')
    const mic = useMicCheck()
    const start = e => {
        e.preventDefault()
        if (!topic.trim()) return
        mic.stop()
        onStart({ topic: topic.trim(), user_side: side === 'Random' ? (Math.random() < .5 ? 'Pro' : 'Con') : side, first_speaker: first, length: Number(length), deviceId: mic.deviceId })
    }
    return <main className="setup-page" id="main-content">
        <div className="page-intro"><p className="eyebrow">A little practice. A stronger point of view.</p><h1>Find your voice.<br /><span>Make your case.</span></h1><p className="muted">A focused conversation with an AI opponent.<br className="desktop-only" /> Pick a topic, check your mic, and take the floor.</p></div>
        <form onSubmit={start} className="setup-grid">
            <div className="setup-main dm-panel">
                <section aria-labelledby="topic-title"><div className="section-heading"><span className="step-number">01</span><h2 id="topic-title">What’s up for debate?</h2></div>
                    <div className="topic-chips" aria-label="Suggested topics">{topics.map(([category, text]) => <button key={text} type="button" className={`topic-chip ${topic === text ? 'selected' : ''}`} aria-pressed={topic === text} onClick={() => setTopic(text)}><span>{category}</span><strong>{text}</strong>{topic === text && <Icon name="check" size={16} />}</button>)}</div>
                    <label className="field-label" htmlFor="debate-topic">Your topic <span className="muted">— choose above or write your own</span></label>
                    <textarea id="debate-topic" rows="2" maxLength="500" required value={topic} onChange={e => setTopic(e.target.value)} placeholder="For example: Cities should be car-free" />
                </section>
                <section className="setup-position"><div className="section-heading"><span className="step-number">02</span><h2>Choose your approach</h2></div>
                    <fieldset><legend>Your side</legend><div className="choice-row">{[['Pro','For','Make the case'],['Con','Against','Challenge the idea'],['Random','Random','Surprise me']].map(([value,label,desc]) => <label key={value} className={`choice ${side === value ? 'selected' : ''}`}><input type="radio" name="side" value={value} checked={side === value} onChange={() => setSide(value)} /><span><strong>{label}</strong><small>{desc}</small></span></label>)}</div></fieldset>
                    <div className="setup-selects"><div><label className="field-label" htmlFor="practice-length">Practice goal</label><select id="practice-length" value={length} onChange={e => setLength(e.target.value)}><option value="3">3 minutes · quick round</option><option value="5">5 minutes · focused practice</option><option value="10">10 minutes · go deeper</option></select></div><div><label className="field-label" htmlFor="opening-speaker">Who opens?</label><select id="opening-speaker" value={first} onChange={e => setFirst(e.target.value)}><option value="AI">Let the AI open</option><option value="User">I’ll speak first</option></select></div></div>
                    <p className="field-help">The timer is a gentle reminder. You decide when to end.</p>
                </section>
            </div>
            <div className="setup-aside"><div className="dm-panel"><MicCheck mic={mic} /></div><div className="start-card"><p><Icon name="spark" /><span>No perfect answers needed.<br /><strong>Just a point of view.</strong></span></p><button type="submit" className="dm-button primary start-button" disabled={!topic.trim() || mic.status === 'requesting' || mic.recording}>Start debate <Icon name="arrow" /></button><span className="field-help">Your microphone starts when you enter.</span></div></div>
        </form>
    </main>
}
