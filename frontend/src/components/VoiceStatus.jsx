import Icon from './Icon'

export function getVoiceState(voice) {
    if (voice.connectionState === 'reconnecting') return ['reconnecting', 'Reconnecting', 'Your microphone is off while we reconnect.', 'retry']
    if (voice.connectionState === 'connecting') return ['connecting', 'Connecting', 'Getting your practice room ready.', 'retry']
    if (!voice.connected) return ['offline', 'Connection unavailable', 'Check the message below to continue.', 'warning']
    if (voice.isAiSpeaking) return ['speaking', 'Speaking', 'Listen to the other side of the argument.', 'wave']
    if (voice.isAiThinking) return ['thinking', 'Thinking', 'Your opponent is preparing a response.', 'spark']
    if (voice.micPending) return ['permission', 'Waiting for microphone', 'Allow microphone access in your browser.', 'mic']
    if (!voice.micActive) return ['muted', 'Muted', 'Your microphone is off. Unmute when you’re ready.', 'muted']
    return ['listening', 'Listening', voice.isUserSpeaking ? 'Take your time. We’re listening.' : 'Make your point. Pause naturally when you finish.', 'mic']
}
export default function VoiceStatus({ voice, pushToTalk }) {
    const [state, label, detail, icon] = getVoiceState(voice)
    return <div className={`voice-status state-${state}`}>
        <div className="status-pill" role="status" aria-live="polite" aria-atomic="true"><Icon name={icon} /><span>{label}</span></div>
        <p>{state === 'muted' && pushToTalk ? 'Hold the talk button or Space to speak.' : detail}</p>
    </div>
}
