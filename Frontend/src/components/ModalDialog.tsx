import { useEffect } from 'react';
import { LogIn, ShieldAlert, Trash2, X } from 'lucide-react';
import type { DeleteTarget } from '../hooks/useCmsController';

export function ConfirmDeleteDialog({
  target,
  deleting,
  onCancel,
  onConfirm,
}: {
  target: DeleteTarget | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!target) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [deleting, onCancel, target]);

  if (!target) return null;

  const kindLabel = target.kind === 'level'
    ? 'level'
    : target.kind === 'topic'
      ? 'topic'
      : target.kind === 'lockscreen-slot'
        ? 'lockscreen slot'
        : 'content row';

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={deleting ? undefined : onCancel}>
      <section
        className="modal-card danger-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-description"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" type="button" onClick={onCancel} disabled={deleting} aria-label="Close">
          <X size={18} />
        </button>
        <span className="modal-icon danger"><Trash2 size={22} /></span>
        <div>
          <p className="section-kicker">Confirm deletion</p>
          <h2 id="delete-dialog-title">Delete this {kindLabel}?</h2>
          <p id="delete-dialog-description">
            <strong>{target.label}</strong> will be permanently removed. This action cannot be undone.
          </p>
        </div>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={onCancel} disabled={deleting}>
            Cancel
          </button>
          <button className="danger-button" type="button" onClick={onConfirm} disabled={deleting} autoFocus>
            <Trash2 size={16} />
            {deleting ? 'Deleting…' : 'Delete permanently'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function SessionExpiredDialog({
  open,
  onContinue,
}: {
  open: boolean;
  onContinue: () => void;
}) {
  if (!open) return null;

  return (
    <div className="modal-backdrop session-backdrop">
      <section
        className="modal-card session-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-dialog-title"
        aria-describedby="session-dialog-description"
      >
        <span className="modal-icon"><ShieldAlert size={23} /></span>
        <div>
          <p className="section-kicker">Session expired</p>
          <h2 id="session-dialog-title">Please sign in again</h2>
          <p id="session-dialog-description">
            Your admin session has expired for security. Sign in again to continue managing content.
          </p>
        </div>
        <button className="primary-button modal-primary" type="button" onClick={onContinue} autoFocus>
          <LogIn size={17} />
          Back to sign in
        </button>
      </section>
    </div>
  );
}
