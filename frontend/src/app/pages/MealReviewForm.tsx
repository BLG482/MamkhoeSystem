import { useState, type FormEvent } from 'react';
import { api, type MealReview } from '../../api/health';

export function MealReviewForm({ mealId, initial, locked }: {
  mealId: number;
  initial: MealReview;
  locked: boolean;
}) {
  const [review, setReview] = useState(initial);
  const [savedRating, setSavedRating] = useState(initial.rating);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review.rating || locked || pending) return;
    setPending(true);
    setNotice('');
    setError('');
    try {
      const result = await api<MealReview>('/feedback/meals/' + mealId, 'PUT', {
        ...review,
        comment: review.comment?.trim() || null,
      });
      setSavedRating(result.rating);
      setNotice('Đã lưu đánh giá.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được đánh giá.');
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="meal-review">
      <summary>{savedRating ? `Đánh giá của bạn · ${savedRating}/5 sao` : 'Đánh giá bữa ăn'}</summary>
      <form onSubmit={save}>
        <div className="meal-review-fields">
          <label>
            Điểm
            <select required value={review.rating ?? ''} onChange={e => setReview({ ...review, rating: Number(e.target.value) || null })}>
              <option value="">Chọn số sao</option>
              {[1, 2, 3, 4, 5].map(rating => <option key={rating} value={rating}>{rating}/5 sao</option>)}
            </select>
          </label>
          <label>
            Khẩu phần (không bắt buộc)
            <select value={review.portion_rating ?? ''} onChange={e => setReview({ ...review, portion_rating: (e.target.value || null) as MealReview['portion_rating'] })}>
              <option value="">Bỏ qua</option>
              <option value="small">Ít</option>
              <option value="enough">Vừa</option>
              <option value="large">Nhiều</option>
            </select>
          </label>
        </div>
        <label>
          Lý do (không bắt buộc)
          <select value={review.reject_reason ?? ''} onChange={e => setReview({ ...review, reject_reason: e.target.value || null })}>
            <option value="">Bỏ qua</option>
            <option value="taste_like">Hợp khẩu vị</option>
            <option value="taste_dislike">Không hợp khẩu vị</option>
            <option value="preparation">Khó chuẩn bị</option>
          </select>
        </label>
        <label>
          Nhận xét (không bắt buộc)
          <textarea rows={2} maxLength={1000} value={review.comment ?? ''} onChange={e => setReview({ ...review, comment: e.target.value })} />
        </label>
        <small>Quản trị viên có thể xem đánh giá. Lý do về khẩu vị được dùng để cá nhân hóa khi bạn đã đồng ý.</small>
        <button type="submit" className="btn-pill btn-forest btn-sm" disabled={!review.rating || locked || pending}>
          {pending ? 'Đang lưu…' : 'Lưu đánh giá'}
        </button>
        {notice && <small role="status">{notice}</small>}
        {error && <small role="alert">{error}</small>}
      </form>
    </details>
  );
}
