import { useEffect, useRef, useState } from 'react'
import SetupScreen from './components/SetupScreen'
import DebateArena from './components/DebateArena'
import AuthScreen from './components/AuthScreen'
import ChangePasswordModal from './components/ChangePasswordModal'
import ErrorBoundary from './components/ErrorBoundary'
import HistoryView from './components/HistoryView'
import LandingPage from './components/LandingPage'
import Dialog from './components/Dialog'
import Icon from './components/Icon'
import RecoveryNotice from './components/RecoveryNotice'
import { useAuth } from './hooks/useAuth'
import { useVoice } from './hooks/useVoice'

export default function App() {
    const auth = useAuth()
    const voice = useVoice({ token: auth.token })
    const [phase, setPhase] = useState('setup'), [authMode, setAuthMode] = useState('login')
    const [config, setConfig] = useState(null), [accountOpen, setAccountOpen] = useState(false), [passwordOpen, setPasswordOpen] = useState(false)
    const [finished, setFinished] = useState(null), [saveState, setSaveState] = useState('idle'), [saveError, setSaveError] = useState('')
    const startedAt = useRef(null), saveInFlight = useRef(false)
    useEffect(() => { if (!auth.token) voice.endDebate() }, [auth.token, voice.endDebate])
    useEffect(() => {
        const heading = document.querySelector('main h1')
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
    }, [phase, auth.loading, auth.token])
    const start = settings => {
        setConfig(settings); startedAt.current = new Date().toISOString(); setFinished(null); setPhase('debate'); voice.startDebate(settings)
    }
    const snapshot = () => ({
        session_id: voice.sessionId || crypto.randomUUID(), topic: config?.topic || 'General Debate', user_side: config?.user_side || 'Pro', started_at: startedAt.current,
        transcript: voice.fullTranscript.filter(l => !l.isPartial).map(l => ({ speaker: l.speaker, text: l.text, timestamp: new Date(l.timestamp).toISOString() })),
    })
    const download = payload => {
        const text = `DebateMate\n${payload.topic}\n\n` + payload.transcript.map(l => `[${l.speaker === 'user' ? 'You' : 'AI opponent'}] ${l.text}`).join('\n\n')
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = `debatemate-${payload.topic.slice(0,30).replace(/[^a-z0-9]/gi,'_')}.txt`; anchor.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    const save = async payload => {
        if (saveInFlight.current) return
        if (!payload.transcript.length) { setSaveState('empty'); return }
        saveInFlight.current = true; setSaveState('saving'); setSaveError('')
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000)
        try {
            const response = await auth.authFetch('/transcripts', { method: 'POST', signal: controller.signal, body: JSON.stringify(payload) })
            if (!response.ok) throw new Error(response.status === 401 ? 'Sign in again before saving. Download your copy first.' : 'The server could not save your round. Try again or download a copy.')
            setSaveState('saved')
        } catch (e) { setSaveState('failed'); setSaveError(e.name === 'AbortError' ? 'Saving took too long. Your transcript is still here. A retry may create a second saved copy if the first request completed.' : e.message || 'Could not save. Your transcript is still here.') }
        finally { clearTimeout(timer); saveInFlight.current = false }
    }
    const end = () => {
        const payload = snapshot()
        voice.endDebate() // Stop capture and queued audio before any network request.
        setFinished(payload); setPhase('review'); save(payload)
    }
    const logout = () => { voice.endDebate(); auth.logout(); setAccountOpen(false); setPhase('setup') }
    const signIn = async (...args) => { await auth.login(...args); setPhase('setup') }
    const register = async (...args) => { await auth.register(...args); setPhase('setup') }
    const reset = async (...args) => { await auth.resetPassword(...args); setPhase('setup') }

    if (phase === 'review' && finished) return <div className="app-shell"><main className="round-review" id="main-content"><div className="review-mark"><Icon name="check" size={32} /></div><p className="eyebrow">One conversation stronger</p><h1 tabIndex="-1">Good practice.<br />Take it with you.</h1><p className="muted">{finished.topic}</p><p className="review-turns">{finished.transcript.length} completed turns</p><p role="status">{saveState === 'saving' ? 'Saving your transcript…' : saveState === 'saved' ? 'Your transcript is saved to your account.' : saveState === 'empty' ? 'No completed turns to save this time.' : ''}</p>{saveState === 'failed' && <RecoveryNotice title="Your transcript hasn’t been confirmed saved" onRetry={auth.token ? () => save(finished) : undefined} retryLabel="Retry save">{saveError}</RecoveryNotice>}<div className="button-row"><button className="dm-button primary" onClick={() => download(finished)} disabled={!finished.transcript.length}><Icon name="download" />Download transcript</button><button className="dm-button secondary" disabled={saveState === 'saving'} onClick={() => setPhase('setup')}>New debate</button><button className="dm-button ghost" disabled={saveState === 'saving'} onClick={() => setPhase(auth.token ? 'history' : 'auth')}>{auth.token ? 'Saved debates' : 'Sign in'}</button></div>{saveState === 'failed' && <p className="field-help">Download before leaving this page to keep your copy.</p>}</main></div>
    if (!auth.token) {
        if (phase === 'auth') return <AuthScreen onLogin={signIn} onRegister={register} onResetPassword={reset} initialMode={authMode} onBack={() => setPhase('setup')} />
        return <LandingPage onGetStarted={() => { setAuthMode('register'); setPhase('auth') }} onLogin={() => { setAuthMode('login'); setPhase('auth') }} />
    }
    if (auth.loading || auth.sessionError) return <main className="round-review"><h1>Getting your room ready</h1>{auth.sessionError ? <RecoveryNotice title="We couldn’t check your sign-in" onRetry={auth.retrySession}>{auth.sessionError}</RecoveryNotice> : <p role="status">Connecting to your account. The server may need a moment to wake up.</p>}<button className="dm-button ghost" onClick={logout}>Back to sign in</button></main>
    return <ErrorBoundary onError={voice.endDebate}><div className="app-shell"><a href="#main-content" className="skip-link">Skip to main content</a>{phase === 'debate' ? <DebateArena voice={voice} config={config} onEnd={end} onDownload={() => download(snapshot())} /> : <><header className="app-nav"><a className="brand" href="#main-content" onClick={() => setPhase('setup')}><span className="brand-mark"><Icon name="wave" /></span>DebateMate</a><nav className="nav-actions" aria-label="Main navigation"><button className="dm-button ghost" onClick={() => setPhase(phase === 'history' ? 'setup' : 'history')}>{phase === 'history' ? 'New debate' : 'Saved debates'}</button><button className="dm-button secondary" onClick={() => setAccountOpen(true)} aria-label="Open account">{auth.user?.username?.slice(0,1).toUpperCase() || 'U'}</button></nav></header>{phase === 'history' ? <HistoryView authFetch={auth.authFetch} onBack={() => setPhase('setup')} /> : <SetupScreen onStart={start} />}</>}
        <Dialog open={accountOpen} onClose={() => setAccountOpen(false)} title="Your account"><p>{auth.user?.username}</p><p>{auth.user?.email}</p><div className="button-row"><button className="dm-button secondary" onClick={() => setAccountOpen(false)} autoFocus>Close</button><button className="dm-button secondary" onClick={() => { setAccountOpen(false); setPasswordOpen(true) }}>Change password</button><button className="dm-button ghost" onClick={logout}>Sign out</button></div></Dialog>
        <ChangePasswordModal isOpen={passwordOpen} onClose={() => setPasswordOpen(false)} onChangePassword={auth.changePassword} />
    </div></ErrorBoundary>
}
