import { useCallback, useEffect, useRef, useState } from 'react'

export function micErrorMessage(error) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'Microphone access is blocked. Allow it in your browser’s site settings, then try again.'
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return 'That microphone is unavailable. Connect a microphone or choose another input.'
    if (error.name === 'NotReadableError') return 'Your microphone is busy. Close other apps using it, then try again.'
    return 'Could not open the microphone. Check your device and browser permissions, then try again.'
}

export function useMicCheck() {
    const [devices, setDevices] = useState([])
    const [deviceId, setDeviceId] = useState('')
    const [status, setStatus] = useState('idle')
    const [error, setError] = useState('')
    const [level, setLevel] = useState(0)
    const [recording, setRecording] = useState(false)
    const [clip, setClip] = useState('')
    const resources = useRef({ generation: 0 })

    const stop = useCallback(() => {
        const r = resources.current
        r.generation++
        clearInterval(r.meter)
        clearTimeout(r.timer)
        if (r.recorder?.state === 'recording') r.recorder.stop()
        r.stream?.getTracks().forEach(track => track.stop())
        r.context?.close().catch(() => {})
        r.stream = null
        r.context = null
        setRecording(false)
        setLevel(0)
        setStatus('idle')
    }, [])

    const refreshDevices = useCallback(async () => {
        try { setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput')) } catch { /* Permissions may hide labels until capture begins. */ }
    }, [])

    const start = useCallback(async (selected = deviceId) => {
        stop()
        setError('')
        setStatus('requesting')
        const r = resources.current
        const generation = r.generation
        try {
            if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: selected ? { exact: selected } : undefined, echoCancellation: true, noiseSuppression: true } })
            if (generation !== r.generation) { stream.getTracks().forEach(t => t.stop()); return }
            r.stream = stream
            const AudioCtx = window.AudioContext || window.webkitAudioContext
            r.context = new AudioCtx()
            await r.context.resume()
            if (generation !== r.generation) return
            const analyser = r.context.createAnalyser()
            analyser.fftSize = 256
            r.context.createMediaStreamSource(stream).connect(analyser)
            const data = new Float32Array(analyser.fftSize)
            r.meter = setInterval(() => {
                analyser.getFloatTimeDomainData(data)
                setLevel(Math.min(100, Math.sqrt(data.reduce((sum, n) => sum + n * n, 0) / data.length) * 350))
            }, 100)
            stream.getAudioTracks()[0].onended = () => { stop(); setError('Microphone disconnected. Choose an available input and try again.') }
            setStatus('active')
            await refreshDevices()
        } catch (e) {
            if (generation !== r.generation) return
            stop()
            setError(navigator.mediaDevices?.getUserMedia ? micErrorMessage(e) : 'Microphone access needs a supported browser on HTTPS or localhost.')
        }
    }, [deviceId, stop, refreshDevices])

    const record = useCallback(() => {
        const r = resources.current
        if (!r.stream || recording) return
        if (!window.MediaRecorder) { setError('Recording playback is unavailable in this browser. You can still check the input meter.'); return }
        try {
            const generation = r.generation
            const recorder = new MediaRecorder(r.stream)
            r.recorder = recorder
            const chunks = []
            recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
            recorder.onstop = () => {
                if (generation !== r.generation) return
                setRecording(false)
                setClip(previous => { if (previous) URL.revokeObjectURL(previous); return URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType })) })
            }
            recorder.start()
            setRecording(true)
            r.timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop() }, 3000)
        } catch { setError('Test recording could not start. The level meter still works; try another input.') }
    }, [recording])

    useEffect(() => {
        refreshDevices()
        navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
        return () => { stop(); navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices) }
    }, [stop, refreshDevices])
    useEffect(() => () => { if (clip) URL.revokeObjectURL(clip) }, [clip])

    const selectDevice = id => { setDeviceId(id); setClip(''); if (status === 'active') start(id) }
    return { devices, deviceId, selectDevice, status, error, level, recording, clip, start, stop, record }
}
