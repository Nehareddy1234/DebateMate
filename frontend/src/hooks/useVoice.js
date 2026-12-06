import { useRef, useState, useCallback, useEffect } from 'react'
import { micErrorMessage } from './useMicCheck'

function getWsUrl() {
    if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL
    if (import.meta.env.VITE_API_URL) {
        try { const u = new URL(import.meta.env.VITE_API_URL); return `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}/ws/debate` } catch { /* Use same origin. */ }
    }
    return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/debate`
}
const MIC_SAMPLE_RATE = 16000
const PLAY_SAMPLE_RATE = 24000
const CHUNK_INTERVAL_MS = 250

export function useVoice({ token, onMessage } = {}) {
    const wsRef = useRef(null), readyRef = useRef(false), activeRef = useRef(false)
    const tokenRef = useRef(token), callbackRef = useRef(onMessage)
    tokenRef.current = token; callbackRef.current = onMessage
    const micCtxRef = useRef(null), playCtxRef = useRef(null), analyserRef = useRef(null)
    const micRef = useRef({ generation: 0 }), chunkBufRef = useRef([])
    const lastConfigRef = useRef(null), reconnectRef = useRef(null), connectRef = useRef(null)
    const handshakeTimerRef = useRef(null), slowTimerRef = useRef(null), silenceRef = useRef(null)
    const backoffRef = useRef(1000), everReadyRef = useRef(false)
    const playbackRef = useRef({ generation: 0, sources: new Set(), next: 0, ended: false, bytes: 0 })
    const [connected, setConnected] = useState(false)
    const [connectionState, setConnectionState] = useState('idle')
    const [slowConnection, setSlowConnection] = useState(false)
    const [sessionId, setSessionId] = useState(null)
    const [micActive, setMicActive] = useState(false)
    const [micPending, setMicPending] = useState(false)
    const [isUserSpeaking, setIsUserSpeaking] = useState(false)
    const [isAiSpeaking, setIsAiSpeaking] = useState(false)
    const [isAiThinking, setIsAiThinking] = useState(false)
    const [notes, setNotes] = useState([]), [tips, setTips] = useState([]), [transcript, setTranscript] = useState([])
    const [error, setError] = useState(null), [sessionRestarted, setSessionRestarted] = useState(false)
    const report = useCallback((kind, text) => { setError({ kind, text }); callbackRef.current?.({ type: 'error', text }) }, [])

    const clearPlayback = useCallback(() => {
        const p = playbackRef.current
        p.generation++
        p.sources.forEach(source => { source.onended = null; try { source.stop() } catch { /* Already stopped. */ } source.disconnect() })
        p.sources.clear(); p.next = 0; p.ended = true; p.bytes = 0
        setIsAiSpeaking(false)
    }, [])
    const primeAudio = useCallback(async () => {
        try {
            if (!playCtxRef.current || playCtxRef.current.state === 'closed') {
                const AudioCtx = window.AudioContext || window.webkitAudioContext
                playCtxRef.current = new AudioCtx({ sampleRate: PLAY_SAMPLE_RATE })
            }
            if (playCtxRef.current.state === 'suspended') await playCtxRef.current.resume()
        } catch { report('playback', 'Audio playback is blocked. Enable audio, or read the AI response in the transcript.') }
    }, [report])
    const queueAudio = useCallback(async buffer => {
        const p = playbackRef.current, generation = p.generation
        // Count arrival before the asynchronous resume, so audio_end cannot race it.
        p.bytes += buffer.byteLength
        try {
            await primeAudio()
            if (!activeRef.current || generation !== p.generation) return
            const ctx = playCtxRef.current
            if (!ctx || ctx.state !== 'running') return
            const length = Math.floor(buffer.byteLength / 2)
            if (!length) return
            const int16 = new Int16Array(buffer, 0, length), samples = new Float32Array(length)
            for (let i = 0; i < length; i++) samples[i] = int16[i] / 32768
            const audio = ctx.createBuffer(1, length, PLAY_SAMPLE_RATE)
            audio.copyToChannel(samples, 0)
            const source = ctx.createBufferSource()
            source.buffer = audio; source.connect(ctx.destination)
            const at = Math.max(ctx.currentTime + .02, p.next)
            p.next = at + audio.duration; p.sources.add(source)
            source.onended = () => {
                p.sources.delete(source); source.disconnect()
                if (generation === p.generation && !p.sources.size && p.ended) setIsAiSpeaking(false)
            }
            source.start(at); setIsAiSpeaking(true)
        } catch { report('playback', 'The reply could not play. Read it in the transcript and enable audio for the next reply.') }
    }, [primeAudio, report])

    const stopMic = useCallback((finishTurn = false) => {
        const m = micRef.current
        m.generation++; m.pending = false
        clearInterval(m.interval); clearInterval(silenceRef.current)
        const hadStream = !!m.stream
        if (finishTurn && readyRef.current && wsRef.current?.readyState === WebSocket.OPEN && chunkBufRef.current.length) wsRef.current.send(mergeBuffers(chunkBufRef.current))
        if (m.processor) { m.processor.onaudioprocess = null; m.processor.disconnect() }
        m.source?.disconnect(); m.sink?.disconnect()
        m.stream?.getTracks().forEach(t => { t.onended = null; t.stop() })
        m.stream = null; m.processor = null; m.source = null; m.sink = null
        chunkBufRef.current = []
        setMicActive(false); setMicPending(false); setIsUserSpeaking(false)
        // Let Flux detect the natural turn boundary after mute/PTT release.
        // Only zero PCM is sent; the microphone has already been stopped.
        if (finishTurn && hadStream && readyRef.current) {
            let remaining = 22
            silenceRef.current = setInterval(() => {
                if (!readyRef.current || wsRef.current?.readyState !== WebSocket.OPEN || remaining-- <= 0) { clearInterval(silenceRef.current); return }
                wsRef.current.send(new ArrayBuffer(MIC_SAMPLE_RATE * 2 * CHUNK_INTERVAL_MS / 1000))
            }, CHUNK_INTERVAL_MS)
        }
    }, [])
    const startMic = useCallback(async () => {
        const m = micRef.current
        if (!activeRef.current || !readyRef.current || m.stream || m.pending) return
        clearInterval(silenceRef.current)
        const generation = ++m.generation
        m.pending = true; setMicPending(true)
        setError(previous => previous?.kind === 'mic' || previous?.kind === 'stt' ? null : previous)
        try {
            if (!navigator.mediaDevices?.getUserMedia) { report('mic', 'Microphone access requires a supported browser on HTTPS or localhost.'); return }
            const deviceId = lastConfigRef.current?.deviceId
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, sampleRate: MIC_SAMPLE_RATE, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
            if (generation !== m.generation || !readyRef.current || !activeRef.current) { stream.getTracks().forEach(t => t.stop()); return }
            m.stream = stream
            if (!micCtxRef.current || micCtxRef.current.state === 'closed') {
                const AudioCtx = window.AudioContext || window.webkitAudioContext
                micCtxRef.current = new AudioCtx({ sampleRate: MIC_SAMPLE_RATE })
            }
            const ctx = micCtxRef.current
            if (ctx.state === 'suspended') await ctx.resume()
            if (generation !== m.generation) return
            analyserRef.current = ctx.createAnalyser(); analyserRef.current.fftSize = 256
            m.source = ctx.createMediaStreamSource(stream); m.source.connect(analyserRef.current)
            m.processor = ctx.createScriptProcessor(4096, 1, 1)
            m.processor.onaudioprocess = e => {
                if (generation !== m.generation || !readyRef.current) return
                let samples = e.inputBuffer.getChannelData(0)
                if (ctx.sampleRate !== MIC_SAMPLE_RATE) samples = downsample(samples, ctx.sampleRate, MIC_SAMPLE_RATE)
                const pcm = new Int16Array(samples.length)
                let sum = 0
                for (let i = 0; i < samples.length; i++) { pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))); sum += samples[i] ** 2 }
                chunkBufRef.current.push(pcm.buffer)
                setIsUserSpeaking(Math.sqrt(sum / samples.length) > .012)
            }
            m.sink = ctx.createGain(); m.sink.gain.value = 0
            m.source.connect(m.processor); m.processor.connect(m.sink); m.sink.connect(ctx.destination)
            m.interval = setInterval(() => {
                if (!readyRef.current || wsRef.current?.readyState !== WebSocket.OPEN) { chunkBufRef.current = []; return }
                if (chunkBufRef.current.length) { wsRef.current.send(mergeBuffers(chunkBufRef.current)); chunkBufRef.current = [] }
            }, CHUNK_INTERVAL_MS)
            stream.getAudioTracks()[0].onended = () => { stopMic(); report('mic', 'Microphone disconnected. Reconnect your device, then try again.') }
            setMicActive(true)
        } catch (e) { if (generation === m.generation) { stopMic(); report('mic', micErrorMessage(e)) } }
        finally { if (generation === m.generation) { m.pending = false; setMicPending(false) } }
    }, [report, stopMic])

    const connect = useCallback(config => {
        if (!activeRef.current) return
        clearTimeout(reconnectRef.current); clearTimeout(handshakeTimerRef.current); clearTimeout(slowTimerRef.current)
        readyRef.current = false; setConnected(false)
        setConnectionState(everReadyRef.current ? 'reconnecting' : 'connecting')
        const previous = wsRef.current; wsRef.current = null; previous?.close()
        let ws
        try { ws = new WebSocket(getWsUrl()) } catch { setConnectionState('failed'); report('connection', 'Could not open the voice connection. Check your connection and try again.'); return }
        wsRef.current = ws; ws.binaryType = 'arraybuffer'
        slowTimerRef.current = setTimeout(() => { if (wsRef.current === ws && !readyRef.current) setSlowConnection(true) }, 8000)
        handshakeTimerRef.current = setTimeout(() => { if (wsRef.current === ws && !readyRef.current) ws.close() }, 70000)
        ws.onopen = () => {
            if (wsRef.current !== ws || !activeRef.current) return
            // JWT stays in the first frame, never in the URL or console.
            ws.send(JSON.stringify({ type: 'start_debate', topic: config.topic, user_side: config.user_side || 'Pro', first_speaker: config.first_speaker || 'AI', token: tokenRef.current || localStorage.getItem('dm_token') || '' }))
        }
        ws.onmessage = event => {
            if (wsRef.current !== ws || !activeRef.current) return
            if (event.data instanceof ArrayBuffer) { queueAudio(event.data); return }
            let msg
            try { msg = JSON.parse(event.data) } catch { return }
            switch (msg.type) {
                case 'setup_ack': {
                    if (readyRef.current) break
                    clearTimeout(handshakeTimerRef.current); clearTimeout(slowTimerRef.current)
                    const restarting = everReadyRef.current
                    readyRef.current = true; everReadyRef.current = true; backoffRef.current = 1000
                    setConnected(true); setConnectionState('connected'); setSlowConnection(false); setSessionId(msg.session_id); setError(null)
                    if (restarting) setSessionRestarted(true)
                    if (!restarting) startMic() // Reconnect never silently resumes capture.
                    break
                }
                case 'ai_thinking_start': setIsAiThinking(true); break
                case 'ai_thinking_end': setIsAiThinking(false); break
                case 'audio_start':
                case 'ai_speaking_start': playbackRef.current.ended = false; playbackRef.current.bytes = 0; break
                case 'audio_end':
                case 'ai_speaking_end':
                    playbackRef.current.ended = true
                    if (!playbackRef.current.sources.size) setIsAiSpeaking(false)
                    if (!playbackRef.current.bytes) report('playback', 'No spoken audio arrived for this reply. Read the transcript; try enabling audio for the next reply.')
                    break
                case 'agent_response': {
                    const text = msg.rebuttal || msg.text
                    if (text) setTranscript(prev => [...prev.filter(l => !l.isPartial), { id: crypto.randomUUID(), speaker: 'ai', text, timestamp: Date.now(), isPartial: false }])
                    if (Array.isArray(msg.notes) && msg.notes.length) setNotes(msg.notes)
                    else if (msg.sticky_note) setNotes(prev => prev.includes(msg.sticky_note) ? prev : [...prev, msg.sticky_note])
                    const tip = msg.coaching_tip || msg.tip
                    if (tip) setTips(prev => prev.includes(tip) ? prev : [...prev, tip])
                    break
                }
                case 'partial_transcript':
                case 'transcript':
                    if (msg.text) setTranscript(prev => [...prev.filter(l => !l.isPartial), { id: msg.type === 'partial_transcript' ? 'partial-user' : crypto.randomUUID(), speaker: msg.speaker || 'user', text: msg.text, timestamp: Date.now(), isPartial: msg.type === 'partial_transcript' }])
                    break
                case 'error': report(msg.text?.startsWith('Speech recognition') ? 'stt' : 'server', msg.text || 'The voice service encountered an error.'); break
                default: break
            }
            callbackRef.current?.(msg)
        }
        ws.onclose = e => {
            if (wsRef.current !== ws) return
            clearTimeout(handshakeTimerRef.current); clearTimeout(slowTimerRef.current)
            readyRef.current = false; stopMic(); clearPlayback(); setConnected(false); setIsAiThinking(false)
            if (!activeRef.current) return
            if (e.code === 4001) { setConnectionState('failed'); report('auth', 'Your sign-in has expired. End this round, download your transcript, and sign in again.'); return }
            setConnectionState('reconnecting')
            const delay = backoffRef.current; backoffRef.current = Math.min(delay * 2, 30000)
            reconnectRef.current = setTimeout(() => connectRef.current?.(lastConfigRef.current), delay)
        }
        ws.onerror = () => { /* onclose owns retry; slow handshakes have a separate notice. */ }
    }, [queueAudio, startMic, stopMic, clearPlayback, report])
    connectRef.current = connect
    const disconnect = useCallback(() => {
        activeRef.current = false; readyRef.current = false
        clearTimeout(reconnectRef.current); clearTimeout(handshakeTimerRef.current); clearTimeout(slowTimerRef.current)
        const ws = wsRef.current; wsRef.current = null; ws?.close()
        stopMic(); clearPlayback(); setConnected(false); setConnectionState('idle'); setIsAiThinking(false)
    }, [stopMic, clearPlayback])
    const startDebate = useCallback(config => {
        disconnect(); activeRef.current = true; everReadyRef.current = false; lastConfigRef.current = config
        setNotes([]); setTips([]); setTranscript([]); setError(null); setSessionId(null); setSessionRestarted(false); setSlowConnection(false)
        primeAudio(); connect(config)
    }, [disconnect, primeAudio, connect])
    const toggleMic = useCallback(() => { if (micRef.current.stream || micRef.current.pending) stopMic(true); else startMic() }, [startMic, stopMic])
    const requestHelp = useCallback(() => { if (readyRef.current && wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: 'help_request' })) }, [])
    const retry = useCallback((allowCapture = true) => {
        if (!activeRef.current) return
        if (error?.kind === 'playback') { setError(null); primeAudio() }
        else if (error?.kind === 'mic' || error?.kind === 'stt') { stopMic(); setError(null); if (allowCapture) startMic() }
        else if (error?.kind !== 'auth') { stopMic(); clearPlayback(); connect(lastConfigRef.current) }
    }, [error, primeAudio, startMic, stopMic, clearPlayback, connect])
    useEffect(() => () => {
        disconnect()
        micCtxRef.current?.close().catch(() => {}); playCtxRef.current?.close().catch(() => {})
        micCtxRef.current = null; playCtxRef.current = null
    }, [disconnect])
    return { connected, connectionState, slowConnection, sessionId, micActive, micPending, isUserSpeaking, isAiSpeaking, isAiThinking, notes, tips, transcriptLines: transcript, fullTranscript: transcript, analyserRef, error, sessionRestarted, startDebate, endDebate: disconnect, toggleMic, requestHelp, startMic, stopMic, retry, primeAudio }
}

// Preserve the original PCM format and linear resampling behavior.
export function downsample(buffer, fromRate, toRate) {
    if (fromRate <= toRate) return buffer
    const ratio = fromRate / toRate, result = new Float32Array(Math.floor(buffer.length / ratio))
    for (let i = 0; i < result.length; i++) {
        const pos = i * ratio, idx = Math.floor(pos), frac = pos - idx
        result[i] = buffer[idx] * (1 - frac) + buffer[Math.min(idx + 1, buffer.length - 1)] * frac
    }
    return result
}
export function mergeBuffers(buffers) {
    const result = new Uint8Array(buffers.reduce((sum, b) => sum + b.byteLength, 0))
    let offset = 0
    for (const buffer of buffers) { result.set(new Uint8Array(buffer), offset); offset += buffer.byteLength }
    return result.buffer
}
