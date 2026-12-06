import Icon from './Icon'
export default function RecoveryNotice({ title, children, onRetry, retryLabel = 'Try again' }) {
    return <div className="recovery-notice" role="alert">
        <Icon name="warning" />
        <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
        {onRetry && <button type="button" className="dm-button secondary" onClick={onRetry}>{retryLabel}</button>}
    </div>
}
