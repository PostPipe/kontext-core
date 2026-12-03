// Central API client for all Kontext backend calls
const BASE_URL = 'http://127.0.0.1:8000';

declare global {
  interface Window {
    require?: (module: string) => any;
  }
}

export interface Project {
  id: number;
  name: string;
  path: string;
  description?: string;
  created_at: string;
}

export interface Decision {
  id: number;
  title: string;
  decision: string;
  reason: string;
  alternatives: string | null;
  trade_offs: string | null;
  status: string;
  impact_scope: string | null;
  tags: string | null;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  related_files: string | null;
  tags: string | null;
  created_at: string;
  updated_at: string;
}

export interface FileEvent {
  id: number;
  path: string;
  event_type: 'created' | 'modified' | 'deleted';
  timestamp: string;
}

export interface CreateProjectPayload {
  name: string;
  path: string;
  description?: string;
}

export interface CreateDecisionPayload {
  title: string;
  decision: string;
  reason: string;
  alternatives?: string;
  trade_offs?: string;
}

export interface UpdateDecisionPayload {
  title?: string;
  decision?: string;
  reason?: string;
  alternatives?: string;
  trade_offs?: string;
  status?: string;
  impact_scope?: string;
  tags?: string;
}

export interface CreateNotePayload {
  title: string;
  content: string;
}

export interface UpdateNotePayload {
  title?: string;
  content?: string;
  related_files?: string;
  tags?: string;
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'API error');
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// --- Projects ---
export const fetchProjects = () => apiFetch<Project[]>('/projects/');

export const createProject = (payload: CreateProjectPayload) =>
  apiFetch<Project>('/projects/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const deleteProject = (id: number) =>
  apiFetch<void>(`/projects/${id}`, { method: 'DELETE' });

// --- Decisions ---
export const fetchDecisions = (projectId: number) =>
  apiFetch<Decision[]>(`/projects/${projectId}/decisions/`);

export const createDecision = (projectId: number, payload: CreateDecisionPayload) =>
  apiFetch<Decision>(`/projects/${projectId}/decisions/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateDecision = (projectId: number, decisionId: number, payload: UpdateDecisionPayload) =>
  apiFetch<Decision>(`/projects/${projectId}/decisions/${decisionId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const deleteDecisionById = (projectId: number, decisionId: number) =>
  apiFetch<void>(`/projects/${projectId}/decisions/${decisionId}`, { method: 'DELETE' });

// --- Notes ---
export const fetchNotes = (projectId: number) =>
  apiFetch<Note[]>(`/projects/${projectId}/notes/`);

export const createNote = (projectId: number, payload: CreateNotePayload) =>
  apiFetch<Note>(`/projects/${projectId}/notes/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const updateNote = (projectId: number, noteId: number, payload: UpdateNotePayload) =>
  apiFetch<Note>(`/projects/${projectId}/notes/${noteId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

export const deleteNoteById = (projectId: number, noteId: number) =>
  apiFetch<void>(`/projects/${projectId}/notes/${noteId}`, { method: 'DELETE' });

export interface FileActivityResponse {
  total: number;
  events: FileEvent[];
}

// --- File Activity ---
export const fetchFileActivity = (projectId: number, limit: number = 50) =>
  apiFetch<FileActivityResponse>(`/projects/${projectId}/file-activity/?limit=${limit}`);

// --- MCP Config ---
export interface McpConfig {
  command: string;
  args: string[];
}

export const fetchMcpConfig = () =>
  apiFetch<McpConfig>('/mcp-config');

// --- IPC Integration Wrappers ---
export interface ClientIntegration {
  exists: boolean;
  connected: boolean;
  path: string;
}

export interface IntegrationStatus {
  gemini: ClientIntegration;
  claude: ClientIntegration;
  cursor: ClientIntegration;
  windsurf: ClientIntegration;
  claudeCode: ClientIntegration;
  vscode: ClientIntegration;
}

const emptyClient = (): ClientIntegration => ({ exists: false, connected: false, path: '' });

export const checkIntegrations = async (): Promise<IntegrationStatus> => {
  if (window.require) {
    const { ipcRenderer } = window.require('electron');
    return await ipcRenderer.invoke('check-integrations');
  }
  return {
    gemini: emptyClient(),
    claude: emptyClient(),
    cursor: emptyClient(),
    windsurf: emptyClient(),
    claudeCode: emptyClient(),
    vscode: emptyClient(),
  };
};

export const selectMcpConfigFile = async (): Promise<string | null> => {
  if (window.require) {
    const { ipcRenderer } = window.require('electron');
    return await ipcRenderer.invoke('select-mcp-config');
  }
  return null;
};

export const installIntegration = async (
  configPath: string,
  command: string,
  args: string[],
  rootKey: 'mcpServers' | 'servers' = 'mcpServers'
): Promise<{ success: boolean; error?: string }> => {
  if (window.require) {
    const { ipcRenderer } = window.require('electron');
    return await ipcRenderer.invoke('install-integration', configPath, command, args, rootKey);
  }
  return { success: false, error: 'Electron not available' };
};

export const uninstallIntegration = async (
  configPath: string,
  rootKey: 'mcpServers' | 'servers' = 'mcpServers'
): Promise<{ success: boolean; error?: string }> => {
  if (window.require) {
    const { ipcRenderer } = window.require('electron');
    return await ipcRenderer.invoke('uninstall-integration', configPath, rootKey);
  }
  return { success: false, error: 'Electron not available' };
};

export const writeLocalMcp = async (projectPath: string, command: string, args: string[]): Promise<{ success: boolean; error?: string }> => {
  if (window.require) {
    const { ipcRenderer } = window.require('electron');
    return await ipcRenderer.invoke('write-local-mcp', projectPath, command, args);
  }
  return { success: false, error: 'Electron not available' };
};
