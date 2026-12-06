import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode; to?: string; variant?: 'solid' | 'soft' | 'text' };
export function Button({ children, to, variant = 'solid', className = '', ...props }: Props) {
  const cls = `button button-${variant} ${className}`;
  return to ? <Link className={cls} to={to}>{children}</Link> : <button className={cls} {...props}>{children}</button>;
}
