import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, Copy, RotateCcw, ShoppingBag } from 'lucide-react';
import { session } from '../../api/health';
import { useNutrition } from '../useNutrition';
import {
  buildGroceryCopyText,
  buildGroceryGroups,
  formatGroceryWeight,
  readCheckedGroceryIds,
  writeCheckedGroceryIds,
} from '../../data/groceryEngine';

const DAY_OPTIONS: (1 | 3 | 7)[] = [1, 3, 7];

function readSelectedDays(daysKey: string): 1 | 3 | 7 {
  try {
    const raw = window.localStorage.getItem(daysKey);
    const n = Number(raw);
    if (n === 1 || n === 3 || n === 7) return n;
  } catch {
    // ignore storage errors
  }
  return 3;
}

function writeSelectedDays(daysKey: string, value: 1 | 3 | 7): void {
  try {
    window.localStorage.setItem(daysKey, String(value));
  } catch {
    // ignore storage errors
  }
}

export function SmartGroceryList() {
  const { current, planId } = useNutrition();
  const userId = session()?.user.id || 'guest';
  const daysKey = `mamkhoe-grocery-days-${userId}-${planId || 'none'}`;

  const [days, setDays] = useState<1 | 3 | 7>(() => readSelectedDays(daysKey));
  const storageKey = `mamkhoe-grocery-${userId}-${planId || 'none'}-${days}d`;

  const [filter, setFilter] = useState<'all' | 'remaining'>('all');
  const [checkedIds, setCheckedIds] = useState<string[]>(() => readCheckedGroceryIds(storageKey));
  const [copiedNotice, setCopiedNotice] = useState('');

  useEffect(() => {
    const savedDays = readSelectedDays(daysKey);
    setDays(savedDays);
    setCheckedIds(
      readCheckedGroceryIds(`mamkhoe-grocery-${userId}-${planId || 'none'}-${savedDays}d`)
    );
  }, [daysKey, planId, userId]);

  useEffect(() => {
    setCheckedIds(readCheckedGroceryIds(storageKey));
  }, [storageKey]);

  const handleSelectDays = (nextDays: 1 | 3 | 7) => {
    setDays(nextDays);
    writeSelectedDays(daysKey, nextDays);
    setCheckedIds(
      readCheckedGroceryIds(`mamkhoe-grocery-${userId}-${planId || 'none'}-${nextDays}d`)
    );
  };

  const groups = useMemo(() => (current ? buildGroceryGroups(current) : []), [current]);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const validCheckedIds = useMemo(() => {
    const idSet = new Set(allItems.map((i) => i.id));
    return checkedIds.filter((id) => idSet.has(id));
  }, [allItems, checkedIds]);
  const checkedSet = useMemo(() => new Set(validCheckedIds), [validCheckedIds]);

  const totalItems = allItems.length;
  const doneCount = validCheckedIds.length;
  const remainingCount = Math.max(0, totalItems - doneCount);
  const totalGramsAll = allItems.reduce((sum, it) => sum + it.gramsPerDay * days, 0);
  const progressPct = totalItems > 0 ? Math.round((doneCount / totalItems) * 100) : 0;

  const toggleItem = (id: string) => {
    const next = checkedSet.has(id)
      ? validCheckedIds.filter((x) => x !== id)
      : [...validCheckedIds, id];
    setCheckedIds(next);
    writeCheckedGroceryIds(storageKey, next);
  };

  const clearChecked = () => {
    setCheckedIds([]);
    writeCheckedGroceryIds(storageKey, []);
  };

  const handleCopyForZalo = async () => {
    if (!current || groups.length === 0) return;
    const text = buildGroceryCopyText(groups, days, validCheckedIds, current.totalKcal);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedNotice('Đã sao chép — dán thẳng vào Zalo hoặc ghi chú!');
    window.setTimeout(() => setCopiedNotice(''), 3200);
  };

  if (!current) {
    return (
      <section className="panel-card grocery-empty-card">
        <ShoppingBag size={34} className="grocery-empty-icon" />
        <h2>Chưa có thực đơn đang áp dụng</h2>
        <p className="muted-line">
          Khi bạn áp dụng một thực đơn, hệ thống sẽ tự động gom toàn bộ nguyên liệu theo nhóm quầy hàng và tính sẵn khối lượng cho 1, 3 hoặc 7 ngày đi chợ.
        </p>
        <Link to="/de-xuat/dinh-duong" className="btn-pill btn-forest">
          Tạo và áp dụng thực đơn
        </Link>
      </section>
    );
  }

  return (
    <section className="panel-card grocery-panel">
      <div className="panel-head">
        <div>
          <h2>Danh sách đi chợ thông minh</h2>
          <p className="muted-line">
            Tự động gom toàn bộ nguyên liệu từ thực đơn đang áp dụng và nhân theo số ngày chuẩn bị.
          </p>
        </div>
        <span className="panel-icon">
          <ShoppingBag size={18} />
        </span>
      </div>

      <div className="grocery-toolbar">
        <div className="grocery-toolbar-group" role="group" aria-label="Chọn số ngày đi chợ">
          <span className="grocery-toolbar-label">Chuẩn bị cho:</span>
          {DAY_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`pill-filter ${days === opt ? 'active' : ''}`}
              aria-pressed={days === opt}
              onClick={() => handleSelectDays(opt)}
            >
              {opt} ngày
            </button>
          ))}
        </div>

        <div className="grocery-toolbar-group" role="group" aria-label="Lọc nguyên liệu">
          <button
            type="button"
            className={`pill-filter ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            Tất cả ({totalItems})
          </button>
          <button
            type="button"
            className={`pill-filter ${filter === 'remaining' ? 'active' : ''}`}
            onClick={() => setFilter('remaining')}
          >
            Cần mua ({remainingCount})
          </button>
        </div>

        <div className="grocery-toolbar-actions">
          {doneCount > 0 && (
            <button
              type="button"
              className="btn-pill btn-outline btn-xs"
              onClick={clearChecked}
            >
              <RotateCcw size={13} /> Bỏ tích ({days} ngày)
            </button>
          )}
          <button
            type="button"
            className="btn-pill btn-forest btn-sm"
            onClick={() => void handleCopyForZalo()}
          >
            <Copy size={14} /> Sao chép gửi Zalo
          </button>
        </div>
      </div>

      <p className="muted-line grocery-day-hint">
        Mỗi mốc 1 / 3 / 7 ngày lưu dấu tích riêng theo tài khoản và thực đơn đang áp dụng.
      </p>

      {copiedNotice && (
        <p className="goal-feedback ok grocery-copy-toast" role="status">
          {copiedNotice}
        </p>
      )}

      <div className="grocery-progress-strip">
        <div className="grocery-progress-top">
          <span>
            Đã chuẩn bị <b>{doneCount} / {totalItems}</b> nguyên liệu
          </span>
          <span className="grocery-total-weight">
            Tổng ước tính: <b>{formatGroceryWeight(totalGramsAll)}</b> cho {days} ngày
          </span>
        </div>
        <div className="grocery-progress-bar">
          <i style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      {filter === 'remaining' && remainingCount === 0 ? (
        <div className="grocery-all-done">
          <Check size={20} />
          <span>Bạn đã tích chuẩn bị đủ toàn bộ nguyên liệu cho {days} ngày!</span>
        </div>
      ) : (
        <div className="grocery-groups-grid">
          {groups.map((group) => {
            const visibleItems =
              filter === 'remaining'
                ? group.items.filter((it) => !checkedSet.has(it.id))
                : group.items;
            if (visibleItems.length === 0) return null;
            const groupTotal = visibleItems.reduce((sum, it) => sum + it.gramsPerDay * days, 0);

            return (
              <article key={group.key} className="grocery-group-card">
                <header className="grocery-group-head">
                  <div>
                    <h3>{group.label}</h3>
                    <small>{group.hint}</small>
                  </div>
                  <span className="grocery-group-total">{formatGroceryWeight(groupTotal)}</span>
                </header>

                <ul className="grocery-item-list">
                  {visibleItems.map((it) => {
                    const checked = checkedSet.has(it.id);
                    return (
                      <li key={it.id}>
                        <button
                          type="button"
                          className={`grocery-item-row ${checked ? 'is-checked' : ''}`}
                          onClick={() => toggleItem(it.id)}
                          aria-pressed={checked}
                        >
                          <span className={`grocery-check ${checked ? 'checked' : ''}`} aria-hidden="true">
                            {checked && <Check size={12} />}
                          </span>
                          <span className="grocery-item-main">
                            <span className="grocery-item-name">{it.name}</span>
                            <span className="grocery-item-roles">
                              {it.mealRoles.join(' · ')}
                            </span>
                          </span>
                          <b className="grocery-item-qty">
                            {formatGroceryWeight(it.gramsPerDay * days)}
                          </b>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
