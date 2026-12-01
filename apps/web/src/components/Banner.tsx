import type { ReactNode } from 'react';

interface Props {
  tone?: 'error' | 'warn' | 'info';
  children: ReactNode;
}

export function Banner({ tone = 'error', children }: Props) {
  return (
    <div className={`banner banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
