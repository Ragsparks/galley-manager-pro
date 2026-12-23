import { crewEnabled } from '../features/crew/enabled';
import type { Tab } from '../features/galley/GalleyApp';

interface BottomNavProps {
  unread: boolean;
  activeTab: Tab;
  onTabChange: (t: Tab) => void;
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'calculate', label: 'Calculate' },
  { id: 'crew', label: 'Crew Room' },
  { id: 'learn',     label: 'Learn' },
  { id: 'settings',  label: 'Settings' },
];

export const BottomNav: React.FC<BottomNavProps> = ({ unread, activeTab, onTabChange }) => (
  <nav className="tab-bar">
    {TABS.filter(t => crewEnabled || t.id !== 'crew').map(t => (
      <button
        key={t.id}
        aria-description={t.id === "crew" && unread ? "Unread messages" : undefined}
        className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
        onClick={() => onTabChange(t.id)}
      >
        {t.label}{t.id === 'crew' && unread && <span className="crew-dot" aria-hidden="true"/>}
      </button>
    ))}
  </nav>
);
