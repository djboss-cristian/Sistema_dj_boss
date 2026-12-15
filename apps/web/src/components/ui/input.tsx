'use client';
import { forwardRef, type InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = '', id, ...props }, ref) => {
    const inputId = id || `input-${Math.random().toString(36).slice(2, 9)}`;
    const errorId = error ? `${inputId}-error` : undefined;
    const hintId = hint ? `${inputId}-hint` : undefined;

    return (
      <div className="grid gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium text-[var(--text)]">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error}
          aria-describedby={[errorId, hintId].filter(Boolean).join(' ') || undefined}
          className={`
            min-h-[44px] px-3 py-2
            bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-sm)]
            text-[var(--text)] text-sm
            placeholder:text-[var(--text-3)]
            transition-colors duration-150
            focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20
            focus:outline-none
            motion-reduce:transition-none
            ${error ? 'border-[var(--danger)] focus:ring-[var(--danger)]/20' : ''}
            ${className}
          `.trim().replace(/\s+/g, ' ')}
          {...props}
        />
        {error && (
          <p id={errorId} className="text-xs text-[var(--danger)]" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={hintId} className="text-xs text-[var(--text-3)]">
            {hint}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';