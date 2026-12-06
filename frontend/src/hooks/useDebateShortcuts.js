import { useEffect, useRef } from 'react'

export function shortcutAllowed(event) {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
    const target = event.target
    return !target?.closest?.('input, textarea, select, button, a, summary, audio, video, [contenteditable="true"], [role="button"], [role="slider"], dialog[open]')
}

export default function useDebateShortcuts({ enabled, blocked, pushToTalk, onTalk, onRelease, onMute, onEnd }) {
    const latest = useRef({})
    latest.current = { enabled, blocked, pushToTalk, onTalk, onRelease, onMute, onEnd }
    useEffect(() => {
        let holding = false
        const release = () => { if (holding) { holding = false; latest.current.onRelease() } }
        const down = e => {
            const s = latest.current
            if (s.blocked || !shortcutAllowed(e)) return
            if (e.key === 'Escape') { e.preventDefault(); release(); s.onEnd(); return }
            if (!s.enabled) return
            if (e.key.toLowerCase() === 'm') { e.preventDefault(); release(); s.onMute() }
            if (e.code === 'Space' && s.pushToTalk) { e.preventDefault(); holding = true; s.onTalk() }
        }
        const up = e => { if (e.code === 'Space') release() }
        const visibility = () => { if (document.hidden) release() }
        window.addEventListener('keydown', down); window.addEventListener('keyup', up)
        window.addEventListener('blur', release); document.addEventListener('visibilitychange', visibility)
        return () => { release(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', release); document.removeEventListener('visibilitychange', visibility) }
    }, [])
}
