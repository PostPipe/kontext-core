import React, { useEffect, useState, useRef } from 'react';
import {
  X, GitBranch, StickyNote, Plus, Clock, ChevronDown, ChevronUp, Loader2,
  Pencil, Trash2, FileText, FilePlus, FileEdit, FileX, Activity, Info, Search
} from 'lucide-react';
import {
  fetchDecisions, fetchNotes, fetchFileActivity,
  deleteDecisionById, deleteNoteById,
  type Decision, type Note, type FileEvent, type Project
} from '../api';
import AddDecisionModal from './AddDecisionModal';
import AddNoteModal from './AddNoteModal';
import EditDecisionModal from './EditDecisionModal';
import EditNoteModal from './EditNoteModal';

interface Props {
  project: Project;
  onClose: () => void;
}

type Tab = 'decisions' | 'notes' | 'activity';

function timeAgo(dateStr: string) {
  if (!dateStr) return 'unknown';
  const date = new Date(dateStr.endsWith('Z') ? dateStr : dateStr + 'Z');
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function statusTag(status: string) {
  const cls = status === 'Proposed' ? 'tag-proposed' : status === 'Accepted' ? 'tag-accepted' : 'tag-rejected';
  return <span className={`tag ${cls}`}>{status}</span>;
}

function eventTypeIcon(type: string) {
  switch (type) {
    case 'created': return <FilePlus size={14} />;
    case 'modified': return <FileEdit size={14} />;
    case 'deleted': return <FileX size={14} />;
    default: return <FileText size={14} />;
  }
}

function eventTypeBadge(type: string) {
  const cls = type === 'created' ? 'event-created' : type === 'modified' ? 'event-modified' : 'event-deleted';
  return (
    <span className={`event-badge ${cls}`}>
      {eventTypeIcon(type)}
      {type}
    </span>
  );
}

function getFileName(path: string) {
  if (!path) return '';
  return path.split('/').pop() || path;
}

function getFileDir(path: string) {
  if (!path) return '';
  const parts = path.split('/');
  parts.pop();
  return parts.length > 0 ? parts.join('/') + '/' : '';
}

// ─── Decision Card ───

function DecisionCard({ d, onEdit, onDelete }: { d: Decision; onEdit: () => void; onDelete: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const hasExtra = d.alternatives || d.trade_offs;

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    onDelete();
  };

  return (
    <div className="decision-card glass slide-in-right">
      <div className="decision-card-header">
        <div className="decision-card-title-row">
          <div className="timeline-dot" />
          <div className="decision-main">
            <div className="decision-title-row">
              <span className="decision-title">{d.title}</span>
              {statusTag(d.status)}
            </div>
            <p className="decision-decision">{d.decision}</p>
          </div>
        </div>
        <div className="decision-header-actions">
          <div className="decision-meta">
            <Clock size={11} />
            <span>{timeAgo(d.created_at)}</span>
          </div>
          <div className="card-action-buttons">
            <button className="action-btn action-edit" onClick={onEdit} title="Edit">
              <Pencil size={12} />
            </button>
            <button
              className={`action-btn ${confirmDelete ? 'action-delete-confirm' : 'action-delete'}`}
              onClick={handleDelete}
              title={confirmDelete ? 'Click again to confirm' : 'Delete'}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      </div>

      <div className="decision-reason">
        <span className="reason-label">Reason</span>
        <p>{d.reason}</p>
      </div>

      {hasExtra && (
        <>
          <button className="expand-btn" onClick={() => setExpanded(!expanded)}>
            {expanded ? <><ChevronUp size={13} /> Hide details</> : <><ChevronDown size={13} /> View details</>}
          </button>
          {expanded && (
            <div className="decision-extras fade-in">
              {d.alternatives && (
                <div className="extra-block">
                  <span className="extra-label">Alternatives</span>
                  <p>{d.alternatives}</p>
                </div>
              )}
              {d.trade_offs && (
                <div className="extra-block">
                  <span className="extra-label">Trade-offs</span>
                  <p>{d.trade_offs}</p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─── Note Card ───

function NoteCard({ n, onEdit, onDelete }: { n: Note; onEdit: () => void; onDelete: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3000);
      return;
    }
    onDelete();
  };

  return (
    <div className="note-card glass slide-in-right">
      <div className="note-header">
        <div className="note-icon-wrap">
          <StickyNote size={14} />
        </div>
        <div className="note-title-row">
          <span className="note-title">{n.title}</span>
          <div className="note-header-actions">
            <div className="note-meta">
              <Clock size={11} />
              <span>{timeAgo(n.created_at)}</span>
            </div>
            <div className="card-action-buttons">
              <button className="action-btn action-edit" onClick={onEdit} title="Edit">
                <Pencil size={12} />
              </button>
              <button
                className={`action-btn ${confirmDelete ? 'action-delete-confirm' : 'action-delete'}`}
                onClick={handleDelete}
                title={confirmDelete ? 'Click again to confirm' : 'Delete'}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <p className="note-content">{n.content}</p>
    </div>
  );
}

// ─── File Activity Event ───

function FileEventCard({ event }: { event: FileEvent }) {
  return (
    <div className="file-event-card slide-in-right">
      <div className="file-event-main">
        {eventTypeBadge(event.event_type)}
        <div className="file-event-path">
          <span className="file-dir">{getFileDir(event.path)}</span>
          <span className="file-name">{getFileName(event.path)}</span>
        </div>
      </div>
      <div className="file-event-time">
        <Clock size={10} />
        <span>{timeAgo(event.timestamp)}</span>
      </div>
    </div>
  );
}

// ─── Main Panel ───

function formatNumber(num: number) {
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
  if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return num.toString();
}

export default function ProjectDetailPanel({ project, onClose }: Props) {
  const [tab, setTab] = useState<Tab>('decisions');
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [fileEvents, setFileEvents] = useState<FileEvent[]>([]);
  const [totalActivity, setTotalActivity] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const filteredDecisions = decisions.filter(d => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (d.title || '').toLowerCase().includes(q) ||
      (d.decision || '').toLowerCase().includes(q) ||
      (d.reason || '').toLowerCase().includes(q) ||
      (d.status || '').toLowerCase().includes(q)
    );
  });

  const filteredNotes = notes.filter(n => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (n.title || '').toLowerCase().includes(q) ||
      (n.content || '').toLowerCase().includes(q)
    );
  });

  const filteredFileEvents = fileEvents.filter(e => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (e.path || '').toLowerCase().includes(q) ||
      (e.event_type || '').toLowerCase().includes(q)
    );
  });
  const [showAddDecision, setShowAddDecision] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);
  const [editingDecision, setEditingDecision] = useState<Decision | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [d, n, f] = await Promise.all([
        fetchDecisions(project.id),
        fetchNotes(project.id),
        fetchFileActivity(project.id),
      ]);
      setDecisions(Array.isArray(d) ? [...d].sort((a, b) => b.id - a.id) : []);
      setNotes(Array.isArray(n) ? [...n].sort((a, b) => b.id - a.id) : []);
      setFileEvents(f?.events || []);
      setTotalActivity(f?.total || 0);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  // Silent refresh (no loading spinner)
  const silentRefresh = async () => {
    try {
      const [d, n, f] = await Promise.all([
        fetchDecisions(project.id),
        fetchNotes(project.id),
        fetchFileActivity(project.id),
      ]);
      setDecisions(Array.isArray(d) ? [...d].sort((a, b) => b.id - a.id) : []);
      setNotes(Array.isArray(n) ? [...n].sort((a, b) => b.id - a.id) : []);
      setFileEvents(f?.events || []);
      setTotalActivity(f?.total || 0);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    loadData();
    // Auto-refresh every 5 seconds
    intervalRef.current = setInterval(silentRefresh, 5000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [project.id]);

  const handleDeleteDecision = async (id: number) => {
    try {
      await deleteDecisionById(project.id, id);
      await silentRefresh();
    } catch { /* ignore */ }
  };

  const handleDeleteNote = async (id: number) => {
    try {
      await deleteNoteById(project.id, id);
      await silentRefresh();
    } catch { /* ignore */ }
  };

  return (
    <>
      <div className="detail-panel glass slide-in-right">
        {/* Header */}
        <div className="detail-header" style={{ paddingBottom: '8px' }}>
          <div>
            <h2 className="detail-project-name">{project.name}</h2>
            <p className="detail-project-path font-mono">{project.path}</p>
          </div>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: '12px 20px 0', marginBottom: '8px' }}>
          <div className="permission-info" style={{ marginTop: 0, marginBottom: 0 }}>
            <span className="permission-info-title">
              <Info size={13} /> IDE Permission Tip
            </span>
            <p style={{ fontSize: '11px', margin: 0 }}>
              If your AI agent isn't auto-saving context or asks for path permissions, click <strong>"Always Allow"</strong> on the IDE security prompt.
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="detail-tabs">
          <button
            className={`detail-tab ${tab === 'decisions' ? 'active' : ''}`}
            onClick={() => setTab('decisions')}
          >
            <GitBranch size={14} />
            Decisions
            <span className="tab-count">{searchQuery ? filteredDecisions.length : decisions.length}</span>
          </button>
          <button
            className={`detail-tab ${tab === 'notes' ? 'active' : ''}`}
            onClick={() => setTab('notes')}
          >
            <StickyNote size={14} />
            Notes
            <span className="tab-count">{searchQuery ? filteredNotes.length : notes.length}</span>
          </button>
          <button
            className={`detail-tab ${tab === 'activity' ? 'active' : ''}`}
            onClick={() => setTab('activity')}
          >
            <Activity size={14} />
            Activity
            <span className="tab-count">{searchQuery ? formatNumber(filteredFileEvents.length) : formatNumber(totalActivity)}</span>
          </button>

          <div className="tab-spacer" />

          {tab !== 'activity' && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => tab === 'decisions' ? setShowAddDecision(true) : setShowAddNote(true)}
            >
              <Plus size={13} />
              {tab === 'decisions' ? 'Decision' : 'Note'}
            </button>
          )}
        </div>

        {/* Panel Search Bar */}
        <div className="panel-search-bar">
          <div className="panel-search-wrap">
            <Search size={14} className="search-icon" style={{ left: '10px' }} />
            <input
              type="text"
              className="input panel-search-input"
              placeholder={`Search ${tab === 'decisions' ? 'decisions' : tab === 'notes' ? 'notes' : 'activity logs'}...`}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button 
                className="panel-search-clear"
                onClick={() => setSearchQuery('')}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="detail-content">
          {loading ? (
            <div className="loading-state">
              <Loader2 size={24} className="spinner" />
              <p>Loading {tab}…</p>
            </div>
          ) : tab === 'decisions' ? (
            decisions.length === 0 ? (
              <EmptyState
                icon={<GitBranch size={32} />}
                title="No decisions yet"
                desc="Document architectural decisions made in this project so your AI agents remember them."
                action={() => setShowAddDecision(true)}
                actionLabel="Add First Decision"
              />
            ) : filteredDecisions.length === 0 ? (
              <div className="empty-state" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Search size={28} style={{ marginBottom: '8px', opacity: 0.5, display: 'block', margin: '0 auto 8px' }} />
                <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>No decisions match your search</p>
                <p style={{ fontSize: '11px', marginTop: '4px' }}>Try typing a different keyword</p>
              </div>
            ) : (
              <div className="timeline-list">
                {filteredDecisions.map(d => (
                  <DecisionCard
                    key={d.id}
                    d={d}
                    onEdit={() => setEditingDecision(d)}
                    onDelete={() => handleDeleteDecision(d.id)}
                  />
                ))}
              </div>
            )
          ) : tab === 'notes' ? (
            notes.length === 0 ? (
              <EmptyState
                icon={<StickyNote size={32} />}
                title="No notes yet"
                desc="Save project rules, preferences, and conventions for AI agents."
                action={() => setShowAddNote(true)}
                actionLabel="Add First Note"
              />
            ) : filteredNotes.length === 0 ? (
              <div className="empty-state" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Search size={28} style={{ marginBottom: '8px', opacity: 0.5, display: 'block', margin: '0 auto 8px' }} />
                <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>No notes match your search</p>
                <p style={{ fontSize: '11px', marginTop: '4px' }}>Try typing a different keyword</p>
              </div>
            ) : (
              <div className="notes-list">
                {filteredNotes.map(n => (
                  <NoteCard
                    key={n.id}
                    n={n}
                    onEdit={() => setEditingNote(n)}
                    onDelete={() => handleDeleteNote(n.id)}
                  />
                ))}
              </div>
            )
          ) : (
            /* Activity Tab */
            fileEvents.length === 0 ? (
              <EmptyState
                icon={<Activity size={32} />}
                title="No file activity yet"
                desc="File changes in this project will appear here in real-time as the watcher detects them."
                action={() => {}}
                actionLabel=""
                hideAction
              />
            ) : filteredFileEvents.length === 0 ? (
              <div className="empty-state" style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Search size={28} style={{ marginBottom: '8px', opacity: 0.5, display: 'block', margin: '0 auto 8px' }} />
                <p style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>No activity logs match your search</p>
                <p style={{ fontSize: '11px', marginTop: '4px' }}>Try typing a different keyword</p>
              </div>
            ) : (
              <div className="activity-feed">
                <div className="activity-header">
                  <span className="activity-count">
                    {searchQuery ? `${formatNumber(filteredFileEvents.length)} of ${formatNumber(totalActivity)}` : `${formatNumber(totalActivity)}`} total events
                  </span>
                  <div className="activity-legend">
                    <span className="legend-item legend-created"><span className="legend-dot" /> Created</span>
                    <span className="legend-item legend-modified"><span className="legend-dot" /> Modified</span>
                    <span className="legend-item legend-deleted"><span className="legend-dot" /> Deleted</span>
                  </div>
                </div>
                <div className="activity-list">
                  {filteredFileEvents.map(event => (
                    <FileEventCard key={event.id} event={event} />
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      </div>

      {showAddDecision && (
        <AddDecisionModal
          projectId={project.id}
          projectName={project.name}
          onClose={() => setShowAddDecision(false)}
          onCreated={silentRefresh}
        />
      )}
      {showAddNote && (
        <AddNoteModal
          projectId={project.id}
          projectName={project.name}
          onClose={() => setShowAddNote(false)}
          onCreated={silentRefresh}
        />
      )}
      {editingDecision && (
        <EditDecisionModal
          projectId={project.id}
          projectName={project.name}
          decision={editingDecision}
          onClose={() => setEditingDecision(null)}
          onUpdated={silentRefresh}
        />
      )}
      {editingNote && (
        <EditNoteModal
          projectId={project.id}
          projectName={project.name}
          note={editingNote}
          onClose={() => setEditingNote(null)}
          onUpdated={silentRefresh}
        />
      )}
    </>
  );
}

function EmptyState({ icon, title, desc, action, actionLabel, hideAction }: {
  icon: React.ReactNode; title: string; desc: string; action: () => void; actionLabel: string; hideAction?: boolean;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{desc}</p>
      {!hideAction && actionLabel && (
        <button className="btn btn-primary" onClick={action}>
          <Plus size={14} /> {actionLabel}
        </button>
      )}
    </div>
  );
}
