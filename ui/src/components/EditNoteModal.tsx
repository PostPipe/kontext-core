import React, { useState } from 'react';
import { X, FileText, StickyNote } from 'lucide-react';
import { updateNote, type Note, type UpdateNotePayload } from '../api';

interface Props {
  projectId: number;
  projectName: string;
  note: Note;
  onClose: () => void;
  onUpdated: () => void;
}

export default function EditNoteModal({ projectId, projectName, note, onClose, onUpdated }: Props) {
  const [form, setForm] = useState<UpdateNotePayload>({
    title: note.title,
    content: note.content,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim() || !form.content?.trim()) return;

    setLoading(true);
    setError('');

    try {
      await updateNote(projectId, note.id, form);
      onUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update note');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal glass fade-in" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <div className="modal-icon modal-icon-amber">
              <StickyNote size={18} />
            </div>
            <div>
              <h2 className="modal-title">Edit Note</h2>
              <p className="modal-sub-tag">in <span className="highlight">{projectName}</span></p>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label"><FileText size={13} /> Title</label>
            <input
              className="input"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              autoFocus
            />
          </div>
          <div className="form-group">
            <label className="form-label"><StickyNote size={13} /> Content</label>
            <textarea
              className="input textarea"
              value={form.content}
              onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              rows={5}
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading || !form.title?.trim() || !form.content?.trim()}>
              {loading ? 'Saving…' : 'Update Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
