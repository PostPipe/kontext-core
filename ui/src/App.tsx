import React, { useEffect, useRef, useState } from 'react';
import {
  FolderOpen, Settings,
  Plus, Search, Trash2, ChevronRight, Loader2, RefreshCw,
  Server, Zap, AlertCircle, Clock, BrainCircuit, Plug, CheckCircle
} from 'lucide-react';
import { Logo } from './components/Logo';
import {
  fetchProjects, deleteProject, fetchMcpConfig, type Project, type McpConfig,
  checkIntegrations, installIntegration, type IntegrationStatus
} from './api';
import ProjectWizardModal from './components/ProjectWizardModal';
import FirstRunWizard from './components/FirstRunWizard';
import ProjectDetailPanel from './components/ProjectDetailPanel';
import { ThemeToggle } from './components/ThemeToggle';
import './App.css';

type NavItem = 'projects' | 'settings';

function formatDate(dateStr: string) {
  const safe = dateStr.endsWith('Z') || dateStr.includes('+') || dateStr.includes('T') && dateStr.match(/[+-]\d{2}:\d{2}$/)
    ? dateStr
    : dateStr + 'Z';
  return new Date(safe).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
}

export default function App() {
  const [nav, setNav] = useState<NavItem>('projects');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [search, setSearch] = useState('');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [showRegister, setShowRegister] = useState(false);
  const [showFirstRun, setShowFirstRun] = useState(() => {
    return localStorage.getItem('kontext_first_run_completed') !== 'true';
  });
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [mcpConfig, setMcpConfig] = useState<McpConfig | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const checkBackend = async () => {
    try {
      await fetch('http://127.0.0.1:8000/');
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }
  };

  const loadProjects = async () => {
    setLoading(true);
    try {
      const data = await fetchProjects();
      setProjects(Array.isArray(data) ? data : []);
    } catch {
      setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshAll = async () => {
    setLoading(true);
    try {
      await fetch('http://127.0.0.1:8000/');
      setBackendOnline(true);
      await Promise.all([loadProjects(), loadMcpConfig()]);
    } catch {
      setBackendOnline(false);
      setLoading(false);
    }
  };

  const loadMcpConfig = async () => {
    try {
      const data = await fetchMcpConfig();
      setMcpConfig(data);
    } catch (err) {
      console.error('Failed to load MCP config:', err);
    }
  };

  useEffect(() => {
    checkBackend();
    loadProjects();
    loadMcpConfig();
  }, []);

  const handleDeleteClick = async (e: React.MouseEvent, project: Project) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (confirmId !== project.id) {
      setConfirmId(project.id);
      setTimeout(() => setConfirmId(null), 3000);
      return;
    }

    setDeletingId(project.id);
    setConfirmId(null);
    try {
      await deleteProject(project.id);
      if (selectedProject?.id === project.id) setSelectedProject(null);
      await loadProjects();
    } catch { /* ignore */ }
    finally { setDeletingId(null); }
  };

  const filteredProjects = projects.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    p.path.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="app-shell" style={{ position: 'relative', zIndex: 1 }}>
      {showFirstRun && (
        <FirstRunWizard onComplete={() => setShowFirstRun(false)} />
      )}
      {/* ───── Sidebar ───── */}
      <aside className="sidebar">
        {/* Logo */}
        <div className="sidebar-logo">
          <div className="logo-icon">
            <Logo width={36} height={36} />
          </div>
          <div>
            <span className="logo-name">Kontext</span>
            <span className="logo-tag">Memory Engine</span>
          </div>
        </div>

        {/* Nav */}
        <nav className="sidebar-nav">
          <button
            className={`nav-item ${nav === 'projects' ? 'active' : ''}`}
            onClick={() => setNav('projects')}
          >
            <FolderOpen size={16} />
            <span>Projects</span>
            {projects.length > 0 && (
              <span className="nav-count">{projects.length}</span>
            )}
          </button>
          <button
            className={`nav-item ${nav === 'settings' ? 'active' : ''}`}
            onClick={() => setNav('settings')}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
        </nav>

        {/* Status */}
        <div className="sidebar-status">
          <div className="status-row">
            <Server size={13} />
            <span>Core Engine</span>
            <div className={`status-dot ${backendOnline === true ? 'online' : backendOnline === false ? 'offline' : 'checking'}`} />
          </div>
          <div className="status-row">
            <Zap size={13} />
            <span>MCP Server</span>
            <div className="status-dot mcp" />
          </div>
          <p className="status-hint">
            {backendOnline === false
              ? '⚠ Core Engine offline. Start uvicorn.'
              : backendOnline === true
              ? 'All systems operational'
              : 'Checking status…'}
          </p>
          {/* Theme toggle */}
          <div className="sidebar-theme-row">
            <span className="status-hint" style={{ flex: 1 }}>Appearance</span>
            <ThemeToggle variant='circle-blur' start='bottom-up' />
          </div>
        </div>
      </aside>

      {/* ───── Main ───── */}
      <main className="main-content">
        {nav === 'projects' ? (
          <>
            {/* Topbar */}
            <div className="topbar">
              <div className="topbar-left">
                <h1 className="page-title">Projects</h1>
                <span className="page-count badge badge-violet">
                  {filteredProjects.length} registered
                </span>
              </div>
              <div className="topbar-right">
                <div className="search-wrap">
                  <Search size={14} className="search-icon" />
                  <input
                    ref={searchRef}
                    className="search-input"
                    placeholder="Search projects…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                <button className="btn btn-ghost btn-sm" onClick={loadProjects} title="Refresh">
                  <RefreshCw size={14} />
                </button>
                <button className="btn btn-primary" onClick={() => setShowRegister(true)}>
                  <Plus size={15} />
                  Register Project
                </button>
              </div>
            </div>

            {/* Offline banner */}
            {backendOnline === false && (
              <div className="offline-banner fade-in">
                <AlertCircle size={16} />
                <span>Core Engine is offline. Run: <code>python -m uvicorn main:app --reload</code> inside the <code>core/</code> directory.</span>
              </div>
            )}

            {/* Projects grid */}
            <div className={`projects-area ${selectedProject ? 'with-panel' : ''}`}>
              <div className="projects-grid">
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="project-card-skeleton glass">
                      <div className="skeleton" style={{ height: 18, width: '60%', marginBottom: 12 }} />
                      <div className="skeleton" style={{ height: 13, width: '90%', marginBottom: 8 }} />
                      <div className="skeleton" style={{ height: 13, width: '40%' }} />
                    </div>
                  ))
                ) : filteredProjects.length === 0 ? (
                  <div className="empty-projects fade-in">
                    {backendOnline === false ? (
                      <>
                        <Server size={40} style={{ color: 'var(--accent-red)' }} />
                        <h2>Core Engine is Offline</h2>
                        <p>We couldn't connect to the backend server. Please make sure it's running.</p>
                        <button className="btn btn-primary" onClick={handleRefreshAll}>
                          <RefreshCw size={15} /> Refresh Connection
                        </button>
                        <p style={{ fontSize: '12px', marginTop: '8px', opacity: 0.7 }}>
                          If refreshing doesn't fix it, try restarting the app or your PC.
                        </p>
                      </>
                    ) : search ? (
                      <>
                        <Search size={40} />
                        <h2>No results for "{search}"</h2>
                        <p>Try a different project name or path.</p>
                      </>
                    ) : (
                      <>
                        <FolderOpen size={40} />
                        <h2>No projects registered</h2>
                        <p>Register your first project to start building its memory.</p>
                        <button className="btn btn-primary" onClick={() => setShowRegister(true)}>
                          <Plus size={15} /> Register Project
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  filteredProjects.map(p => (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      className={`project-card glass fade-in ${selectedProject?.id === p.id ? 'selected' : ''}`}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        setSelectedProject(prev => prev?.id === p.id ? null : p);
                      }}
                      onKeyDown={e => e.key === 'Enter' && setSelectedProject(prev => prev?.id === p.id ? null : p)}
                    >
                      {/* Card main content */}
                      <div className="card-top-area">
                        <div className="card-header-row">
                          <div className="card-icon">
                            <FolderOpen size={16} />
                          </div>
                          <div className="card-badge-row">
                            <span className="badge badge-green">
                              <span className="dot-pulse" /> Active
                            </span>
                          </div>
                        </div>

                        <h3 className="card-name">{p.name}</h3>
                        <p className="card-path font-mono">{p.path}</p>

                        <div className="card-meta">
                          <Clock size={11} />
                          <span>Registered {formatDate(p.created_at)}</span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="card-actions">
                        <span className="card-view-hint">
                          View Memory <ChevronRight size={13} />
                        </span>
                        <button
                          className={`btn btn-sm ${confirmId === p.id ? 'btn-danger' : 'btn-ghost'}`}
                          onClick={e => handleDeleteClick(e, p)}
                          disabled={deletingId === p.id}
                        >
                          {deletingId === p.id ? <Loader2 size={12} className="spinner" /> : <Trash2 size={12} />}
                          <span className="btn-text">{confirmId === p.id ? 'Click to Confirm' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Side panel */}
              {selectedProject && (
                <ProjectDetailPanel
                  project={selectedProject}
                  onClose={() => setSelectedProject(null)}
                />
              )}
            </div>
          </>
        ) : (
          <SettingsPage onBackendCheck={checkBackend} mcpConfig={mcpConfig} />
        )}
      </main>

      {showRegister && (
        <ProjectWizardModal
          onClose={() => setShowRegister(false)}
          onCreated={loadProjects}
        />
      )}
    </div>
  );
}

function SettingsPage({ onBackendCheck, mcpConfig }: { onBackendCheck: () => void; mcpConfig: McpConfig | null }) {
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [installing, setInstalling] = useState<'gemini' | 'claude' | null>(null);
  const [installedSuccess, setInstalledSuccess] = useState<'gemini' | 'claude' | null>(null);

  const loadIntegrations = async () => {
    try {
      const status = await checkIntegrations();
      setIntegrationStatus(status);
    } catch (e) {
      console.error('Failed to load integrations', e);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const handleInstallIntegration = async (target: 'gemini' | 'claude', path: string) => {
    if (!mcpConfig) return;
    setInstalling(target);
    try {
      let finalCommand = mcpConfig.command;
      const isWindows = navigator.userAgent.includes('Win');
      
      if (isWindows && finalCommand.endsWith('kontext-mcp')) {
        finalCommand += '.exe';
      } else if (!isWindows && finalCommand.endsWith('kontext-mcp.exe')) {
        finalCommand = finalCommand.slice(0, -4);
      }

      await installIntegration(path, finalCommand, mcpConfig.args);
      await loadIntegrations();
      setInstalledSuccess(target);
      setTimeout(() => setInstalledSuccess(null), 2000);
    } catch (e) {
      console.error(`Failed to install ${target} integration`, e);
    } finally {
      setInstalling(null);
    }
  };

  return (
    <div className="settings-page fade-in">
      <div className="topbar">
        <div className="topbar-left">
          <h1 className="page-title">Settings</h1>
        </div>
      </div>

      <div className="settings-grid">
        <div className="settings-card glass">
          <div className="settings-card-header">
            <Server size={18} />
            <h3>Core Engine</h3>
          </div>
          <p className="settings-desc">
            The FastAPI backend runs locally on port <code>8000</code> and manages the central project registry.
          </p>
          <div className="settings-code-block">
            <span className="code-comment"># Status: Running (locally on port 8000)</span>
            <span>http://127.0.0.1:8000/</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onBackendCheck}>
            <RefreshCw size={13} /> Recheck Connection
          </button>
        </div>

        <div className="settings-card glass">
          <div className="settings-card-header">
            <Zap size={18} />
            <h3>MCP Server</h3>
          </div>
          <p className="settings-desc">
            The MCP server exposes Kontext tools (<code>get_context</code>, <code>store_decision</code>, <code>store_note</code>) to AI agents via stdio.
          </p>
          <div className="settings-code-block" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {mcpConfig ? (
              <>
                <span className="code-comment"># Command</span>
                <span className="font-mono" style={{ wordBreak: 'break-all', userSelect: 'all' }}>
                  {mcpConfig.command}
                </span>
                {mcpConfig.args && mcpConfig.args.length > 0 && (
                  <>
                    <span className="code-comment" style={{ marginTop: '6px' }}># Arguments</span>
                    <span className="font-mono" style={{ wordBreak: 'break-all', userSelect: 'all' }}>
                      {mcpConfig.args.join(' ')}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                Configuration unavailable (Backend is offline)
              </span>
            )}
          </div>
        </div>

        <div className="settings-card glass">
          <div className="settings-card-header">
            <BrainCircuit size={18} />
            <h3>Hybrid Architecture</h3>
          </div>
          <p className="settings-desc">
            Each registered project gets a <code>.kontext/memory.db</code> file inside its own folder. This file can be committed to Git, making your project intelligence portable and shareable.
          </p>
          <div className="settings-kv">
            <div className="kv-row">
              <span className="kv-key">Central Registry</span>
              <span className="kv-val font-mono">core/kontext.db</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Project Memory</span>
              <span className="kv-val font-mono">{'<project>/.kontext/memory.db'}</span>
            </div>
          </div>
        </div>

        {/* Global Integrations */}
        <div className="settings-card glass" style={{ gridColumn: '1 / -1' }}>
          <div className="settings-card-header">
            <Plug size={18} />
            <h3>AI Integrations</h3>
          </div>
          <p className="settings-desc">
            Automatically inject the Kontext MCP server into your global AI clients.
          </p>
          
          <div className="integrations-list">
            {/* Gemini */}
            <div className="integration-item">
              <div className="integration-info">
                <span className="integration-name">Gemini (Antigravity)</span>
                <span className="integration-status">
                  {integrationStatus?.gemini.exists ? 'Config found' : 'No config detected'}
                </span>
              </div>
              <button 
                className={`btn btn-sm ${installedSuccess === 'gemini' ? 'btn-success' : 'btn-ghost'}`}
                disabled={!mcpConfig || installing === 'gemini' || installedSuccess === 'gemini'}
                onClick={() => handleInstallIntegration('gemini', integrationStatus?.gemini.path || '')}
              >
                {installing === 'gemini' ? <Loader2 size={13} className="spinner" /> : 
                 installedSuccess === 'gemini' ? <CheckCircle size={13} /> : <Plus size={13} />}
                {installedSuccess === 'gemini' ? 'Connected!' : 'Connect'}
              </button>
            </div>
            
            {/* Claude Desktop */}
            <div className="integration-item">
              <div className="integration-info">
                <span className="integration-name">Claude Desktop</span>
                <span className="integration-status">
                  {integrationStatus?.claude.exists ? 'Config found' : 'No config detected'}
                </span>
              </div>
              <button 
                className={`btn btn-sm ${installedSuccess === 'claude' ? 'btn-success' : 'btn-ghost'}`}
                disabled={!mcpConfig || installing === 'claude' || installedSuccess === 'claude'}
                onClick={() => handleInstallIntegration('claude', integrationStatus?.claude.path || '')}
              >
                {installing === 'claude' ? <Loader2 size={13} className="spinner" /> : 
                 installedSuccess === 'claude' ? <CheckCircle size={13} /> : <Plus size={13} />}
                {installedSuccess === 'claude' ? 'Connected!' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
