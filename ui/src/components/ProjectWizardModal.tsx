import { useState } from 'react';
import { X, FolderOpen, Tag, Info, ChevronRight, ChevronLeft, CheckCircle } from 'lucide-react';
import { createProject } from '../api';

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export default function ProjectWizardModal({ onClose, onCreated }: Props) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handlePathChange = (val: string) => {
    const normalized = val.replace(/\\/g, '/');
    setPath(normalized);
    if (!name && normalized.includes('/')) {
      const parts = normalized.split('/').filter(Boolean);
      if (parts.length > 0) {
        setName(parts[parts.length - 1]);
      }
    }
  };

  const handleNext = () => {
    if (step === 1 && !path.trim()) {
      setError('Please provide a valid directory path.');
      return;
    }
    if (step === 2 && !name.trim()) {
      setError('Project name is required.');
      return;
    }
    setError('');
    setStep(s => s + 1);
  };

  const handleBack = () => {
    setError('');
    setStep(s => s - 1);
  };

  const handleSubmit = async () => {
    if (!name.trim() || !path.trim()) return;
    setLoading(true);
    setError('');

    try {
      await createProject({ 
        name: name.trim(), 
        path: path.trim(),
        description: description.trim() || undefined
      });
      setSuccess(true);
      onCreated();
      setTimeout(() => {
        onClose();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to register project');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal glass fade-in" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
        <div className="modal-header">
          <div className="modal-title-row">
            <div className="modal-icon">
              <FolderOpen size={18} />
            </div>
            <h2 className="modal-title">New Project Wizard</h2>
          </div>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose} disabled={loading || success}>
            <X size={16} />
          </button>
        </div>

        {!success ? (
          <>
            <div className="wizard-progress" style={{ display: 'flex', gap: '4px', margin: '16px 0', padding: '0 20px' }}>
              <div style={{ flex: 1, height: '4px', background: step >= 1 ? 'var(--accent-violet)' : 'var(--bg-input)', borderRadius: '2px', transition: 'all 0.3s' }} />
              <div style={{ flex: 1, height: '4px', background: step >= 2 ? 'var(--accent-violet)' : 'var(--bg-input)', borderRadius: '2px', transition: 'all 0.3s' }} />
              <div style={{ flex: 1, height: '4px', background: step >= 3 ? 'var(--accent-violet)' : 'var(--bg-input)', borderRadius: '2px', transition: 'all 0.3s' }} />
            </div>

            <div className="modal-body" style={{ padding: '0 20px 20px' }}>
              {step === 1 && (
                <div className="slide-in-right">
                  <h3 style={{ marginBottom: '16px', fontSize: '15px' }}>Step 1: Choose Location</h3>
                  <div className="form-group">
                    <label className="form-label">
                      <FolderOpen size={13} /> Absolute Directory Path
                    </label>
                    <input
                      className="input font-mono"
                      type="text"
                      placeholder="e.g. d:/Codes/my-awesome-app"
                      value={path}
                      onChange={e => handlePathChange(e.target.value)}
                      autoFocus
                    />
                    <p className="form-hint">Paste the full path to your existing workspace folder.</p>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="slide-in-right">
                  <h3 style={{ marginBottom: '16px', fontSize: '15px' }}>Step 2: Project Details</h3>
                  <div className="form-group">
                    <label className="form-label">
                      <Tag size={13} /> Project Name
                    </label>
                    <input
                      className="input"
                      type="text"
                      value={name}
                      onChange={e => setName(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">
                      Description (Optional)
                    </label>
                    <textarea
                      className="input"
                      style={{ minHeight: '80px', resize: 'vertical' }}
                      placeholder="Briefly describe this project's purpose..."
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="slide-in-right">
                  <h3 style={{ marginBottom: '16px', fontSize: '15px' }}>Step 3: Initialization</h3>
                  <div className="permission-info" style={{ marginTop: 0 }}>
                    <span className="permission-info-title">
                      <Info size={13} /> Memory Engine Setup
                    </span>
                    <p>
                      Kontext will create a <code>.kontext/memory.db</code> file in <strong>{path}</strong> to store project intelligence locally.
                    </p>
                    <p style={{ marginTop: '8px' }}>
                      When your AI agent starts in this workspace, select <strong>"Always Allow"</strong> on the IDE permission prompt to let the agent work autonomously.
                    </p>
                  </div>
                </div>
              )}

              {error && <div className="form-error" style={{ marginTop: '16px' }}>{error}</div>}
            </div>

            <div className="modal-actions" style={{ padding: '16px 20px 20px', display: 'flex', justifyContent: 'space-between', marginTop: 'auto' }}>
              {step > 1 ? (
                <button type="button" className="btn btn-ghost" onClick={handleBack} disabled={loading}>
                  <ChevronLeft size={16} /> Back
                </button>
              ) : (
                <div /> // Spacer
              )}
              
              {step < 3 ? (
                <button type="button" className="btn btn-primary" onClick={handleNext}>
                  Next <ChevronRight size={16} />
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={loading}>
                  {loading ? 'Initializing...' : 'Complete Setup'}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="modal-body fade-in" style={{ padding: '40px 20px', textAlign: 'center' }}>
            <CheckCircle size={48} color="var(--accent-green)" style={{ margin: '0 auto 16px' }} />
            <h3 style={{ fontSize: '18px', marginBottom: '8px' }}>Project Created!</h3>
            <p style={{ color: 'var(--text-secondary)' }}>Your memory engine is ready.</p>
          </div>
        )}
      </div>
    </div>
  );
}
