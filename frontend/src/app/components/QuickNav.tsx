import { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { CalendarDays, ChartNoAxesCombined, Dumbbell, House, Plus, Scale, User, Utensils, X } from 'lucide-react';

export function QuickNav() {
  const sheet = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  useEffect(() => {
    sheet.current?.close();
  }, [location.key]);

  return (
    <>
      <nav className="daily-nav" aria-label="Điều hướng nhanh">
        <NavLink end to="/"><House />Hôm nay</NavLink>
        <NavLink to="/ke-hoach"><CalendarDays />Kế hoạch</NavLink>
        <button type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
          <Plus />Ghi nhanh
        </button>
        <NavLink to="/tien-do"><ChartNoAxesCombined />Tiến độ</NavLink>
        <NavLink to="/ho-so"><User />Cá nhân</NavLink>
      </nav>
      <dialog className="daily-sheet" ref={sheet} aria-labelledby="quick-title"
        onClick={(e) => { if (e.target === e.currentTarget) sheet.current?.close(); }}>
        <div onClick={(event) => {
          // Release modal focus before the destination tries to focus its input.
          if ((event.target as Element).closest('a')) sheet.current?.close();
        }}>
          <h2 id="quick-title">Ghi nhanh</h2>
          <button type="button" aria-label="Đóng" onClick={() => sheet.current?.close()}><X /></button>
          <Link to="/nhat-ky/an-uong"><Utensils />Ghi bữa ăn</Link>
          <Link to="/nhat-ky/tap-luyen"><Dumbbell />Ghi buổi tập</Link>
          <Link to="/tien-do#can-nang"><Scale />Cập nhật cân nặng</Link>
        </div>
      </dialog>
    </>
  );
}
