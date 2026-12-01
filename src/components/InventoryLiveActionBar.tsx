import { useId, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import './InventoryLiveActionBar.css';

type InventoryLiveAction = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
};

export function InventoryLiveActionBar({ title, description, actions, children }: {
  title: string;
  description?: string;
  actions: InventoryLiveAction[];
  children?: ReactNode;
}) {
  const titleId = useId();

  return (
    <section className="inventory-live-action-bar" aria-labelledby={titleId}>
      <div className="inventory-live-action-heading">
        <h2 id={titleId}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions.length > 0 && (
        <div className="inventory-live-action-buttons">
          {actions.map(({ label, icon: Icon, onClick, primary, disabled }) => (
            <button key={label} type="button" onClick={onClick} disabled={disabled}
              className={`button ${primary ? 'button-dark' : 'button-outline'}`}>
              <Icon size={19} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}
