'use client';
import { forwardRef, type HTMLAttributes } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padding?: 'sm' | 'md' | 'lg';
}

const paddingClasses: Record<string, string> = {
  sm: 'p-3',
  md: 'p-5',
  lg: 'p-6',
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ interactive = false, padding = 'md', className = '', children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`
          bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-md)]
          shadow-[var(--shadow-sm)]
          transition-all duration-150 ease-in-out
          motion-reduce:transition-none
          ${interactive ? 'hover:shadow-[var(--shadow-md)] hover:-translate-y-0.5 cursor-pointer' : ''}
          ${paddingClasses[padding]}
          ${className}
        `.trim().replace(/\s+/g, ' ')}
        {...props}
      >
        {children}
      </div>
    );
  }
);
Card.displayName = 'Card';