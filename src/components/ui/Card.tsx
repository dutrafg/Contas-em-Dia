import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className = '' }: CardProps) {
  return (
    <section
      className={`rounded-card border border-line-subtle bg-surface-primary p-4 shadow-card ${className}`}
    >
      {children}
    </section>
  );
}
