import { useEffect, useId, useRef } from 'react'

export default function Dialog({ open, onClose, title, children }) {
    const ref = useRef(null)
    const headingId = useId()
    const closeRef = useRef(onClose)
    closeRef.current = onClose
    useEffect(() => {
        const dialog = ref.current
        if (!open) return
        const previous = document.activeElement
        dialog.showModal()
        return () => {
            dialog.close()
            if (previous?.isConnected) previous.focus()
        }
    }, [open])
    const trapFocus = event => {
        if (event.key !== 'Tab') return
        const controls = [...ref.current.querySelectorAll('button, a[href], input, select, textarea, summary, audio[controls], [tabindex]')].filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length)
        const first = controls[0], last = controls.at(-1)
        if (!first) { event.preventDefault(); ref.current.focus(); return }
        if (event.shiftKey && (document.activeElement === first || !ref.current.contains(document.activeElement))) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && (document.activeElement === last || !ref.current.contains(document.activeElement))) { event.preventDefault(); first.focus() }
    }
    return <dialog ref={ref} className="dm-dialog" aria-modal="true" aria-labelledby={headingId} onKeyDown={trapFocus} onCancel={e => { e.preventDefault(); closeRef.current() }}>
        <h2 id={headingId}>{title}</h2>
        {children}
    </dialog>
}
