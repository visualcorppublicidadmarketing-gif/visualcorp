import type { ReactNode } from 'react';
import { Layers } from 'lucide-react';
import { ProductionModuleSubTabs } from './ModuleSubTabs';
import './production-workspace.css';

type ProductionWorkspaceHeaderProps = {
  title: string;
  description: string;
  actions?: ReactNode;
  tools?: ReactNode;
  className?: string;
};

/** Shared heading and area navigation for the production workspace. */
export function ProductionWorkspaceHeader({
  title, description, actions, tools, className = '',
}: ProductionWorkspaceHeaderProps) {
  return (
    <>
      <header className={`production-workspace-heading ${className}`}>
        <div className="production-workspace-title">
          <span className="production-workspace-kicker"><Layers size={16} aria-hidden="true" /> Producción</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {actions && <div className="production-workspace-actions">{actions}</div>}
        {tools}
      </header>
      <ProductionModuleSubTabs />
    </>
  );
}
