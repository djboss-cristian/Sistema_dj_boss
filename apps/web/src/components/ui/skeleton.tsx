'use client';
import { type HTMLAttributes } from 'react';

interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  width?: string;
  height?: string;
  rounded?: 'sm' | 'md' | 'lg' | 'full';
}

const roundedClasses: Record<string, string> = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  full: 'rounded-full',
};

export function Skeleton({ width, height, rounded = 'md', className = '', style, ...props }: SkeletonProps) {
  return (
    <div
      className={`bg-[var(--bg-2)] animate-pulse ${roundedClasses[rounded]} ${className}`}
      style={{ width, height, ...style }}
      aria-hidden="true"
      {...props}
    />
  );
}

export function SkeletonText({ lines = 3, className = '' }: { lines?: number; className?: string }) {
  return (
    <div className={`space-y-2 ${className}`} aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height="1rem" width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  );
}

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius-md)] p-5 ${className}`} aria-hidden="true">
      <Skeleton height="1.5rem" width="40%" className="mb-3" />
      <SkeletonText lines={2} />
      <div className="mt-4 flex gap-2">
        <Skeleton height="2rem" width="80px" />
        <Skeleton height="2rem" width="80px" />
      </div>
    </div>
  );
}