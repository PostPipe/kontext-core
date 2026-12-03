import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle,
  Clock,
  Copy,
  Database,
  FolderOpen,
  FolderSearch,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings,
  Terminal,
  Trash2,
  Unplug,
  Zap,
} from 'lucide-react';
import { Logo } from './components/Logo';
import {
  fetchProjects,
  deleteProject,
  fetchMcpConfig,
  type Project,
  type McpConfig,
  checkIntegrations,
  installIntegration,
  uninstallIntegration,
  selectMcpConfigFile,
  type IntegrationStatus,
} from './api';
import ProjectWizardModal from './components/ProjectWizardModal';
import FirstRunWizard from './components/FirstRunWizard';
import ProjectDetailPanel from './components/ProjectDetailPanel';
import { ThemeToggle } from './components/ThemeToggle';
import './App.css';

type NavItem = 'projects' | 'settings';

const APP_VERSION = '1.1.0';

function formatDate(dateStr: string) {
  const safe = dateStr.endsWith('Z') || dateStr.includes('+') || dateStr.includes('T') && dateStr.match(/[+-]\d{2}:\d{2}$/)
    ? dateStr
    : dateStr + 'Z';
  return new Date(safe).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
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

  const loadMcpConfig = async () => {
    try {
      const data = await fetchMcpConfig();
      setMcpConfig(data);
    } catch (err) {
      console.error('Failed to load MCP config:', err);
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
    } catch (error) {
      console.error('Failed to remove project:', error);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredProjects = projects.filter(project =>
    project.name.toLowerCase().includes(search.toLowerCase()) ||
    project.path.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="app-shell">
      {showFirstRun && <FirstRunWizard onComplete={() => setShowFirstRun(false)} />}

      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-icon"><Logo width={30} height={30} /></div>
          <span className="logo-name">Kontext</span>
          <span className="version-badge">v{APP_VERSION}</span>
        </div>

        <nav className="sidebar-nav">
          <span className="nav-section-label">Workspace</span>
          <button
            className={`nav-item ${nav === 'projects' ? 'active' : ''}`}
            onClick={() => setNav('projects')}
          >
            <FolderOpen size={16} />
            <span>Projects</span>
            {projects.length > 0 && <span className="nav-count">{projects.length}</span>}
          </button>
          <button
            className={`nav-item ${nav === 'settings' ? 'active' : ''}`}
            onClick={() => setNav('settings')}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
        </nav>

        <div className="sidebar-status">
          <div className="system-status">
            <span className={`status-dot ${backendOnline === true ? 'online' : backendOnline === false ? 'offline' : 'checking'}`} />
            <div>
              <span className="status-title">
                {backendOnline === false ? 'Core offline' : backendOnline === true ? 'System online' : 'Connecting'}
              </span>
              <span className="status-hint">Local workspace</span>
            </div>
          </div>
          <div className="sidebar-theme-row">
            <span>Theme</span>
            <ThemeToggle variant="circle-blur" start="bottom-up" />
          </div>
          <span className="app-version">Kontext {APP_VERSION}</span>
        </div>
      </aside>

      <main className="main-content">
        {nav === 'projects' ? (
          <>
            <header className="topbar">
              <div className="topbar-left">
                <div className="page-heading">
                  <h1 className="page-title">Projects</h1>
                  <p>{projects.length} local workspaces</p>
                </div>
              </div>
              <div className="topbar-right">
                <div className="search-wrap">
                  <Search size={14} className="search-icon" />
                  <input
                    ref={searchRef}
                    className="search-input"
                    placeholder="Search..."
                    aria-label="Search projects"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                <button className="btn btn-ghost btn-sm icon-btn" onClick={loadProjects} title="Refresh" aria-label="Refresh projects">
                  <RefreshCw size={14} />
                </button>
                <button className="btn btn-primary" onClick={() => setShowRegister(true)}>
                  <Plus size={15} />
                  Add project
                </button>
              </div>
            </header>

            {backendOnline === false && (
              <div className="offline-banner fade-in">
                <AlertCircle size={15} />
                <span>Core is offline.</span>
                <button onClick={handleRefreshAll}>Try again</button>
              </div>
            )}

            <div className={`projects-area ${selectedProject ? 'with-panel' : ''}`}>
              <div className="projects-grid">
                {loading ? (
                  Array.from({ length: 6 }).map((_, index) => (
                    <div key={index} className="project-card-skeleton">
                      <div className="skeleton" style={{ height: 16, width: '55%', marginBottom: 14 }} />
                      <div className="skeleton" style={{ height: 12, width: '85%', marginBottom: 28 }} />
                      <div className="skeleton" style={{ height: 11, width: '35%' }} />
                    </div>
                  ))
                ) : filteredProjects.length === 0 ? (
                  <div className="empty-projects fade-in">
                    {backendOnline === false ? (
                      <>
                        <Server size={30} />
                        <h2>Core offline</h2>
                        <p>The local server is unavailable.</p>
                        <button className="btn btn-primary" onClick={handleRefreshAll}>
                          <RefreshCw size={14} /> Try again
                        </button>
                      </>
                    ) : search ? (
                      <>
                        <Search size={30} />
                        <h2>No projects found</h2>
                        <p>Try another search.</p>
                      </>
                    ) : (
                      <>
                        <FolderOpen size={30} />
                        <h2>No projects yet</h2>
                        <p>Add a workspace to get started.</p>
                        <button className="btn btn-primary" onClick={() => setShowRegister(true)}>
                          <Plus size={14} /> Add project
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  filteredProjects.map(project => (
                    <div
                      key={project.id}
                      role="button"
                      tabIndex={0}
                      className={`project-card fade-in ${selectedProject?.id === project.id ? 'selected' : ''}`}
                      onClick={e => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        setSelectedProject(previous => previous?.id === project.id ? null : project);
                      }}
                      onKeyDown={e => e.key === 'Enter' && setSelectedProject(previous => previous?.id === project.id ? null : project)}
                    >
                      <div className="card-top-area">
                        <div className="card-header-row">
                          <div className="card-icon"><FolderOpen size={16} /></div>
                          <ArrowUpRight size={15} className="card-open-icon" />
                        </div>
                        <h3 className="card-name">{project.name}</h3>
                        <p className="card-path" title={project.path}>{project.path}</p>
                      </div>

                      <div className="card-actions">
                        <span className="card-meta">
                          <Clock size={11} />
                          {formatDate(project.created_at)}
                        </span>
                        <button
                          className={`btn btn-sm ${confirmId === project.id ? 'btn-danger' : 'btn-ghost'}`}
                          onClick={e => handleDeleteClick(e, project)}
                          disabled={deletingId === project.id}
                          aria-label={confirmId === project.id ? `Confirm removal of ${project.name}` : `Remove ${project.name}`}
                          title={confirmId === project.id ? 'Click again to confirm' : 'Remove'}
                        >
                          {deletingId === project.id ? <Loader2 size={12} className="spinner" /> : <Trash2 size={12} />}
                          <span className="btn-text">{confirmId === project.id ? 'Confirm' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {selectedProject && (
                <ProjectDetailPanel project={selectedProject} onClose={() => setSelectedProject(null)} />
              )}
            </div>
          </>
        ) : (
          <SettingsPage onBackendCheck={checkBackend} backendOnline={backendOnline} mcpConfig={mcpConfig} />
        )}
      </main>

      {showRegister && (
        <ProjectWizardModal onClose={() => setShowRegister(false)} onCreated={loadProjects} />
      )}
    </div>
  );
}

type ClientKey = keyof IntegrationStatus;

interface ClientMeta {
  key: ClientKey;
  name: string;
  rootKey: 'mcpServers' | 'servers';
}

const KNOWN_CLIENTS: ClientMeta[] = [
  { key: 'gemini', name: 'Gemini', rootKey: 'mcpServers' },
  { key: 'claude', name: 'Claude Desktop', rootKey: 'mcpServers' },
  { key: 'cursor', name: 'Cursor', rootKey: 'mcpServers' },
  { key: 'windsurf', name: 'Windsurf', rootKey: 'mcpServers' },
  { key: 'claudeCode', name: 'Claude Code', rootKey: 'mcpServers' },
  { key: 'vscode', name: 'VS Code', rootKey: 'servers' },
];

function resolvePlatformCommand(mcpConfig: McpConfig | null) {
  if (!mcpConfig) return { command: '', args: [] as string[] };
  let command = mcpConfig.command;
  const isWindows = navigator.userAgent.includes('Win');
  if (isWindows && command.endsWith('kontext-mcp')) {
    command += '.exe';
  } else if (!isWindows && command.endsWith('kontext-mcp.exe')) {
    command = command.slice(0, -4);
  }
  return { command, args: mcpConfig.args || [] };
}

function SettingsPage({
  onBackendCheck,
  backendOnline,
  mcpConfig,
}: {
  onBackendCheck: () => void;
  backendOnline: boolean | null;
  mcpConfig: McpConfig | null;
}) {
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);
  const [busyClient, setBusyClient] = useState<string | null>(null);
  const [flashSuccess, setFlashSuccess] = useState<string | null>(null);
  const [customPath, setCustomPath] = useState('');
  const [customRootKey, setCustomRootKey] = useState<'mcpServers' | 'servers'>('mcpServers');
  const [customMsg, setCustomMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const loadIntegrations = async () => {
    try {
      const status = await checkIntegrations();
      setIntegrationStatus(status);
    } catch (error) {
      console.error('Failed to load integrations', error);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const resolvedMcp = resolvePlatformCommand(mcpConfig);
  const universalJsonSnippet = JSON.stringify({
    mcpServers: {
      kontext: {
        command: resolvedMcp.command || 'kontext-mcp',
        args: resolvedMcp.args,
      },
    },
  }, null, 2);

  const handleCopy = (text: string, which: 'cmd' | 'json') => {
    navigator.clipboard.writeText(text);
    if (which === 'cmd') {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } else {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    }
  };

  const handleInstallIntegration = async (
    target: string,
    configPath: string,
    rootKey: 'mcpServers' | 'servers' = 'mcpServers'
  ) => {
    if (!mcpConfig || !configPath) return;
    setBusyClient(target);
    try {
      const res = await installIntegration(configPath, resolvedMcp.command, resolvedMcp.args, rootKey);
      if (res.success) {
        await loadIntegrations();
        setFlashSuccess(target);
        setTimeout(() => setFlashSuccess(null), 2000);
      }
    } catch (error) {
      console.error(`Failed to install ${target} integration`, error);
    } finally {
      setBusyClient(null);
    }
  };

  const handleUninstallIntegration = async (
    target: string,
    configPath: string,
    rootKey: 'mcpServers' | 'servers' = 'mcpServers'
  ) => {
    if (!configPath) return;
    setBusyClient(target);
    try {
      await uninstallIntegration(configPath, rootKey);
      await loadIntegrations();
    } catch (error) {
      console.error(`Failed to uninstall ${target} integration`, error);
    } finally {
      setBusyClient(null);
    }
  };

  const handleBrowseConfig = async () => {
    const picked = await selectMcpConfigFile();
    if (picked) {
      setCustomPath(picked);
      setCustomMsg(null);
    }
  };

  const handleCustomPlug = async () => {
    if (!customPath.trim() || !mcpConfig) return;
    setBusyClient('custom');
    setCustomMsg(null);
    try {
      const res = await installIntegration(customPath.trim(), resolvedMcp.command, resolvedMcp.args, customRootKey);
      if (res.success) {
        setCustomMsg({ type: 'ok', text: 'Client connected.' });
        await loadIntegrations();
      } else {
        setCustomMsg({ type: 'err', text: res.error || 'Could not update config.' });
      }
    } catch (error: any) {
      setCustomMsg({ type: 'err', text: error?.message || 'Could not update config.' });
    } finally {
      setBusyClient(null);
    }
  };

  const connectedCount = integrationStatus
    ? Object.values(integrationStatus).filter(client => client.connected).length
    : 0;

  return (
    <div className="settings-page fade-in">
      <header className="topbar">
        <div className="topbar-left">
          <div className="page-heading">
            <h1 className="page-title">Settings</h1>
            <p>Version {APP_VERSION}</p>
          </div>
        </div>
        <button
          className="btn btn-ghost btn-sm icon-btn"
          onClick={() => { onBackendCheck(); loadIntegrations(); }}
          title="Refresh"
          aria-label="Refresh settings"
        >
          <RefreshCw size={14} />
        </button>
      </header>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-top">
            <div className="settings-card-header">
              <div className="settings-icon-box"><Server size={15} /></div>
              <h3>Core</h3>
            </div>
            <span className={`status-label ${backendOnline ? 'online' : 'offline'}`}>
              <span className="status-dot" />
              {backendOnline ? 'Online' : 'Offline'}
            </span>
          </div>
          <div className="settings-code-block">
            <span className="code-comment">LOCAL ENDPOINT</span>
            <span className="font-mono">127.0.0.1:8000</span>
          </div>
          <div className="settings-card-footer">
            <button className="btn btn-ghost btn-sm" onClick={onBackendCheck}>
              <RefreshCw size={12} /> Check
            </button>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-top">
            <div className="settings-card-header">
              <div className="settings-icon-box"><Zap size={15} /></div>
              <h3>MCP server</h3>
            </div>
            <span className="badge badge-muted">stdio</span>
          </div>
          <div className="settings-code-block">
            <span className="code-comment">COMMAND</span>
            <span className="font-mono code-wrap">
              {mcpConfig ? resolvedMcp.command : 'Unavailable'}
            </span>
          </div>
          {mcpConfig && (
            <div className="settings-card-footer">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => handleCopy([resolvedMcp.command, ...resolvedMcp.args].join(' '), 'cmd')}
              >
                {copiedCmd ? <Check size={12} /> : <Copy size={12} />}
                {copiedCmd ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
        </section>

        <section className="settings-card settings-card-storage">
          <div className="settings-card-top">
            <div className="settings-card-header">
              <div className="settings-icon-box"><Database size={15} /></div>
              <h3>Local storage</h3>
            </div>
            <span className="badge badge-muted">SQLite</span>
          </div>
          <div className="settings-kv">
            <div className="kv-row">
              <span className="kv-key">Registry</span>
              <span className="kv-val font-mono">~/.kontext/kontext.db</span>
            </div>
            <div className="kv-row">
              <span className="kv-key">Project memory</span>
              <span className="kv-val font-mono">.kontext/memory.db</span>
            </div>
          </div>
        </section>

        <section className="settings-card settings-card-wide">
          <div className="settings-card-top">
            <div className="settings-card-header">
              <div className="settings-icon-box"><Plug size={15} /></div>
              <h3>AI clients</h3>
            </div>
            <span className="badge badge-muted">{connectedCount} connected</span>
          </div>

          <div className="integrations-grid">
            {KNOWN_CLIENTS.map(client => {
              const info = integrationStatus?.[client.key];
              const isConnected = Boolean(info?.connected);
              const isBusy = busyClient === client.key;
              const isFlash = flashSuccess === client.key;

              return (
                <div
                  key={client.key}
                  className={`integration-card ${isConnected ? 'connected' : ''}`}
                  title={info?.path || 'Config not found'}
                >
                  <div className="integration-card-head">
                    <span className="integration-name">{client.name}</span>
                    <span className={`integration-state ${isConnected ? 'connected' : ''}`}>
                      <span />
                      {isConnected ? 'Connected' : info?.exists ? 'Ready' : 'Not found'}
                    </span>
                  </div>
                  <div className="integration-actions">
                    <button
                      className={`btn btn-sm ${isFlash ? 'btn-success' : isConnected ? 'btn-ghost' : 'btn-primary'}`}
                      disabled={!mcpConfig || isBusy || isFlash}
                      onClick={() => handleInstallIntegration(client.key, info?.path || '', client.rootKey)}
                    >
                      {isBusy ? <Loader2 size={12} className="spinner" /> : isFlash ? <CheckCircle size={12} /> : <Plug size={12} />}
                      {isFlash ? 'Done' : isConnected ? 'Sync' : 'Connect'}
                    </button>
                    {isConnected && (
                      <button
                        className="btn btn-ghost btn-sm icon-btn"
                        disabled={isBusy}
                        title="Disconnect"
                        aria-label={`Disconnect ${client.name}`}
                        onClick={() => handleUninstallIntegration(client.key, info?.path || '', client.rootKey)}
                      >
                        <Unplug size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <details className="universal-plugger">
            <summary className="universal-plugger-header">
              <div className="settings-card-header">
                <Terminal size={14} />
                <h4>Custom client</h4>
              </div>
              <Plus size={14} className="custom-client-icon" />
            </summary>

            <div className="universal-plugger-grid">
              <div className="universal-injector">
                <label className="plugger-label">Config file</label>
                <div className="plugger-input-row">
                  <input
                    className="plugger-input font-mono"
                    placeholder="/path/to/mcp.json"
                    value={customPath}
                    onChange={e => setCustomPath(e.target.value)}
                  />
                  <button className="btn btn-ghost btn-sm" onClick={handleBrowseConfig}>
                    <FolderSearch size={13} /> Browse
                  </button>
                </div>

                <div className="plugger-controls-row">
                  <div className="plugger-key-select">
                    <span className="plugger-label-inline">Root key</span>
                    <button
                      type="button"
                      className={`key-pill ${customRootKey === 'mcpServers' ? 'active' : ''}`}
                      onClick={() => setCustomRootKey('mcpServers')}
                    >
                      mcpServers
                    </button>
                    <button
                      type="button"
                      className={`key-pill ${customRootKey === 'servers' ? 'active' : ''}`}
                      onClick={() => setCustomRootKey('servers')}
                    >
                      servers
                    </button>
                  </div>
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={!mcpConfig || !customPath.trim() || busyClient === 'custom'}
                    onClick={handleCustomPlug}
                  >
                    {busyClient === 'custom' ? <Loader2 size={12} className="spinner" /> : <Plug size={12} />}
                    Connect
                  </button>
                </div>
                {customMsg && <p className={`plugger-feedback ${customMsg.type}`}>{customMsg.text}</p>}
              </div>

              <div className="universal-snippet">
                <div className="snippet-header">
                  <label className="plugger-label">JSON</label>
                  <button className="btn btn-ghost btn-sm" onClick={() => handleCopy(universalJsonSnippet, 'json')}>
                    {copiedJson ? <Check size={12} /> : <Copy size={12} />}
                    {copiedJson ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre className="settings-code-block snippet-pre font-mono">{universalJsonSnippet}</pre>
              </div>
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
