import React, { useState } from 'react';
import { X, FileText, StickyNote } from 'lucide-react';
import { createNote, type CreateNotePayload } from '../api';

interface Props {
  projectId: number;
  projectName: string;
  onClose: () => void;
  onCreated: () => void;
}

export default function AddNoteModal({ projectId, projectName, onClose, onCreated }: Props) {
  const [form, setForm] = useState<CreateNotePayload>({ title: '', content: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim()) return;

    setLoading(true);
    setError('');

    try {
      await createNote(projectId, form);
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save note');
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
              <h2 className="modal-title">New Project Note</h2>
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
              placeholder="e.g. Coding conventions"
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              autoFocus
            />
          </div>
          <div className="form-group">
            <label className="form-label"><StickyNote size={13} /> Content</label>
            <textarea
              className="input textarea"
              placeholder="Write your note, rule, or preference..."
              value={form.content}
              onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              rows={5}
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading || !form.title.trim() || !form.content.trim()}>
              {loading ? 'Saving…' : 'Save Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
