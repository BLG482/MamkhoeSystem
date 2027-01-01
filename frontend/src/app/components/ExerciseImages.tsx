import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import { api } from '../../api/health';
import '../../styles/exercise-images.css';

const positions = { start: 'Bắt đầu', end: 'Kết thúc' };
type Slot = keyof typeof positions;
type Pair = Partial<Record<Slot, string>>;
export type ExerciseMedia = Record<string, Pair>;
type Credits = Record<string, {
  source_name: string; source_url: string; source_title: string;
  author?: string; license_name?: string; license_url?: string;
}>;
export function ImageCredit({ url, credits }: { url?: string; credits: Credits }) {
  const source = url && credits[url];
  if (!source) return null;
  return (
    <small className="pose-credit">
      {source.author && <>{source.author} · </>}
      <a href={source.source_url} target="_blank" rel="noreferrer" title={source.source_title}>{source.source_name}</a>
      {source.license_url && <> · <a href={source.license_url} target="_blank" rel="noreferrer">
        {source.license_name}</a> · Đã chuyển sang WebP</>}
    </small>
  );
}
const slots = Object.keys(positions) as Slot[];

export function useExerciseImages() {
  const [media, setMedia] = useState<ExerciseMedia>({});
  const [credits, setCredits] = useState<Credits>({});
  const [mediaError, setMediaError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    api<{ images: ExerciseMedia; credits: Credits }>('/exercise-media?include_sources=true')
      .then(data => { if (live) { setMedia(data.images); setCredits(data.credits); setMediaError(''); } })
      .catch(() => { if (live) setMediaError('Không tải được danh sách ảnh. Hãy thử tải lại.'); });
    return () => { live = false; };
  }, [refresh]);
  function update(id: string, slot: Slot, url: string | null) {
    setMedia(prev => ({ ...prev, [id]: { ...prev[id], [slot]: url || undefined } }));
  }
  return { media, credits, mediaError, update, reloadMedia: () => setRefresh(n => n + 1) };
}

export function ExerciseImages({ images, name, credits }: { images?: Pair; name: string; credits: Credits }) {
  if (!images?.start && !images?.end) return null;
  return (
    <div className="exercise-poses">
      {slots.map(slot => images[slot] && (
        <figure key={slot}>
          <a href={images[slot]} target="_blank" rel="noreferrer" title="Xem ảnh lớn">
            <img loading="lazy" src={images[slot]} alt={name + ' · ' + positions[slot]} />
          </a>
          <figcaption>{positions[slot]}<ImageCredit url={images[slot]} credits={credits}/></figcaption>
        </figure>
      ))}
    </div>
  );
}

type Props = {
  id: string;
  name: string;
  images?: Pair;
  credits: Credits;
  onChange: (id: string, slot: Slot, url: string | null) => void;
  close: () => void;
  meal?: boolean;
};

export function ExerciseMediaEditor({ id, name, images, credits, onChange, close, meal = false }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<Slot>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{ slot: Slot; file: File; url: string }>();
  const [confirmDelete, setConfirmDelete] = useState<Slot>();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => () => { if (pending) URL.revokeObjectURL(pending.url); }, [pending]);

  function preview(slot: Slot, file?: File) {
    if (!file) return;
    setError('');
    setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Chọn tệp JPG, PNG hoặc WebP tối đa 5 MB.');
      return;
    }
    setPending({ slot, file, url: URL.createObjectURL(file) });
  }

  async function submit(slot: Slot, file?: File) {
    setBusy(slot);
    setError('');
    setMessage('');
    try {
      const result = await api<{ url: string | null; warning: string | null }>(
        meal ? '/admin/nutrition/meals/' + encodeURIComponent(id) + '/media'
             : '/admin/exercises/' + encodeURIComponent(id) + '/media/' + slot,
        file ? 'PUT' : 'DELETE', file, false, 60000, { 'X-Current-Media': images?.[slot] || '' },
      );
      onChange(id, slot, result.url);
      setPending(undefined);
      setConfirmDelete(undefined);
      setMessage(result.warning || (file ? 'Đã lưu ảnh' : 'Đã xóa ảnh') +
        (meal ? '.' : ' ' + positions[slot].toLowerCase() + '.'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="exercise-media-title" onClose={close}
      onCancel={e => { if (busy) e.preventDefault(); }}>
      <div className="admin-modal-head">
        <h3 id="exercise-media-title">Ảnh minh họa · {name}</h3>
        <button disabled={!!busy} className="admin-icon-action" aria-label="Đóng" onClick={close}><X size={17}/></button>
      </div>
      <div className="admin-modal-body">
        <div className={meal ? 'pose-editor meal-photo-editor' : 'pose-editor'}>
          {(meal ? slots.slice(0, 1) : slots).map(slot => {
            const change = pending?.slot === slot ? pending : undefined;
            const src = change?.url || images?.[slot];
            const disabled = !!busy || !!pending || !!confirmDelete;
            const label = meal ? 'Ảnh bữa ăn' : positions[slot];
            return (
              <section key={slot}>
                <strong>{label}</strong>
                <div className="pose-preview">
                  {src ? <img src={src} alt={name + ' · ' + label} /> : <ImagePlus size={32} />}
                </div>
                <ImageCredit url={src} credits={credits}/>
                <div className="admin-filterbar-right">
                  {change || confirmDelete === slot ? <>
                    <button className="admin-btn-outline" disabled={!!busy}
                      onClick={() => { setPending(undefined); setConfirmDelete(undefined); setError(''); }}>Hủy</button>
                    <button className="admin-btn-primary" disabled={!!busy} onClick={() => void submit(slot, change?.file)}>
                      {busy ? 'Đang xử lý…' : !change ? 'Xác nhận xóa' : images?.[slot] ? 'Thay ảnh cũ' : 'Lưu ảnh'}
                    </button>
                  </> : <>
                    <label className="pose-file admin-btn-outline" aria-disabled={disabled}>
                      <ImagePlus size={15}/>{src ? 'Thay ảnh' : 'Chọn ảnh'}
                      <input type="file" disabled={disabled} aria-label={meal ? 'Chọn ảnh bữa ăn' : 'Chọn ảnh ' + label.toLowerCase()}
                        accept="image/jpeg,image/png,image/webp"
                        onChange={event => { preview(slot, event.target.files?.[0]); event.target.value = ''; }}/>
                    </label>
                    {src && <button disabled={disabled} className="admin-icon-action"
                      onClick={() => { setMessage(''); setError(''); setConfirmDelete(slot); }}>
                      <Trash2 size={14}/> Xóa
                    </button>}
                  </>}
                </div>
              </section>
            );
          })}
        </div>
        <small>JPG, PNG hoặc WebP · Tối đa 5 MB mỗi ảnh. Chỉ tải lên ảnh bạn có quyền sử dụng.</small>
        {confirmDelete && <strong>{meal ? 'Ảnh sẽ bị xóa khỏi thực đơn và Cloudinary.'
          : 'Ảnh ' + positions[confirmDelete].toLowerCase() + ' sẽ bị xóa khỏi lịch tập và Cloudinary.'}</strong>}
        {pending && <small>Đang xem trước. Ảnh chỉ được gửi lên Cloudinary sau khi bạn xác nhận lưu.</small>}
        {message && <div role="status">{message}</div>}
        {error && <div className="status-alert-card error" role="alert">{error}</div>}
      </div>
    </dialog>
  );
}
