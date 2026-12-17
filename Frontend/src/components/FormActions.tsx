import { RotateCcw, Save } from 'lucide-react';

export function FormActions({
  saving,
  reset,
  disabled,
  editing,
}: {
  saving: boolean;
  reset: () => void;
  disabled?: boolean;
  editing?: boolean;
}) {
  return (
    <div className="form-actions">
      <button className="primary-button" disabled={saving || disabled}>
        <Save size={16} />
        {saving ? 'Saving…' : editing ? 'Save changes' : 'Create'}
      </button>
      <button className="ghost-button" type="button" onClick={reset}>
        <RotateCcw size={15} />
        Clear
      </button>
    </div>
  );
}

