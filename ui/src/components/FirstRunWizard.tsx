import { BrainCircuit, Plug, Shield } from 'lucide-react';
import { Logo } from './Logo';

interface Props {
  onComplete: () => void;
}

export default function FirstRunWizard({ onComplete }: Props) {
  const handleComplete = () => {
    localStorage.setItem('kontext_first_run_completed', 'true');
    onComplete();
  };

  return (
    <div className="modal-backdrop onboarding-backdrop">
      <div className="modal onboarding-modal glass fade-in">
        <div className="onboarding-hero">
          <Logo width={44} height={44} />
          <span className="onboarding-eyebrow">LOCAL AI MEMORY</span>
          <h1>Welcome to Kontext</h1>
          <p>Persistent memory for your coding agents.</p>
        </div>

        <div className="onboarding-features">
          <div className="onboarding-feature">
            <BrainCircuit size={17} />
            <div><h3>Persistent</h3><p>Decisions and notes across sessions.</p></div>
          </div>
          <div className="onboarding-feature">
            <Shield size={17} />
            <div><h3>Private</h3><p>Stored locally on your device.</p></div>
          </div>
          <div className="onboarding-feature">
            <Plug size={17} />
            <div><h3>Connected</h3><p>Works with MCP-compatible clients.</p></div>
          </div>
        </div>

        <button className="btn btn-primary onboarding-action" onClick={handleComplete}>
          Get started
        </button>
      </div>
    </div>
  );
}
