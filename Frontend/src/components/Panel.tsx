import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

export function Panel({
  title,
  subtitle,
  count,
  loading,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  count?: number;
  loading?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-header">
        <div>
          <div className="panel-title-line">
            <h2>{title}</h2>
            {typeof count === 'number' && <span>{count}</span>}
          </div>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {loading && <LoaderCircle className="spin" size={18} aria-label="Loading" />}
      </header>
      {children}
    </section>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
}

