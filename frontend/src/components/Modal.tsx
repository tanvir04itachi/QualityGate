'use client';
import { ReactNode, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/** Open while mounted. Focus returns to the control that opened it. */
export function Modal({ title, note, wide, onClose, children }: { title: string; note?: ReactNode; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => from?.focus?.();
  }, []);
  return (
    <dialog ref={dialog} className={wide ? 'wide' : undefined} aria-labelledby={heading} onClose={onClose}>
      <div className="dialogHead"><small>{note}</small><button type="button" aria-label="Close dialog" onClick={() => dialog.current?.close()}><X size={16} /></button></div>
      <h2 id={heading}>{title}</h2>
      {children}
    </dialog>
  );
}
