import { useState, type FormEvent } from 'react';
import { CheckCircle, FolderOpen, Loader2, Plus, X } from 'lucide-react';
import { createProject, writeLocalMcp, fetchMcpConfig } from '../api';

let ipcRenderer: any = null;
if (typeof window !== 'undefined' && (window as any).require) {
  try {
    const electron = (window as any).require('electron');
    ipcRenderer = electron.ipcRenderer;
  } catch {
    ipcRenderer = null;
  }
}

interface Props {
  onClose: () => void;
  onCreated: () => void;
}

export default function ProjectWizardModal({ onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [path, setPath] = useState('');
  const [description, setDescription] = useState('');
  const [enableLocalMcp, setEnableLocalMcp] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handlePathChange = (value: string) => {
    const normalized = value.replace(/\\/g, '/');
    setPath(normalized);
    if (!name && normalized.includes('/')) {
      const parts = normalized.split('/').filter(Boolean);
      if (parts.length > 0) setName(parts[parts.length - 1]);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!path.trim()) {
      setError('Choose a project folder.');
      return;
    }
    if (!name.trim()) {
      setError('Enter a project name.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await createProject({
        name: name.trim(),
        path: path.trim(),
        description: description.trim() || undefined,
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
        } catch (configError) {
          console.error('Failed to configure local MCP:', configError);
        }
      }

      setSuccess(true);
      onCreated();
      setTimeout(onClose, 1200);
    } catch (submitError: any) {
      setError(submitError.message || 'Could not add project.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal glass fade-in" onClick={event => event.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-row">
            <div className="modal-icon"><FolderOpen size={17} /></div>
            <h2 className="modal-title">Add project</h2>
          </div>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose} disabled={loading || success} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        {success ? (
          <div className="modal-success fade-in">
            <CheckCircle size={36} />
            <h3>Project added</h3>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Project folder</label>
              <div className="input-with-action">
                <input
                  className="input font-mono"
                  type="text"
                  placeholder="/path/to/project"
                  value={path}
                  onChange={event => handlePathChange(event.target.value)}
                  autoFocus
                />
                {ipcRenderer && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={async () => {
                      try {
                        const selectedPath = await ipcRenderer.invoke('select-directory');
                        if (selectedPath) handlePathChange(selectedPath);
                      } catch (dialogError) {
                        console.error('Failed to open directory dialog', dialogError);
                      }
                    }}
                  >
                    Browse
                  </button>
                )}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Name</label>
              <input
                className="input"
                type="text"
                placeholder="my-project"
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label optional">Description <span>Optional</span></label>
              <textarea
                className="input textarea"
                placeholder="Short description"
                value={description}
                onChange={event => setDescription(event.target.value)}
                rows={2}
              />
            </div>

            <label className="setup-checkbox">
              <input
                type="checkbox"
                checked={enableLocalMcp}
                onChange={event => setEnableLocalMcp(event.target.checked)}
              />
              <span>Configure Cursor MCP</span>
            </label>

            {error && <div className="form-error">{error}</div>}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? <Loader2 size={14} className="spinner" /> : <Plus size={14} />}
                {loading ? 'Adding...' : 'Add project'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
