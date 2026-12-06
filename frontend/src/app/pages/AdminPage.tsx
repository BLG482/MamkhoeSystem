import { Fragment, useEffect, useState } from 'react';
import { Lock, Shield, Unlock } from 'lucide-react';
import {
  loginOrRegisterDemoUser,
  readAdminAccounts,
  readCurrentUser,
  readRequests,
  toggleAccountLock,
} from '../../data/appStore';
import type { DemoUser, RecommendationRequestRecord } from '../../types';

export function AdminPage() {
  const [user, setUser] = useState<DemoUser | null>(() => readCurrentUser());
  const [accounts, setAccounts] = useState<DemoUser[]>(() => readAdminAccounts());
  const [requests, setRequests] = useState<RecommendationRequestRecord[]>(() => readRequests());
  const [tab, setTab] = useState<'requests' | 'accounts'>('requests');
  const [expandedReq, setExpandedReq] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setUser(readCurrentUser());
      setAccounts(readAdminAccounts());
      setRequests(readRequests());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  if (user?.role !== 'admin') {
    return (
      <div className="container page-section">
        <div className="empty-filter-box">
          <Shield size={36} className="admin-shield-icon" />
          <h2>Khu vực dành cho Quản trị viên (UC-51–55)</h2>
          <p>
            Vui lòng đăng nhập với vai trò Quản trị viên để tra cứu tài khoản và nhật ký các lần yêu cầu đề xuất.
          </p>
          <button
            type="button"
            className="btn-pill btn-teal"
            onClick={() =>
              loginOrRegisterDemoUser({
                name: 'Quản trị viên hệ thống',
                email: 'admin@mamkhoe.vn',
                role: 'admin',
              })
            }
          >
            <Shield size={15} /> ĐĂNG NHẬP QUẢN TRỊ VIÊN (DEMO)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <span className="eyebrow-tag">UC-51 · UC-53 · UC-55 · QUẢN TRỊ HỆ THỐNG</span>
          <h1>Quản lý tài khoản & Tra cứu yêu cầu đề xuất</h1>
          <p>
            Phân quyền Quản trị viên: tra cứu trạng thái tài khoản, khóa/mở khóa và kiểm tra đầu vào/trạng thái thực thi của từng request đề xuất.
          </p>
        </div>
      </section>

      <div className="filter-chips-row plan-tabs-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'requests'}
          className={`pill-filter ${tab === 'requests' ? 'active' : ''}`}
          onClick={() => setTab('requests')}
        >
          Yêu cầu đề xuất ({requests.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'accounts'}
          className={`pill-filter ${tab === 'accounts' ? 'active' : ''}`}
          onClick={() => setTab('accounts')}
        >
          Tài khoản hệ thống ({accounts.length})
        </button>
      </div>

      {tab === 'requests' && (
        <section className="panel-card">
          <h2>recommendation_requests ({requests.length})</h2>
          {requests.length === 0 ? (
            <p className="muted-line">
              Chưa có yêu cầu đề xuất nào được gửi trong phiên làm việc này. Hãy thử chạy ở mục Đề xuất thực đơn hoặc Đề xuất lịch tập.
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="check-table">
                <thead>
                  <tr>
                    <th>Request ID</th>
                    <th>Lĩnh vực</th>
                    <th>Trạng thái</th>
                    <th>Phiên bản mô hình</th>
                    <th>Tóm tắt</th>
                    <th>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => (
                    <Fragment key={r.requestId}>
                      <tr>
                        <td>
                          <code>{r.requestId}</code>
                        </td>
                        <td>{r.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              r.executionStatus === 'passed' ? 'active' : 'stopped'
                            }`}
                          >
                            {r.executionStatus}
                          </span>
                        </td>
                        <td>
                          <code>{r.modelVersion}</code>
                        </td>
                        <td>{r.summary}</td>
                        <td>
                          <button
                            type="button"
                            className="btn-pill btn-outline btn-sm"
                            onClick={() =>
                              setExpandedReq(expandedReq === r.requestId ? null : r.requestId)
                            }
                          >
                            {expandedReq === r.requestId ? 'Ẩn JSON' : 'Xem Snapshot'}
                          </button>
                        </td>
                      </tr>
                      {expandedReq === r.requestId && (
                        <tr>
                          <td colSpan={6}>
                            <pre className="json-snapshot-pre">
                              {JSON.stringify(r.inputSnapshot, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'accounts' && (
        <section className="panel-card">
          <h2>accounts ({accounts.length})</h2>
          <div className="admin-table-wrap">
            <table className="check-table">
              <thead>
                <tr>
                  <th>Tên hiển thị</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td>
                      <b>{acc.name}</b>
                    </td>
                    <td>{acc.email}</td>
                    <td>{acc.role}</td>
                    <td>
                      <span className={`status-pill ${acc.locked ? 'stopped' : 'active'}`}>
                        {acc.locked ? 'Đã khóa' : 'Hoạt động'}
                      </span>
                    </td>
                    <td>
                      {acc.id !== user.id && (
                        <button
                          type="button"
                          className="btn-pill btn-outline btn-sm"
                          onClick={() =>
                            setAccounts(
                              toggleAccountLock(acc.id, 'Khóa tạm thời từ màn hình quản trị')
                            )
                          }
                        >
                          {acc.locked ? (
                            <>
                              <Unlock size={13} /> Mở khóa
                            </>
                          ) : (
                            <>
                              <Lock size={13} /> Khóa
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
