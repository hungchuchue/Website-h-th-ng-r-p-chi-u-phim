import { useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';

export function CinemaTrailer({ url, title }: { url: string | null; title: string }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = url?.match(/^https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})$/)?.[1];
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!id) return <span className="c-muted">Chưa có trailer xác thực.</span>;
  return <>
    <button type="button" className="c-button c-secondary" onClick={() => setOpen(true)}><Play size={15} /> Xem trailer</button>
    {open && <dialog className="c-trailer" ref={dialog} aria-label={`Trailer · ${title}`} onClose={() => setOpen(false)}>
      <div className="c-card-heading"><h3>{title}</h3><button type="button" autoFocus className="c-icon-button" aria-label="Đóng trailer" onClick={() => dialog.current?.close()}><X size={18} /></button></div>
      <iframe src={`https://www.youtube-nocookie.com/embed/${id}`} title={`Trailer · ${title}`} allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
      <a className="c-text-link" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer">Mở trailer trên YouTube ↗</a>
    </dialog>}
  </>;
}
