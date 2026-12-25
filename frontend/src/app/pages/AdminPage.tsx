import { useOutletContext } from 'react-router';
import { Fragment, useEffect, useState } from 'react';
import { Cpu, Lock, MessageSquare, Shield, Unlock } from 'lucide-react';
import {
  loginOrRegisterDemoUser,
  readAdminAccounts,
  readCurrentUser,
  readPlans,
  readRequests,
  toggleAccountLock,
} from '../../data/appStore';
import {
  fetchAdminIntelligenceStatus,
  type IntelligenceStatusResponse,
} from '../../data/intelligenceApi';
import type { DemoUser, PlanRecord, RecommendationRequestRecord } from '../../types';

export function AdminPage() {
  const {login}=useOutletContext<{login:()=>void}>();
  const [user, setUser] = useState<DemoUser | null>(() => readCurrentUser());
  const [accounts, setAccounts] = useState<DemoUser[]>(() => readAdminAccounts());
  const [requests, setRequests] = useState<RecommendationRequestRecord[]>(() => readRequests());
  const [plans, setPlans] = useState<PlanRecord[]>(() => readPlans());
  const [tab, setTab] = useState<'requests' | 'accounts' | 'ml'>('requests');
  const [expandedReq, setExpandedReq] = useState<string | null>(null);
  const [health, setHealth] = useState<Record<string, any> | null>(null);
  const [mlStatus, setMlStatus] = useState<IntelligenceStatusResponse | null>(null);

  useEffect(() => {
    const sync = () => {
      setUser(readCurrentUser());
      setAccounts(readAdminAccounts());
      setRequests(readRequests());
      setPlans(readPlans());
    };
    window.addEventListener('mamkhoe:store', sync);
    return () => window.removeEventListener('mamkhoe:store', sync);
  }, []);

  useEffect(() => {
    if (user?.role === 'admin' && tab === 'ml') {
      fetchAdminIntelligenceStatus().then((res) => {
        setHealth(res.health);
        setMlStatus(res.status);
      });
    }
  }, [user?.role, tab]);

  if (user?.role !== 'admin') {
    return (
      <div className="container page-section">
        <div className="empty-filter-box">
          <Shield size={36} className="admin-shield-icon" />
          <h2>Khu vực dành cho quản trị viên</h2>
          <p>
            Đăng nhập bằng vai trò quản trị viên để tra cứu tài khoản, lịch sử yêu cầu và trạng thái các mô hình phân tích.
          </p>
          <div className="cta-band-actions">
            <button type="button" className="btn-pill btn-forest" onClick={login}>
              <Shield size={15} /> Đăng nhập quản trị viên
            </button>
            <button
              type="button"
              className="btn-pill btn-outline"
              onClick={() =>
                loginOrRegisterDemoUser({
                  name: 'Quản trị viên hệ thống',
                  email: 'admin@mamkhoe.vn',
                  role: 'admin',
                })
              }
            >
              Đăng nhập quản trị viên (chế độ thử nghiệm)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const feedbacksWithPlans = plans.filter((p) => p.feedback);

  return (
    <div className="container page-section">
      <section className="page-head-block">
        <div>
          <h1>Quản trị hệ thống và chẩn đoán mô hình</h1>
          <p>
            Khu vực kỹ thuật nội bộ: kiểm tra lịch sử yêu cầu, quản lý tài khoản và giám sát các mô-đun học máy đang chạy.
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
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ml'}
          className={`pill-filter ${tab === 'ml' ? 'active' : ''}`}
          onClick={() => setTab('ml')}
        >
          Mô hình &amp; phân tích phản hồi
        </button>
      </div>

      {tab === 'requests' && (
        <section className="panel-card">
          <h2>Nhật ký yêu cầu ({requests.length})</h2>
          {requests.length === 0 ? (
            <p className="muted-line">
              Chưa có yêu cầu đề xuất nào được gửi trong phiên làm việc này. Hãy thử chạy ở mục Đề xuất thực đơn hoặc lịch tập.
            </p>
          ) : (
            <div className="admin-table-wrap">
              <table className="check-table">
                <thead>
                  <tr>
                    <th>Mã yêu cầu</th>
                    <th>Lĩnh vực</th>
                    <th>Trạng thái</th>
                    <th>Phiên bản mô hình</th>
                    <th>Tóm tắt</th>
                    <th>Dữ liệu đầu vào</th>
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
                            {expandedReq === r.requestId ? 'Ẩn JSON' : 'Xem snapshot'}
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
          <h2>Danh sách tài khoản ({accounts.length})</h2>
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
                    <td>{acc.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}</td>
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

      {tab === 'ml' && (
        <div className="stack-col">
          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Trạng thái backend &amp; mô-đun học máy</h2>
                <p className="muted-line">
                  Dành cho kiểm tra kỹ thuật / bảo vệ đồ án — hoàn toàn ẩn khỏi giao diện người dùng cuối.
                </p>
              </div>
              <span className="panel-icon">
                <Cpu size={18} />
              </span>
            </div>

            {health ? (
              <div className="snapshot-totals-strip">
                <span>
                  API: <b>{health.status}</b>
                </span>
                <span>
                  Engine: <b>{health.intelligence_engine}</b>
                </span>
                <span>
                  Nutrition mode: <code>{health.nutrition_ai_mode}</code>
                </span>
                <span>
                  Workout mode: <code>{health.workout_ai_mode}</code>
                </span>
              </div>
            ) : (
              <p className="muted-line">Chưa kết nối được API `/api/health`.</p>
            )}

            {mlStatus && (
              <div className="admin-ml-grid">
                {mlStatus.modules.map((mod) => (
                  <article key={mod.name} className="admin-ml-card">
                    <div className="admin-ml-top">
                      <b>{mod.name}</b>
                      <span className="status-pill active">{mod.status}</span>
                    </div>
                    <small>
                      Version: <code>{mod.model_version || mod.version}</code>
                    </small>
                    {mod.pipeline && <small>Pipeline: {mod.pipeline}</small>}
                    {mod.checksum && (
                      <small>
                        Artifact: <code>{mod.artifact}</code> (SHA-256: <code>{mod.checksum}</code>)
                      </small>
                    )}
                    {mod.training_samples && (
                      <small>
                        Samples: sentiment={mod.training_samples.sentiment}, topic={mod.training_samples.topic}
                      </small>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel-card">
            <div className="panel-head">
              <div>
                <h2>Phản hồi đã phân loại ({feedbacksWithPlans.length})</h2>
                <p className="muted-line">
                  Kết quả phân tích cảm xúc và chủ đề bằng pipeline TF-IDF + Linear SVC.
                </p>
              </div>
              <span className="panel-icon">
                <MessageSquare size={18} />
              </span>
            </div>

            {feedbacksWithPlans.length === 0 ? (
              <p className="muted-line">
                Chưa có nhận xét kế hoạch nào. Hãy gửi đánh giá ở trang Kế hoạch của tôi để xem kết quả phân loại.
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="check-table">
                  <thead>
                    <tr>
                      <th>Kế hoạch</th>
                      <th>Điểm</th>
                      <th>Nội dung</th>
                      <th>Cảm xúc</th>
                      <th>Chủ đề</th>
                      <th>Độ tin cậy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feedbacksWithPlans.map((p) => {
                      const a = p.feedback?.analysis;
                      return (
                        <tr key={p.planId}>
                          <td>{p.periodLabel}</td>
                          <td>{p.feedback?.rating}/5</td>
                          <td>{p.feedback?.comment || '—'}</td>
                          <td>
                            {a ? (
                              <span
                                className={`status-pill ${
                                  a.sentiment === 'positive'
                                    ? 'active'
                                    : a.sentiment === 'negative'
                                    ? 'stopped'
                                    : 'preview'
                                }`}
                              >
                                {a.sentimentLabel}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>{a?.topicLabel || '—'}</td>
                          <td>{a ? `${Math.round(a.confidence * 100)}%` : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
