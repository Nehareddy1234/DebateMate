import Icon from './Icon'

export default function DebateNotes({ notes = [], tips = [] }) {
    return <details className="coach-notes"><summary><Icon name="spark" size={18} />Coach notes <span>{notes.length + tips.length}</span></summary>{notes.length + tips.length === 0 ? <p>Ask for a hint when you need a fresh angle.</p> : <><ul>{tips.map((tip,i) => <li key={`tip-${i}`}><strong>Coaching tip</strong><p>{tip}</p></li>)}</ul><ul>{notes.map((note,i) => <li key={`note-${i}`}><strong>Argument note</strong><p>{note}</p></li>)}</ul></>}</details>
}
