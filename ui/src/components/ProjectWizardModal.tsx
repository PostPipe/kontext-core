import { useState } from 'react';
import { X, FolderOpen, Tag, Info, ChevronRight, ChevronLeft, CheckCircle } from 'lucide-react';
import { createProject, writeLocalMcp, fetchMcpConfig } from '../api';

let ipcRenderer: any = null;
if (typeof window !== 'undefined' && (window as any).require) {
  try {
    const electron = (window as any).require('electron');
    ipcRenderer = electron.ipcRenderer;
  } catch (e) {
    // ignore
  }
}

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export default function ProjectWizardModal({ onClose, onCreated }: Props) {
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [description, setDescription] = useState('');
  const [enableLocalMcp, setEnableLocalMcp] = useState(true);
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
      
      if (enableLocalMcp) {
        try {
          const mcpConfig = await fetchMcpConfig();
          if (mcpConfig) {
            let finalCommand = mcpConfig.command;
            const isWindows = typeof navigator !== 'undefined' && navigator.userAgent.includes('Win');
            
            if (isWindows && finalCommand.endsWith('kontext-mcp')) {
              finalCommand += '.exe';
            } else if (!isWindows && finalCommand.endsWith('kontext-mcp.exe')) {
              finalCommand = finalCommand.slice(0, -4);
            }

            await writeLocalMcp(path.trim(), finalCommand, mcpConfig.args);
          }
        } catch (e) {
          console.error('Failed to configure local MCP:', e);
        }
      }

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
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        className="input font-mono"
                        type="text"
                        placeholder="e.g. d:/Codes/my-awesome-app"
                        value={path}
                        onChange={e => handlePathChange(e.target.value)}
                        style={{ flex: 1 }}
                        autoFocus
                      />
                      {ipcRenderer && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={async () => {
                            try {
                              const resPath = await ipcRenderer.invoke('select-directory');
                              if (resPath) {
                                handlePathChange(resPath);
                              }
                            } catch (e) {
                              console.error('Failed to open directory dialog', e);
                            }
                          }}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          <FolderOpen size={14} /> Browse
                        </button>
                      )}
                    </div>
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
                  
                  <div style={{ marginTop: '16px' }} className="form-group">
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                      <input 
                        type="checkbox" 
                        checked={enableLocalMcp}
                        onChange={e => setEnableLocalMcp(e.target.checked)}
                        style={{ marginTop: '3px' }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 500, fontSize: '13px' }}>Auto-configure local MCP for Cursor IDE</div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Adds a <code>.cursor/mcp.json</code> file to automatically register Kontext tools when you open this project.
                        </div>
                      </div>
                    </label>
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
