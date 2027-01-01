import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getAdminNutritionAiStatus } from '../../api/health';

const formatCount = new Intl.NumberFormat('vi-VN');

const behaviorChecks = [
  ['2 sao vì không hợp khẩu vị', 'Giảm ưu tiên bữa được đánh giá. R10 đổi bữa khi có phương án phù hợp.'],
  ['5 sao và chọn Hợp khẩu vị', 'Tăng ưu tiên bữa đã ăn ở lần đề xuất tiếp theo.'],
  ['2 sao vì khẩu phần nhiều', 'Lưu góp ý về khẩu phần. Điểm khẩu vị của bữa được giữ nguyên.'],
];

export function AdminNutritionAi() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getAdminNutritionAiStatus>>>();
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAdminNutritionAiStatus()
      .then((result) => { if (active) setData(result); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  const detail = data?.service.detail;
  const version = detail?.processor_version;
  const status = data?.service.status;
  const requests = data?.requests.accounts;
  const testCount = Object.values(data?.requests.test_accounts ?? {}).reduce((sum, value) => sum + value, 0);
  const count = (key: string) => requests?.[key] ?? 0;
  const total = Object.values(requests ?? {}).reduce((sum, value) => sum + value, 0);
  const passed = count('passed');
  const failed = count('error');
  const other = total - passed - failed;

  return (
    <div className="stack-col">
      <section className="admin-flat-card">
        <div className="panel-head">
          <div>
            <h2>Bộ đề xuất dinh dưỡng</h2>
            {status && <span className={`status-pill ${status === 'online' ? 'active' : 'stopped'}`}>
              {status === 'online' ? 'Đang hoạt động' : status === 'not_configured' ? 'Chưa cấu hình' : 'Mất kết nối'}
            </span>}
          </div>
          <button type="button" className="admin-btn-outline" disabled={loading}
            onClick={() => setRefresh(value => value + 1)}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
          </button>
        </div>
        {loading && <p className="muted-line" role="status">Đang tải trạng thái dịch vụ…</p>}
        {error && <p className="admin-empty-box" role="alert">{error}</p>}
        {data && <div className="mk-ai-grid">
          <div className="mk-ai-stat"><small>Phiên bản bộ xử lý</small><strong>{version ?? '—'}</strong></div>
          <div className="mk-ai-stat"><small>Trọng số xếp hạng</small><strong>{detail?.model_version ?? '—'}</strong></div>
          <div className="mk-ai-stat"><small>Quy mô danh mục</small>
            <strong>{detail?.catalog_size == null ? '—' : `${formatCount.format(detail.catalog_size)} bữa`}</strong>
          </div>
        </div>}
      </section>
      {requests && <section className="admin-flat-card">
        <div className="panel-head"><div>
          <h2>Kết quả đề xuất</h2>
          <p className="muted-line">Nhật ký đã lưu của <code>{data?.stats_processor_version}</code>.</p>
        </div></div>
        <div className="mk-ai-grid">
          {[
            ['Tổng yêu cầu', total],
            ['Thành công', passed],
            ['Lỗi xử lý', failed],
            ['Lượt kiểm thử (@example.invalid)', testCount],
            ['Ngoài phạm vi, không có phương án hoặc trạng thái khác', other],
          ].map(([label, value]) => (
            <div className="mk-ai-stat" key={label}>
              <small>{label}</small><strong>{formatCount.format(Number(value))}</strong>
            </div>
          ))}
        </div>
      </section>}
      <section className="admin-flat-card">
        <div className="panel-head"><div>
          <h2>Cá nhân hóa trong R10</h2>
          <p className="muted-line">R10 kiểm tra mục tiêu dinh dưỡng, món muốn tránh và lịch sử thực đơn đã áp dụng khi chọn bữa.</p>
          <p className="muted-line">Khi người dùng đồng ý, R10 dùng lựa chọn Giữ bữa, Đổi bữa và đánh giá khẩu vị sau ăn để điều chỉnh đề xuất.</p>
        </div></div>
        <div className="admin-table-box">
          <table className="admin-data-table">
            <caption>Kết quả đối chứng local trên 3 hồ sơ thử</caption>
            <thead><tr><th scope="col">Phản hồi thử</th><th scope="col">Kết quả quan sát</th></tr></thead>
            <tbody>
              {behaviorChecks.map(([input, result]) => (
                <tr key={input}><td>{input}</td><td>{result}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted-line">Thích ứng khi khẩu vị thay đổi qua nhiều ngày hoặc khi phản hồi mâu thuẫn vẫn chưa được kiểm chứng.</p>
      </section>
    </div>
  );
}
