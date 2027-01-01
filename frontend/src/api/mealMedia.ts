import { useEffect, useState } from 'react';
import { api, session } from './health';

type MealMedia = Record<string, string>;

export function useMealImages() {
  const token = session()?.token;
  const [images, setImages] = useState<MealMedia>();
  const [mediaError, setMediaError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let live = true;
    setImages(undefined);
    setMediaError('');
    if (token) api<MealMedia>('/nutrition/meal-media')
      .then(data => { if (live) setImages(data); })
      .catch(() => { if (live) setMediaError('Không tải được danh sách ảnh bữa ăn. Hãy thử tải lại.'); });
    return () => { live = false; };
  }, [token, refresh]);

  function update(id: string, url: string | null) {
    setImages(current => {
      const next = { ...current };
      if (url) next[id] = url;
      else delete next[id];
      return next;
    });
  }

  return { images, mediaError, update, reloadMedia: () => setRefresh(value => value + 1) };
}
