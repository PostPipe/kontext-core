import { useState } from 'react';
import { BrainCircuit, ChevronRight, Server, Shield, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

interface Props {
  onComplete: () => void;
}

export default function FirstRunWizard({ onComplete }: Props) {
  const [step, setStep] = useState(1);

  const handleComplete = () => {
    localStorage.setItem('kontext_first_run_completed', 'true');
    onComplete();
  };

  return (
    <div className="modal-backdrop" style={{ background: 'var(--bg-primary)', zIndex: 100 }}>
      <div className="modal glass fade-in" style={{ 
        maxWidth: '600px', 
        padding: '0', 
        overflow: 'hidden', 
        display: 'flex', 
        flexDirection: 'column', 
        maxHeight: '90vh' 
      }}>
        
        {/* Banner */}
        <div style={{ 
          background: 'linear-gradient(135deg, var(--bg-card-hover), rgba(56, 189, 248, 0.08))',
          padding: '40px 32px',
          textAlign: 'center',
          borderBottom: '1px solid var(--border-subtle)'
        }}>
          <Logo width={64} height={64} style={{ margin: '0 auto 16px', display: 'block' }} />
          <h1 style={{ fontSize: '24px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px' }}>
            Welcome to Kontext
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '15px' }}>
            The local-first memory engine for your AI coding agents.
          </p>
        </div>

        {/* Content */}
        <div style={{ padding: '32px', overflowY: 'auto', flex: 1 }}>
          {step === 1 && (
            <div className="slide-in-right">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ padding: '12px', background: 'var(--bg-action-hover)', borderRadius: '12px', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)' }}>
                    <BrainCircuit size={24} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '16px', marginBottom: '4px' }}>Persistent Memory</h3>
                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Agents automatically learn from their work. Decisions, architecture notes, and file structures are recorded locally in a `.kontext` folder.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ padding: '12px', background: 'rgba(34, 211, 238, 0.1)', borderRadius: '12px', color: 'var(--accent-cyan)' }}>
                    <Shield size={24} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '16px', marginBottom: '4px' }}>Local & Private</h3>
                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Everything is stored in standard SQLite databases on your machine. No cloud sync, no tracking, complete privacy.
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ padding: '12px', background: 'rgba(16, 185, 129, 0.1)', borderRadius: '12px', color: 'var(--accent-green)' }}>
                    <Server size={24} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '16px', marginBottom: '4px' }}>Seamless IDE Integration</h3>
                    <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Runs automatically alongside your IDE. Any AI agent (like Antigravity) will instantly connect to this memory engine using the MCP protocol.
                    </p>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '40px' }}>
                <button className="btn btn-primary" onClick={() => setStep(2)}>
                  Continue <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="slide-in-right" style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ 
                width: '80px', height: '80px', 
                background: 'var(--bg-action-hover)', 
                border: '1px solid var(--border-subtle)',
                borderRadius: '50%',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 24px',
                color: 'var(--text-primary)'
              }}>
                <Sparkles size={40} />
              </div>
              <h2 style={{ fontSize: '20px', marginBottom: '12px' }}>You're all set!</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '14px', marginBottom: '32px', maxWidth: '400px', margin: '0 auto 32px' }}>
                Kontext is running in the background. Start by registering your first project workspace.
              </p>
              
              <button className="btn btn-primary" onClick={handleComplete} style={{ width: '100%', justifyContent: 'center', padding: '12px' }}>
                Get Started
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
