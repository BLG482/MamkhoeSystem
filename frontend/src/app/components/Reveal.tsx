import { useEffect, useRef, useState, type ReactNode } from 'react';
export function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null); const [shown, setShown] = useState(false);
  useEffect(() => {
    const node = ref.current; if (!node || !('IntersectionObserver' in window)) { setShown(true); return; }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setShown(true); observer.disconnect(); } }, { threshold: 0.12 });
    observer.observe(node); return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={`${className} reveal ${shown ? 'is-visible' : ''}`}>{children}</div>;
}
