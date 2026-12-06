import { useEffect, useRef } from 'react'
import Icon from './Icon'

export default function DebateControls({ voice, pushToTalk, setPushToTalk, onEnd, shortcuts, setShortcuts, blocked }) {
    const held = useRef(false)
    const release = () => { if (held.current) { held.current = false; voice.stopMic(true) } }
    useEffect(() => {
        const stop = () => { if (held.current) { held.current = false; voice.stopMic(true) } }
        const visibility = () => { if (document.hidden) stop() }
        window.addEventListener('blur', stop); document.addEventListener('visibilitychange', visibility)
        return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', visibility) }
    }, [voice.stopMic])
    const begin = () => { if (!blocked && voice.connected && !held.current) { held.current = true; voice.startMic() } }
    return <footer className="debate-controls" aria-label="Debate controls">
        <div className="control-buttons">
            <button type="button" className="dm-button secondary hint-button" disabled={blocked || !voice.connected || voice.isAiThinking || voice.isAiSpeaking} onClick={voice.requestHelp}><Icon name="spark" /><span>Coach hint</span></button>
            {pushToTalk ? <button type="button" className={`dm-button talk-button ${voice.micActive ? 'active' : ''}`} disabled={blocked || !voice.connected} aria-label="Hold to talk" aria-pressed={voice.micActive}
                onPointerDown={e => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); begin() }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onBlur={release}
                onKeyDown={e => { if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); begin() } }} onKeyUp={e => { if (e.code === 'Space' || e.key === 'Enter') { e.preventDefault(); release() } }}><Icon name="mic" /><span>{voice.micActive ? 'Release to finish' : 'Hold to talk'}</span></button>
                : <button type="button" className={`dm-button talk-button ${voice.micActive ? 'active' : ''}`} disabled={blocked || !voice.connected} aria-pressed={!voice.micActive} onClick={voice.toggleMic}><Icon name={voice.micActive ? 'mic' : 'muted'} /><span>{voice.micPending ? 'Cancel mic request' : voice.micActive ? 'Mute mic' : 'Unmute mic'}</span></button>}
            <button type="button" className="dm-button danger end-button" onClick={onEnd} disabled={blocked}><Icon name="end" /><span>End debate</span></button>
        </div>
        <div className="control-options"><label><input type="checkbox" checked={pushToTalk} disabled={blocked || !voice.connected} onChange={e => { release(); voice.stopMic(true); setPushToTalk(e.target.checked) }} />Push-to-talk</label><label><input type="checkbox" checked={shortcuts} onChange={e => setShortcuts(e.target.checked)} />Keyboard shortcuts</label><span className="shortcut-help">{shortcuts ? 'Space · talk   M · mute   ' : ''}Esc · end</span></div>
    </footer>
}
