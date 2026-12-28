import { ArrowLeft, ArrowRight } from 'lucide-react';

export function Pager({ page, total, size, noun, onChange }: { page: number; total: number; size: number; noun: string; onChange: (page: number) => void }) {
  return (
    <footer>
      {total} {noun} <span />
      <button disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Previous page"><ArrowLeft size={14} /></button>
      Page {page} of {Math.max(1, Math.ceil(total / size))}
      <button disabled={page * size >= total} onClick={() => onChange(page + 1)} aria-label="Next page"><ArrowRight size={14} /></button>
    </footer>
  );
}
