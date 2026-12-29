/** Prev/next controls for cursor pages. */
export function Pager({ page, total, shown, canPrev, canNext, onPrev, onNext }: {
  page: number; total: number; shown: number; canPrev: boolean; canNext: boolean; onPrev(): void; onNext(): void;
}) {
  return (
    <nav className="pager" aria-label="Pagination">
      <span className="pager-info">Page {page} · {shown} of {total.toLocaleString('en-IN')}</span>
      <button type="button" className="btn soft sm" onClick={onPrev} disabled={!canPrev}>Previous</button>
      <button type="button" className="btn soft sm" onClick={onNext} disabled={!canNext}>Next</button>
    </nav>
  );
}
