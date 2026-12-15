'use client';
import { type ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className = '' }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center justify-center text-center py-12 px-6 gap-4 ${className}`} role="status">
      {icon && <div className="text-4xl text-[var(--text-3)]">{icon}</div>}
      <h3 className="text-lg font-semibold text-[var(--text)]">{title}</h3>
      {description && <p className="text-sm text-[var(--text-2)] max-w-[36ch]">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}