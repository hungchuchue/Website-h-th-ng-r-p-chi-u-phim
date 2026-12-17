import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { CalendarClock, Edit3, ImagePlus, Plus, Save, Trash2, X } from 'lucide-react';
import type { LockscreenContentType, LockscreenSlotRow } from '../lib/types';
import type { LockscreenSlotForm } from '../utils/cms';
import { EmptyState } from '../components/Panel';

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, value) => value.toString().padStart(2, '0'));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, value) => value.toString().padStart(2, '0'));

type Props = {
  slots: LockscreenSlotRow[];
  form: LockscreenSlotForm;
  editorOpen: boolean;
  loading: boolean;
  saving: boolean;
  onFormChange: Dispatch<SetStateAction<LockscreenSlotForm>>;
  onCreate: () => void;
  onEdit: (slot: LockscreenSlotRow) => void;
  onClose: () => void;
  onSave: (event: FormEvent) => void;
  onToggle: (slot: LockscreenSlotRow) => void;
  onDelete: (slot: LockscreenSlotRow) => void;
};

export function LockscreenPage({
  slots, form, editorOpen, loading, saving, onFormChange, onCreate, onEdit, onClose, onSave, onToggle, onDelete,
}: Props) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [localPreview, setLocalPreview] = useState('');

  useEffect(() => {
    if (!form.imageFile) {
      setLocalPreview('');
      return;
    }
    const objectUrl = URL.createObjectURL(form.imageFile);
    setLocalPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [form.imageFile]);

  useEffect(() => {
    if (!editorOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [editorOpen, onClose, saving]);

  const previewUrl = localPreview || form.imageUrl;

  function updateTimePart(part: 'hour' | 'minute', value: string) {
    const [hour = '', minute = ''] = form.slotTime.split(':');
    onFormChange({
      ...form,
      slotTime: part === 'hour' ? `${value}:${minute}` : `${hour}:${value}`,
    });
  }

  function removeSelectedImage() {
    if (imageInput.current) imageInput.current.value = '';
    onFormChange({ ...form, imageFile: null, imageUrl: '' });
  }

  function changeType(contentType: LockscreenContentType) {
    onFormChange({
      ...form,
      contentType,
    });
  }

  return (
    <section className="lockscreen-page" aria-labelledby="lockscreen-page-title">
      <header className="lockscreen-page-header">
        <div>
          <p className="section-kicker">Mobile content</p>
          <h1 id="lockscreen-page-title">Lock Screen</h1>
          <p>Manage Popup and Roadmap Quiz trigger times in one conflict-safe schedule.</p>
        </div>
        <button className="primary-button" type="button" onClick={onCreate}>
          <Plus size={17} /> Create
        </button>
      </header>

      <div className="lockscreen-unified-list" aria-busy={loading}>
        <div className="lockscreen-unified-head" aria-hidden="true">
          <span>Time</span><span>Type</span><span>Content</span><span>Status</span><span>Actions</span>
        </div>
        {loading && Array.from({ length: 4 }, (_, index) => <div className="lockscreen-unified-row lockscreen-skeleton" key={index} />)}
        {!loading && slots.map((slot) => (
          <article className="lockscreen-unified-row" key={slot.id}>
            <time className="lockscreen-slot" dateTime={slot.slot_time}>
              <CalendarClock size={18} /><strong>{slot.slot_time}</strong>
            </time>
            <span className={`lockscreen-type ${slot.content_type}`}>{slot.content_type}</span>
            <div className={`lockscreen-copy ${slot.content_type === 'popup' ? 'with-thumbnail' : ''}`}>
              {slot.content_type === 'popup' && slot.image_url && (
                <img className="lockscreen-list-thumbnail" src={slot.image_url} alt="" />
              )}
              <div>
                <strong>{slot.content_type === 'popup' ? slot.title : 'Roadmap Quiz'}</strong>
                {slot.content_type === 'popup'
                  ? <p>{slot.description}</p>
                  : <p>{slot.current_quiz_id ? `Current Quiz #${slot.current_quiz_id}` : 'Selected automatically at trigger time'}</p>}
              </div>
            </div>
            <button
              type="button"
              className={`status-toggle ${slot.is_active ? 'active' : ''}`}
              onClick={() => onToggle(slot)}
              disabled={saving}
              aria-pressed={slot.is_active}
            >
              <span aria-hidden="true" /> {slot.is_active ? 'Active' : 'Inactive'}
            </button>
            <div className="lockscreen-row-actions">
              <button type="button" onClick={() => onEdit(slot)} aria-label={`Edit slot ${slot.slot_time}`}><Edit3 size={16} /></button>
              <button className="delete" type="button" onClick={() => onDelete(slot)} aria-label={`Delete slot ${slot.slot_time}`}><Trash2 size={16} /></button>
            </div>
          </article>
        ))}
        {!loading && slots.length === 0 && (
          <EmptyState title="No Lockscreen content yet" text="Create a UTC Popup or Roadmap Quiz schedule." />
        )}
      </div>

      {editorOpen && (
        <div className="modal-backdrop lockscreen-modal-backdrop" role="presentation" onMouseDown={saving ? undefined : onClose}>
          <section className="lockscreen-modal" role="dialog" aria-modal="true" aria-labelledby="lockscreen-dialog-title" onMouseDown={(event) => event.stopPropagation()}>
            <header className="lockscreen-modal-header">
              <span className="modal-icon"><CalendarClock size={22} /></span>
              <div><p className="section-kicker">Lock Screen</p><h2 id="lockscreen-dialog-title">{form.id ? 'Edit slot' : 'Create slot'}</h2></div>
              <button className="modal-close" type="button" onClick={onClose} disabled={saving} aria-label="Close"><X size={18} /></button>
            </header>
            <form className="lockscreen-form" onSubmit={onSave}>
              <div className="lockscreen-form-fields">
                <label>
                  <span>Type <em>Required</em></span>
                  <select value={form.contentType} onChange={(event) => changeType(event.target.value as LockscreenContentType)}>
                    <option value="popup">Popup</option>
                    <option value="quiz">Quiz</option>
                  </select>
                </label>
                <label>
                  <span>{form.contentType === 'popup' ? 'Slot UTC' : 'Slot time'} <em>Required</em></span>
                  <div className="lockscreen-utc-slot">
                    <div className="lockscreen-utc-head" aria-hidden="true">
                      <span>Hour</span><span>Minute</span><span />
                    </div>
                    <div className="lockscreen-utc-inputs">
                      <select
                        value={form.slotTime.split(':')[0] ?? ''}
                        onChange={(event) => updateTimePart('hour', event.target.value)}
                        aria-label="UTC hour"
                        required
                      >
                        <option value="" disabled>--</option>
                        {HOUR_OPTIONS.map((hour) => <option value={hour} key={hour}>{hour}</option>)}
                      </select>
                      <strong aria-hidden="true">:</strong>
                      <select
                        value={form.slotTime.split(':')[1] ?? ''}
                        onChange={(event) => updateTimePart('minute', event.target.value)}
                        aria-label="UTC minute"
                        required
                      >
                        <option value="" disabled>--</option>
                        {MINUTE_OPTIONS.map((minute) => <option value={minute} key={minute}>{minute}</option>)}
                      </select>
                    </div>
                  </div>
                </label>

                <label className="lockscreen-active-field">
                  <input type="checkbox" checked={form.isActive} onChange={(event) => onFormChange({ ...form, isActive: event.target.checked })} />
                  <span><strong>Active</strong><small>Validate and enable this trigger time.</small></span>
                </label>
                {form.contentType === 'popup' ? (
                  <>
                    <label><span>Title <em>Required</em></span><input value={form.title} maxLength={255} onChange={(event) => onFormChange({ ...form, title: event.target.value })} placeholder="Time for English!" required /></label>
                    <label><span>Description <em>Required</em></span><textarea rows={6} value={form.description} maxLength={2000} onChange={(event) => onFormChange({ ...form, description: event.target.value })} placeholder="Your 5-minute speaking lesson is ready." required /></label>
                  </>
                ) : (
                  <div className="lockscreen-source-note">
                    <strong>Quiz source</strong>
                    <span>Roadmap Quiz</span>
                    <p>The backend selects a valid existing Quiz automatically. Questions and answers are not copied here.</p>
                  </div>
                )}
              </div>

              {form.contentType === 'popup' && (
                <div className="lockscreen-image-field">
                  <span>Image <em>Required</em></span>
                  <button type="button" className="lockscreen-image-picker" onClick={() => imageInput.current?.click()}>
                    {previewUrl ? <img src={previewUrl} alt="Lockscreen preview" /> : <ImagePlus size={28} />}
                    <span><ImagePlus size={16} /> {previewUrl ? 'Change image' : 'Choose image'}</span>
                  </button>
                  <input ref={imageInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => onFormChange({ ...form, imageFile: event.target.files?.[0] ?? null })} />
                  {previewUrl && (
                    <button type="button" className="lockscreen-remove-image" onClick={removeSelectedImage}>
                      Remove image
                    </button>
                  )}
                  <small>JPEG, PNG, WebP or GIF · maximum 5 MB</small>
                </div>
              )}

              <div className="lockscreen-modal-actions">
                <button className="ghost-button" type="button" onClick={onClose} disabled={saving}>Cancel</button>
                <button className="primary-button" type="submit" disabled={saving}><Save size={16} /> {saving ? 'Saving…' : 'Save slot'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
