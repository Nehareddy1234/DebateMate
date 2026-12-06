import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import Icon from './Icon'
import DebateNotes from './DebateNotes'
import VoiceStatus, { getVoiceState } from './VoiceStatus'
import DebateControls from './DebateControls'
import TranscriptPanel from './TranscriptPanel'
import RecoveryNotice from './RecoveryNotice'
import Dialog from './Dialog'
import useDebateShortcuts from '../hooks/useDebateShortcuts'

const SphereVisualizer = lazy(() => import('./SphereVisualizer'))
class OrbBoundary extends Component {
    state = { failed: false }
    static getDerivedStateFromError() { return { failed: true } }
    render() { return this.state.failed ? null : this.props.children }
}
export default function DebateArena({ voice, config, onEnd, onDownload }) {
    const [confirmEnd, setConfirmEnd] = useState(false)
    const [pushToTalk, setPushToTalk] = useState(false)
    const [shortcuts, setShortcuts] = useState(true)
    const [sheetOpen, setSheetOpen] = useState(false)
    const touchStart = useRef(null)
    const [desktop, setDesktop] = useState(() => matchMedia('(min-width: 960px)').matches)
    const [reduceMotion, setReduceMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
    const [elapsed, setElapsed] = useState(0)
    useEffect(() => { if (desktop) setSheetOpen(false) }, [desktop])
    useEffect(() => {
        const desktopQuery = matchMedia('(min-width: 960px)'), motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
        const resize = () => setDesktop(desktopQuery.matches), motion = () => setReduceMotion(motionQuery.matches)
        desktopQuery.addEventListener('change', resize); motionQuery.addEventListener('change', motion)
        return () => { desktopQuery.removeEventListener('change', resize); motionQuery.removeEventListener('change', motion) }
    }, [])
    useEffect(() => {
        if (!voice.connected) return
        const timer = setInterval(() => setElapsed(s => s + 1), 1000)
        return () => clearInterval(timer)
    }, [voice.connected])
    const requestEnd = () => { voice.stopMic(true); setConfirmEnd(true) }
    useDebateShortcuts({ enabled: shortcuts, blocked: confirmEnd || sheetOpen, pushToTalk, onTalk: voice.startMic, onRelease: () => voice.stopMic(true), onMute: () => pushToTalk ? voice.stopMic(true) : voice.toggleMic(), onEnd: requestEnd })
    const [state] = getVoiceState(voice)
    const reachedGoal = elapsed >= config.length * 60
    const transcript = <TranscriptPanel lines={voice.fullTranscript} onSave={onDownload} />
    return <main className={`debate-arena state-${state}`} id="main-content">
        <header className="arena-header"><div className="arena-topic"><span className="eyebrow">Your practice room</span><h1>{config.topic}</h1><div className="side-labels"><span>You · {config.user_side === 'Pro' ? 'For' : 'Against'}</span><span>AI · {config.user_side === 'Pro' ? 'Against' : 'For'}</span></div></div><div className="round-time" aria-label={`Elapsed ${Math.floor(elapsed / 60)} minutes ${elapsed % 60} seconds; goal ${config.length} minutes`}><Icon name="clock" /><span>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2,'0')}<small> / {config.length}:00 goal</small></span></div></header>
        <div className="arena-content"><section className="voice-stage" aria-label="Voice practice">
            <div className="stage-notices">
                {voice.slowConnection && !voice.connected && <RecoveryNotice title="The server is taking a little longer" onRetry={voice.retry} retryLabel="Retry connection">It may be waking up. We’ll keep trying; your microphone is off until connected.</RecoveryNotice>}
                {voice.sessionRestarted && <p className="session-notice" role="status">Connection restored. The AI has started a fresh session; your earlier transcript is still here. Unmute to continue.</p>}
                {voice.error && <RecoveryNotice title={voice.error.kind === 'mic' ? 'Check your microphone' : voice.error.kind === 'playback' ? 'Audio needs attention' : 'Let’s get you back on track'} onRetry={voice.error.kind === 'auth' ? undefined : () => voice.retry(!pushToTalk)} retryLabel={voice.error.kind === 'playback' ? 'Enable audio' : voice.error.kind === 'server' ? 'Reconnect' : 'Try again'}>{voice.error.text}{voice.error.kind === 'server' ? ' Reconnecting starts a fresh AI session.' : ''}{pushToTalk && ['mic','stt'].includes(voice.error.kind) ? ' After retrying, hold the talk button to speak.' : ''}</RecoveryNotice>}
                {reachedGoal && <p className="session-notice" role="status">Practice goal reached. Finish your thought, or keep going.</p>}
            </div>
            <div className="orb-space" aria-hidden="true"><div className="orb-halo" /><div className="orb-core" />{!reduceMotion && <div className="orb-canvas"><OrbBoundary><Suspense fallback={null}><SphereVisualizer analyserRef={voice.analyserRef} isAiSpeaking={voice.isAiSpeaking} isUserSpeaking={voice.micActive && voice.isUserSpeaking} /></Suspense></OrbBoundary></div>}</div>
            <VoiceStatus voice={voice} pushToTalk={pushToTalk} />
            <div className="mic-privacy"><Icon name={voice.micActive ? 'mic' : 'muted'} size={16} />{voice.micActive ? 'Microphone on' : 'Microphone off'}<span>·</span><span>{voice.connected ? 'Connected' : 'Not connected'}</span></div>
            <DebateNotes notes={voice.notes} tips={voice.tips} />
        </section>{desktop && transcript}</div>
        {!desktop && <button type="button" className="transcript-sheet-trigger" aria-haspopup="dialog" onClick={() => setSheetOpen(true)} onTouchStart={e => { touchStart.current = e.touches[0]?.clientY }} onTouchEnd={e => { if (touchStart.current !== null && touchStart.current - e.changedTouches[0]?.clientY > 30) setSheetOpen(true); touchStart.current = null }} onTouchCancel={() => { touchStart.current = null }}><span className="sheet-grip" /><span><Icon name="transcript" />Live transcript <small>{voice.fullTranscript.filter(l => !l.isPartial).length} turns</small><Icon name="chevron" /></span></button>}
        <DebateControls voice={voice} pushToTalk={pushToTalk} setPushToTalk={setPushToTalk} onEnd={requestEnd} shortcuts={shortcuts} setShortcuts={setShortcuts} blocked={confirmEnd || sheetOpen} />
        <Dialog open={!desktop && sheetOpen} onClose={() => setSheetOpen(false)} title="Conversation"><button className="dm-button ghost sheet-close" onClick={() => setSheetOpen(false)} aria-label="Close transcript"><Icon name="close" /></button>{!desktop && transcript}</Dialog>
        <Dialog open={confirmEnd} onClose={() => setConfirmEnd(false)} title="Finish this debate?"><p>Your microphone is off. We’ll stop the audio and save your completed turns. You can download a copy if saving fails.</p><div className="button-row"><button className="dm-button secondary" onClick={() => setConfirmEnd(false)} autoFocus>Keep practicing</button><button className="dm-button danger" onClick={onEnd}>End and save</button></div></Dialog>
    </main>
}
