import Icon from './Icon'
import RecoveryNotice from './RecoveryNotice'

export default function MicCheck({ mic }) {
    return <section className="mic-check" aria-labelledby="mic-check-title">
        <div className="section-heading"><span className="step-number">03</span><h2 id="mic-check-title">Make yourself heard</h2><Icon name="headphones" /></div>
        <p className="muted">Allow your microphone so your opponent can hear you. This check stays on your device; audio is sent only when you start a debate.</p>
        <label className="field-label" htmlFor="mic-device">Microphone</label>
        <select id="mic-device" value={mic.deviceId} onChange={e => mic.selectDevice(e.target.value)} disabled={mic.status === 'requesting' || mic.recording}>
            <option value="">System default</option>
            {mic.devices.filter(d => d.deviceId && d.deviceId !== 'default').map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
        </select>
        <div className="level-row"><Icon name="mic" /><meter aria-label="Microphone input level" min="0" max="100" value={mic.level} /><span>{mic.status === 'active' ? 'Speak to test' : 'Not testing'}</span></div>
        <div className="button-row">
            <button type="button" className="dm-button secondary" onClick={() => mic.status === 'active' ? mic.stop() : mic.start()} disabled={mic.status === 'requesting'}>{mic.status === 'requesting' ? 'Waiting for permission…' : mic.status === 'active' ? 'Stop mic check' : 'Check microphone'}</button>
            {mic.status === 'active' && <button type="button" className="dm-button ghost" onClick={mic.record} disabled={mic.recording}>{mic.recording ? 'Recording 3 seconds…' : 'Record a test'}</button>}
        </div>
        <span className="sr-only" role="status">{mic.status === 'active' ? 'Microphone check active.' : ''}{mic.recording ? 'Recording a three second test.' : mic.clip ? 'Test recording ready to play.' : ''}</span>
        {mic.clip && <div className="test-playback"><label htmlFor="test-playback">Listen to your test</label><audio id="test-playback" aria-label="Your microphone test recording" src={mic.clip} controls /></div>}
        {mic.error && <RecoveryNotice title="Microphone needs attention" onRetry={() => mic.start()}>{mic.error}</RecoveryNotice>}
    </section>
}
