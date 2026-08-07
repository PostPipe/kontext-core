import React, { useState } from 'react';
import { X, Lightbulb, GitBranch, ArrowLeftRight, ToggleLeft } from 'lucide-react';
import { createDecision, type CreateDecisionPayload } from '../api';

interface Props {
  projectId: number;
  projectName: string;
  onClose: () => void;
  onCreated: () => void;
}

export default function AddDecisionModal({ projectId, projectName, onClose, onCreated }: Props) {
  const [form, setForm] = useState<CreateDecisionPayload>({
    title: '',
    decision: '',
    reason: '',
    alternatives: '',
    trade_offs: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const update = (field: keyof CreateDecisionPayload, value: string) =>
    setForm(f => ({ ...f, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.decision.trim() || !form.reason.trim()) return;

    setLoading(true);
    setError('');

    try {
      await createDecision(projectId, {
        ...form,
        alternatives: form.alternatives?.trim() || undefined,
        trade_offs: form.trade_offs?.trim() || undefined,
      });
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save decision');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-wide glass fade-in" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <div className="modal-icon modal-icon-cyan">
              <GitBranch size={18} />
            </div>
            <div>
              <h2 className="modal-title">New Architecture Decision</h2>
              <p className="modal-sub-tag">in <span className="highlight">{projectName}</span></p>
            </div>
          </div>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label"><Lightbulb size={13} /> Title</label>
              <input className="input" placeholder="e.g. Use SQLite with WAL" value={form.title} onChange={e => update('title', e.target.value)} autoFocus />
            </div>
            <div className="form-group">
              <label className="form-label"><ToggleLeft size={13} /> Decision</label>
              <input className="input" placeholder="What was decided?" value={form.decision} onChange={e => update('decision', e.target.value)} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label"><GitBranch size={13} /> Reason</label>
            <textarea className="input textarea" placeholder="Why was this decision made?" value={form.reason} onChange={e => update('reason', e.target.value)} rows={3} />
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label optional"><ArrowLeftRight size={13} /> Alternatives <span>(optional)</span></label>
              <textarea className="input textarea" placeholder="What alternatives were considered?" value={form.alternatives} onChange={e => update('alternatives', e.target.value)} rows={2} />
            </div>
            <div className="form-group">
              <label className="form-label optional"><ArrowLeftRight size={13} /> Trade-offs <span>(optional)</span></label>
              <textarea className="input textarea" placeholder="What are the downsides?" value={form.trade_offs} onChange={e => update('trade_offs', e.target.value)} rows={2} />
            </div>
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading || !form.title.trim() || !form.decision.trim() || !form.reason.trim()}>
              {loading ? 'Saving…' : 'Save Decision'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
