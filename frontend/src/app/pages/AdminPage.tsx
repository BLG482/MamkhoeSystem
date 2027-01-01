import { Fragment, useEffect, useRef, useState } from 'react';
import { AdminExercises } from '../components/AdminExercises';
import { AdminMealCatalog } from '../components/AdminMealCatalog';
import { AdminNutritionAi } from '../components/AdminNutritionAi';
import { Link, useNavigate } from 'react-router';
import {
  Activity,
  Bell,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Dumbbell,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  Home,
  LayoutDashboard,
  Leaf,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Ruler,
  Search,
  Shield,
  Sparkles,
  StopCircle,
  Target,
  Trash2,
  Unlock,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import '../../styles/week.css';
import {
  createAdminAccount,
  createAdminFeedback,
  createAdminGoal,
  createAdminMeasurement,
  deleteAdminAccount,
  deleteAdminFeedback,
  deleteAdminGoal,
  deleteAdminMeasurement,
  deleteAdminPlan,
  deleteAdminRequest,
  getAdminAccounts,
  getAdminAiStatus,
  getAdminFeedbacks,
  getAdminGoals,
  getAdminMeasurements,
  getAdminOverview,
  getAdminPlanDetail,
  getAdminPlans,
  getAdminRequests,
  getAdminNutritionRequestSnapshot,
  reloadWorkoutCatalog,
  retrainWorkoutAi,
  rollbackWorkoutAi,
  session,
  setAdminAccountLock,
  signOut,
  stopAdminPlan,
  updateAdminAccount,
  updateAdminFeedback,
  moderateAdminMealFeedback,
  updateAdminGoal,
  updateAdminMeasurement,
  updateAdminPlan,
  updateSessionUser,
  verifyAdminAccount,
  type AdminAccountRow,
  type AdminAiStatus,
  type AdminFeedbackResponse,
  type AdminFeedbackRow,
  type AdminGoalRow,
  type AdminMeasurementRow,
  type AdminOverviewResponse,
  type AdminPlanDetail,
  type AdminPlanRow,
  type AdminRequestRow,
  type RetrainReport,
} from '../../api/health';
import { logoutDemoUser } from '../../data/appStore';
import {
  fetchAdminIntelligenceStatus,
  type IntelligenceStatusResponse,
} from '../../data/intelligenceApi';

type AdminTab =
  | 'exercises'
  | 'meals'
  | 'overview'
  | 'plans'
  | 'goals'
  | 'measurements'
  | 'feedbacks'
  | 'requests'
  | 'ai'
  | 'accounts'
  | 'profile';

type GroupKey = 'planning' | 'aiOps';

const activationReasons: Record<string, string> = {
  insufficient_users: 'Dưới 5 người dùng đủ điều kiện. Điểm phản hồi được tính trên dữ liệu huấn luyện.',
  cold_below_minimum: 'Điểm cold-start dưới 0,88.',
  cold_regression: 'Điểm cold-start giảm.',
  live_regression: 'Điểm trên phản hồi của nhóm đánh giá giảm.',
};

function retrainStatus(run: RetrainReport, activeVersion: string) {
  if (run.candidate_model_version === activeVersion) return 'Đang chạy';
  if (run.activated) return 'Đã từng sử dụng';
  if (run.activation_blockers?.includes('insufficient_users')) return 'Chưa đủ dữ liệu đánh giá';
  if (run.quality_gate_passed === false) return 'Không đạt chuẩn';
  return 'Ứng viên';
}

function retrainDetails(run: RetrainReport) {
  const reasons = run.activation_blockers?.map((reason) => activationReasons[reason] ?? reason);
  if (reasons?.length) return reasons.join(' ');
  if (run.eval_scope === 'operational_feedback_in_sample_small_cohort') {
    return 'Điểm phản hồi được tính trên dữ liệu huấn luyện.';
  }
  return '';
}

const TAB_INFO: Record<AdminTab, { label: string; title: string; group?: GroupKey; groupLabel?: string }> = {
  exercises: { label: 'Danh mục bài tập', title: 'Quản lý bài tập', group: 'aiOps', groupLabel: 'AI & phản hồi' },
  meals: { label: 'Danh mục bữa ăn', title: 'Danh mục bữa ăn', group: 'aiOps', groupLabel: 'AI & phản hồi' },
  overview: { label: 'Tổng quan', title: 'Tổng quan hệ thống' },
  plans: {
    label: 'Kế hoạch người dùng',
    title: 'Quản lý kế hoạch người dùng',
    group: 'planning',
    groupLabel: 'Kế hoạch & mục tiêu',
  },
  goals: {
    label: 'Mục tiêu người dùng',
    title: 'Quản lý mục tiêu người dùng',
    group: 'planning',
    groupLabel: 'Kế hoạch & mục tiêu',
  },
  measurements: {
    label: 'Chỉ số đo cơ thể',
    title: 'Quản lý chỉ số đo cơ thể',
    group: 'planning',
    groupLabel: 'Kế hoạch & mục tiêu',
  },
  feedbacks: {
    label: 'Phản hồi & kiểm duyệt',
    title: 'Quản lý phản hồi & kiểm duyệt',
    group: 'aiOps',
    groupLabel: 'AI & phản hồi',
  },
  requests: {
    label: 'Nhật ký yêu cầu AI',
    title: 'Nhật ký yêu cầu đề xuất',
    group: 'aiOps',
    groupLabel: 'AI & phản hồi',
  },
  ai: {
    label: 'Giám sát AI & Mô hình',
    title: 'Giám sát AI & Mô hình học máy',
    group: 'aiOps',
    groupLabel: 'AI & phản hồi',
  },
  accounts: { label: 'Quản lý tài khoản', title: 'Quản lý tài khoản & phân quyền' },
  profile: { label: 'Hồ sơ quản trị', title: 'Hồ sơ quản trị viên' },
};

const SERVICE_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  online: { label: 'Hoạt động', cls: 'active' },
  offline: { label: 'Mất kết nối', cls: 'stopped' },
  not_configured: { label: 'Chưa cấu hình', cls: 'preview' },
};

const PLAN_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  applied: { label: 'Đang áp dụng', cls: 'active' },
  preview: { label: 'Xem trước', cls: 'preview' },
  replaced: { label: 'Đã thay thế', cls: 'replaced' },
  stopped: { label: 'Đã dừng', cls: 'stopped' },
};

const GOAL_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  active: { label: 'Đang theo dõi', cls: 'active' },
  completed: { label: 'Hoàn thành', cls: 'preview' },
  stopped: { label: 'Đã dừng', cls: 'stopped' },
};

const GOAL_TYPE_LABEL: Record<string, string> = {
  lose: 'Giảm cân',
  lose_weight: 'Giảm cân',
  maintain: 'Giữ cân',
  maintenance: 'Duy trì cân nặng',
  gain: 'Tăng cân',
  gain_muscle: 'Tăng cơ',
  muscle_gain: 'Tăng cơ',
  hypertrophy: 'Tăng cơ',
  strength: 'Tăng sức mạnh',
  fat_loss: 'Giảm mỡ',
  fitness: 'Thể lực',
  general_fitness: 'Thể lực chung',
  endurance: 'Sức bền',
  flexibility: 'Linh hoạt',
};

const KIND_LABEL: Record<string, string> = {
  plan: 'Kế hoạch',
  exercise: 'Bài tập',
  meal: 'Bữa ăn',
};

function fmtDate(val?: string | null) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? val : d.toLocaleString('vi-VN');
}

function fmtShortDate(val?: string | null) {
  if (!val) return '—';
  const raw = String(val).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  return raw;
}

function getInitials(name?: string) {
  const parts = (name || 'QT').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function exportRowsToCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function NutritionRequestSnapshot({ requestId }: { requestId: string }) {
  const [result, setResult] = useState<{ input_snapshot: unknown }>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getAdminNutritionRequestSnapshot(requestId)
      .then((data) => { if (active) setResult(data); })
      .catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [requestId]);

  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p role="status">Đang tải JSON…</p>;
  const snapshot = result.input_snapshot;
  return <pre className="json-snapshot-pre">
    {typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot, null, 2)}
  </pre>;
}

export function AdminPage() {
  const navigate = useNavigate();
  const [authSession, setAuthSession] = useState(session);
  useEffect(() => {
    const syncSession = () => setAuthSession(session());
    window.addEventListener('mamkhoe:store', syncSession);
    return () => window.removeEventListener('mamkhoe:store', syncSession);
  }, []);
  const isApiAdmin = authSession?.user.role === 'admin';

  const [tab, setTab] = useState<AdminTab>('plans');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    planning: true,
    aiOps: false,
  });
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Overview
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  // Accounts
  const [accounts, setAccounts] = useState<AdminAccountRow[]>([]);
  const [accSubtab, setAccSubtab] = useState<'all' | 'user' | 'admin' | 'locked'>('all');
  const [accSearch, setAccSearch] = useState('');
  const [accRole, setAccRole] = useState('');
  const [accLocked, setAccLocked] = useState('');
  const [accModal, setAccModal] = useState<{ mode: 'create' | 'edit'; row?: AdminAccountRow } | null>(null);
  const [accForm, setAccForm] = useState({
    display_name: '',
    email: '',
    password: '',
    role: 'user' as 'user' | 'admin',
    email_verified: true,
  });

  // Plans
  const [plans, setPlans] = useState<AdminPlanRow[]>([]);
  const [planSubtab, setPlanSubtab] = useState<'all' | 'nutrition' | 'workout'>('all');
  const [planStatus, setPlanStatus] = useState('');
  const [planSearch, setPlanSearch] = useState('');
  const [planDetail, setPlanDetail] = useState<AdminPlanDetail | null>(null);
  const [planEdit, setPlanEdit] = useState<AdminPlanRow | null>(null);
  const [planForm, setPlanForm] = useState({
    status: 'applied' as 'preview' | 'applied' | 'stopped' | 'replaced',
    period_start: '',
    period_end: '',
  });

  // Goals
  const [goals, setGoals] = useState<AdminGoalRow[]>([]);
  const [goalSubtab, setGoalSubtab] = useState<'all' | 'nutrition' | 'workout'>('all');
  const [goalStatus, setGoalStatus] = useState('');
  const [goalSearch, setGoalSearch] = useState('');
  const [goalModal, setGoalModal] = useState<{ mode: 'create' | 'edit'; row?: AdminGoalRow } | null>(null);
  const [goalForm, setGoalForm] = useState({
    account_id: '',
    domain: 'nutrition' as 'nutrition' | 'workout',
    goal_type: 'lose',
    status: 'active' as 'active' | 'completed' | 'stopped',
    starting_weight_kg: '',
    target_weight_kg: '',
    target_date: '',
    note: '',
  });

  // Body Measurements
  const [measurements, setMeasurements] = useState<AdminMeasurementRow[]>([]);
  const [measSubtab, setMeasSubtab] = useState<'all' | 'confirmed' | 'unconfirmed'>('all');
  const [measSearch, setMeasSearch] = useState('');
  const [measModal, setMeasModal] = useState<{ mode: 'create' | 'edit'; row?: AdminMeasurementRow } | null>(null);
  const [measForm, setMeasForm] = useState({
    account_id: '',
    weight_kg: '',
    height_cm: '',
    measured_at: '',
    measurements_confirmed: true,
  });

  // Feedbacks
  const [feedbacks, setFeedbacks] = useState<AdminFeedbackResponse | null>(null);
  const [fbSubtab, setFbSubtab] = useState<'all' | 'plan' | 'exercise' | 'meal'>('all');
  const [mealModerationPending, setMealModerationPending] = useState(false);
  const [fbSentiment, setFbSentiment] = useState('');
  const [fbRating, setFbRating] = useState('');
  const [fbSearch, setFbSearch] = useState('');
  const [fbCreateOpen, setFbCreateOpen] = useState(false);
  const [fbEdit, setFbEdit] = useState<AdminFeedbackRow | null>(null);
  const [fbCreateForm, setFbCreateForm] = useState({
    account_id: '',
    plan_id: '',
    rating: 5,
    comment: '',
  });
  const [fbEditForm, setFbEditForm] = useState({
    rating: 5,
    comment: '',
    outcome: '',
  });

  // Requests
  const [requests, setRequests] = useState<AdminRequestRow[]>([]);
  const requestListSequence = useRef(0);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestsError, setRequestsError] = useState('');
  const [reqSubtab, setReqSubtab] = useState<'all' | 'nutrition' | 'workout'>('all');
  const [reqStatus, setReqStatus] = useState('');
  const [reqSearch, setReqSearch] = useState('');
  const [expandedReq, setExpandedReq] = useState<string | null>(null);

  // AI & Models
  const [aiSubtab, setAiSubtab] = useState<'workout' | 'nutrition' | 'modules'>('workout');
  const [aiStatus, setAiStatus] = useState<AdminAiStatus | null>(null);
  const [aiError, setAiError] = useState('');
  const [retrainBusy, setRetrainBusy] = useState(false);
  const [retrainNotice, setRetrainNotice] = useState('');
  const [lastRetrain, setLastRetrain] = useState<RetrainReport | null>(null);
  const [decayRate, setDecayRate] = useState(0.5);
  const [sampleDecay, setSampleDecay] = useState(0.35);
  const [autoActivate, setAutoActivate] = useState(true);
  const [health, setHealth] = useState<Record<string, any> | null>(null);
  const [mlStatus, setMlStatus] = useState<IntelligenceStatusResponse | null>(null);

  // Profile form
  const [profileForm, setProfileForm] = useState({
    display_name: authSession?.user.name || '',
    new_password: '',
  });

  function flash(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 4000);
  }

  async function ensureAccountOptions() {
    if (accounts.length === 0) {
      const rows = await getAdminAccounts();
      setAccounts(rows);
      return rows;
    }
    return accounts;
  }

  async function loadOverview() {
    const data = await getAdminOverview();
    setOverview(data);
  }

  async function loadAccounts(overrides?: { search?: string; role?: string; locked?: string }) {
    const rows = await getAdminAccounts({
      search: overrides?.search ?? accSearch,
      role: overrides?.role ?? accRole,
      locked: overrides?.locked ?? accLocked,
    });
    setAccounts(rows);
  }

  async function loadPlans(overrides?: { domain?: string; status?: string; search?: string }) {
    const d = overrides?.domain ?? (planSubtab === 'all' ? '' : planSubtab);
    const rows = await getAdminPlans({
      domain: d,
      status: overrides?.status ?? planStatus,
      search: overrides?.search ?? planSearch,
    });
    setPlans(rows);
  }

  async function loadGoals(overrides?: { domain?: string; status?: string; search?: string }) {
    const d = overrides?.domain ?? (goalSubtab === 'all' ? '' : goalSubtab);
    const rows = await getAdminGoals({
      domain: d,
      status: overrides?.status ?? goalStatus,
      search: overrides?.search ?? goalSearch,
    });
    setGoals(rows);
  }

  async function loadMeasurements(overrides?: { confirmed?: string; search?: string }) {
    const c =
      overrides?.confirmed ??
      (measSubtab === 'confirmed' ? 'true' : measSubtab === 'unconfirmed' ? 'false' : '');
    const rows = await getAdminMeasurements({
      confirmed: c,
      search: overrides?.search ?? measSearch,
    });
    setMeasurements(rows);
  }

  async function loadFeedbacks(overrides?: { kind?: string; sentiment?: string; search?: string; rating?: string }) {
    const k = overrides?.kind ?? (fbSubtab === 'all' ? '' : fbSubtab);
    const data = await getAdminFeedbacks({
      kind: k,
      sentiment: k === 'meal' ? undefined : (overrides?.sentiment ?? fbSentiment),
      rating: k === 'meal' ? (overrides?.rating ?? fbRating) : undefined,
      search: overrides?.search ?? fbSearch,
    });
    setFeedbacks(data);
  }

  async function loadRequests(overrides?: { domain?: string; execution_status?: string; search?: string }) {
    const d = overrides?.domain ?? (reqSubtab === 'all' ? '' : reqSubtab);
    const sequence = ++requestListSequence.current;
    setRequestsError('');
    setRequestsLoading(true);
    if (d === 'nutrition' || reqSubtab === 'nutrition') {
      setRequests([]);
      setExpandedReq(null);
    }
    try {
      const rows = await getAdminRequests({
        domain: d,
        execution_status: overrides?.execution_status ?? reqStatus,
        search: overrides?.search ?? reqSearch,
      });
      if (sequence === requestListSequence.current) setRequests(rows);
    } catch (err) {
      if (sequence === requestListSequence.current) setRequestsError((err as Error).message);
    } finally {
      if (sequence === requestListSequence.current) setRequestsLoading(false);
    }
  }

  async function loadAiTab() {
    setAiError('');
    const [mlRes] = await Promise.all([
      fetchAdminIntelligenceStatus(),
      getAdminAiStatus()
        .then((res) => setAiStatus(res))
        .catch((err) => setAiError((err as Error).message)),
      loadOverview().catch(() => {}),
    ]);
    setHealth(mlRes.health);
    setMlStatus(mlRes.status);
  }

  async function refreshTab(target: AdminTab = tab) {
    if (!isApiAdmin) return;
    setLoading(true);
    setError('');
    try {
      if (target === 'overview') await loadOverview();
      else if (target === 'accounts') await loadAccounts();
      else if (target === 'plans') await loadPlans();
      else if (target === 'goals') await loadGoals();
      else if (target === 'measurements') await loadMeasurements();
      else if (target === 'feedbacks') await loadFeedbacks();
      else if (target === 'requests') await loadRequests();
      else if (target === 'ai') await loadAiTab();
      else if (target === 'profile') {
        setProfileForm({ display_name: session()?.user.name || '', new_password: '' });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isApiAdmin) void refreshTab(tab);
  }, [isApiAdmin, tab]);

  if (!isApiAdmin) {
    return (
      <div className="admin-gate-page">
        <div className="admin-gate-card">
          <div className="admin-gate-emblem">
            <Shield size={28} />
          </div>
          <span className="eyebrow-tag">MẦM KHỎE · QUẢN TRỊ</span>
          <h1>Khu vực quản trị độc lập</h1>
          <p>
            Giao diện quản trị được tách riêng khỏi trang người dùng. Vui lòng đăng nhập bằng tài khoản quản trị viên để tiếp tục.
          </p>
          <div className="admin-gate-actions">
            <button
              type="button"
              className="btn-pill btn-forest"
              onClick={() => navigate('/dang-nhap?redirect=/quan-tri')}
            >
              <Shield size={15} /> Đăng nhập quản trị viên
            </button>
            <Link to="/" className="btn-pill btn-outline">
              Về trang người dùng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  function selectTab(next: AdminTab) {
    setTab(next);
    setMobileOpen(false);
    const info = TAB_INFO[next];
    if (info.group) {
      setOpenGroups((prev) => ({ ...prev, [info.group!]: true }));
    }
  }

  function toggleGroup(g: GroupKey) {
    setOpenGroups((prev) => ({ ...prev, [g]: !prev[g] }));
  }

  function toggleSidebar() {
    if (window.innerWidth <= 960) setMobileOpen((v) => !v);
    else setSidebarOpen((v) => !v);
  }

  function handleLogout() {
    signOut();
    logoutDemoUser();
    navigate('/dang-nhap', { replace: true });
  }

  // --- Accounts handlers ---
  function openCreateAccount() {
    setAccForm({ display_name: '', email: '', password: '', role: 'user', email_verified: true });
    setAccModal({ mode: 'create' });
  }

  function openEditAccount(row: AdminAccountRow) {
    setAccForm({
      display_name: row.display_name,
      email: row.email,
      password: '',
      role: row.role,
      email_verified: Boolean(row.email_verified_at),
    });
    setAccModal({ mode: 'edit', row });
  }

  async function submitAccount(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (accModal?.mode === 'create') {
        await createAdminAccount(accForm);
        flash(`Đã tạo tài khoản ${accForm.email}.`);
      } else if (accModal?.row) {
        await updateAdminAccount(accModal.row.account_id, {
          display_name: accForm.display_name,
          email: accForm.email,
          role: accForm.role,
          email_verified: accForm.email_verified,
          ...(accForm.password.trim() ? { new_password: accForm.password.trim() } : {}),
        });
        if (String(accModal.row.account_id) === authSession.user.id) {
          updateSessionUser({ name: accForm.display_name.trim(), email: accForm.email.trim() });
        }
        flash(`Đã cập nhật tài khoản ${accForm.email}.`);
      }
      setAccModal(null);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount(row: AdminAccountRow) {
    if (!window.confirm(`Xóa vĩnh viễn tài khoản ${row.email} cùng toàn bộ dữ liệu liên quan?`)) return;
    try {
      await deleteAdminAccount(row.account_id);
      flash(`Đã xóa tài khoản ${row.email}.`);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleLock(acc: AdminAccountRow) {
    const nextLocked = !acc.locked_at;
    let reason: string | undefined;
    if (nextLocked) {
      const input = window.prompt(`Nhập lý do khóa tài khoản ${acc.email}:`, 'Vi phạm quy định sử dụng');
      if (input === null) return;
      reason = input.trim() || 'Khóa bởi quản trị viên';
    }
    try {
      await setAdminAccountLock(acc.account_id, nextLocked, reason);
      flash(nextLocked ? `Đã khóa ${acc.email}.` : `Đã mở khóa ${acc.email}.`);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleVerifyEmail(acc: AdminAccountRow) {
    try {
      await verifyAdminAccount(acc.account_id);
      flash(`Đã xác minh email cho ${acc.email}.`);
      await loadAccounts();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // --- Plans handlers ---
  async function openPlanDetail(planId: number) {
    setError('');
    try {
      const detail = await getAdminPlanDetail(planId);
      setPlanDetail(detail);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function openPlanEdit(row: AdminPlanRow) {
    setPlanForm({
      status: row.status,
      period_start: row.period_start ? String(row.period_start).slice(0, 10) : '',
      period_end: row.period_end ? String(row.period_end).slice(0, 10) : '',
    });
    setPlanEdit(row);
  }

  async function submitPlanEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!planEdit) return;
    setSaving(true);
    setError('');
    try {
      await updateAdminPlan(planEdit.plan_id, {
        status: planForm.status,
        period_start: planForm.period_start || null,
        period_end: planForm.period_end || null,
      });
      flash(`Đã cập nhật kế hoạch #${planEdit.plan_id}.`);
      setPlanEdit(null);
      await loadPlans();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStopPlan(plan: AdminPlanRow) {
    if (!window.confirm(`Dừng kế hoạch #${plan.plan_id} của ${plan.account_email}?`)) return;
    try {
      await stopAdminPlan(plan.plan_id);
      flash(`Đã dừng kế hoạch #${plan.plan_id}.`);
      await loadPlans();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeletePlan(plan: AdminPlanRow) {
    if (!window.confirm(`Xóa kế hoạch #${plan.plan_id} của ${plan.account_email}?`)) return;
    try {
      await deleteAdminPlan(plan.plan_id);
      flash(`Đã xóa kế hoạch #${plan.plan_id}.`);
      await loadPlans();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // --- Goals handlers ---
  async function openCreateGoal() {
    try {
      const list = await ensureAccountOptions();
      setGoalForm({
        account_id: list[0] ? String(list[0].account_id) : '',
        domain: goalSubtab === 'workout' ? 'workout' : 'nutrition',
        goal_type: goalSubtab === 'workout' ? 'hypertrophy' : 'lose',
        status: 'active',
        starting_weight_kg: '',
        target_weight_kg: '',
        target_date: '',
        note: '',
      });
      setGoalModal({ mode: 'create' });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function openEditGoal(row: AdminGoalRow) {
    setGoalForm({
      account_id: String(row.account_id),
      domain: row.domain,
      goal_type: row.goal_type,
      status: row.status,
      starting_weight_kg: row.starting_weight_kg != null ? String(row.starting_weight_kg) : '',
      target_weight_kg: row.target_weight_kg != null ? String(row.target_weight_kg) : '',
      target_date: row.target_date ? String(row.target_date).slice(0, 10) : '',
      note: row.note || '',
    });
    setGoalModal({ mode: 'edit', row });
  }

  async function submitGoal(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        domain: goalForm.domain,
        goal_type: goalForm.goal_type,
        status: goalForm.status,
        starting_weight_kg: goalForm.starting_weight_kg ? Number(goalForm.starting_weight_kg) : null,
        target_weight_kg: goalForm.target_weight_kg ? Number(goalForm.target_weight_kg) : null,
        target_date: goalForm.target_date || null,
        note: goalForm.note.trim() || null,
      };
      if (goalModal?.mode === 'create') {
        await createAdminGoal({ account_id: Number(goalForm.account_id), ...payload });
        flash('Đã thêm mục tiêu người dùng.');
      } else if (goalModal?.row) {
        await updateAdminGoal(goalModal.row.goal_id, payload);
        flash(`Đã cập nhật mục tiêu #${goalModal.row.goal_id}.`);
      }
      setGoalModal(null);
      await loadGoals();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGoal(row: AdminGoalRow) {
    if (!window.confirm(`Xóa mục tiêu #${row.goal_id} của ${row.account_email}?`)) return;
    try {
      await deleteAdminGoal(row.goal_id);
      flash(`Đã xóa mục tiêu #${row.goal_id}.`);
      await loadGoals();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // --- Measurements handlers ---
  async function openCreateMeasurement() {
    try {
      const list = await ensureAccountOptions();
      setMeasForm({
        account_id: list[0] ? String(list[0].account_id) : '',
        weight_kg: '',
        height_cm: '',
        measured_at: new Date().toISOString().slice(0, 16),
        measurements_confirmed: true,
      });
      setMeasModal({ mode: 'create' });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function openEditMeasurement(row: AdminMeasurementRow) {
    setMeasForm({
      account_id: String(row.account_id),
      weight_kg: row.weight_kg != null ? String(row.weight_kg) : '',
      height_cm: row.height_cm != null ? String(row.height_cm) : '',
      measured_at: row.measured_at ? String(row.measured_at).slice(0, 16) : '',
      measurements_confirmed: Boolean(row.measurements_confirmed),
    });
    setMeasModal({ mode: 'edit', row });
  }

  async function submitMeasurement(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        weight_kg: measForm.weight_kg ? Number(measForm.weight_kg) : null,
        height_cm: measForm.height_cm ? Number(measForm.height_cm) : null,
        measured_at: measForm.measured_at ? new Date(measForm.measured_at).toISOString() : null,
        measurements_confirmed: measForm.measurements_confirmed,
      };
      if (measModal?.mode === 'create') {
        await createAdminMeasurement({ account_id: Number(measForm.account_id), ...payload });
        flash('Đã thêm bản đo cơ thể.');
      } else if (measModal?.row) {
        await updateAdminMeasurement(measModal.row.measurement_id, payload);
        flash(`Đã cập nhật bản đo #${measModal.row.measurement_id}.`);
      }
      setMeasModal(null);
      await loadMeasurements();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMeasurement(row: AdminMeasurementRow) {
    if (!window.confirm(`Xóa bản đo #${row.measurement_id} của ${row.account_email}?`)) return;
    try {
      await deleteAdminMeasurement(row.measurement_id);
      flash(`Đã xóa bản đo #${row.measurement_id}.`);
      await loadMeasurements();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // --- Feedbacks handlers ---
  async function openCreateFeedback() {
    try {
      const [accList, planList] = await Promise.all([
        ensureAccountOptions(),
        plans.length ? Promise.resolve(plans) : getAdminPlans(),
      ]);
      if (plans.length === 0) setPlans(planList);
      setFbCreateForm({
        account_id: accList[0] ? String(accList[0].account_id) : '',
        plan_id: planList[0] ? String(planList[0].plan_id) : '',
        rating: 5,
        comment: '',
      });
      setFbCreateOpen(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submitCreateFeedback(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await createAdminFeedback({
        account_id: Number(fbCreateForm.account_id),
        plan_id: Number(fbCreateForm.plan_id),
        rating: Number(fbCreateForm.rating),
        comment: fbCreateForm.comment.trim() || null,
      });
      flash('Đã thêm phản hồi kế hoạch.');
      setFbCreateOpen(false);
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function openEditFeedback(row: AdminFeedbackRow) {
    setFbEditForm({
      rating: row.rating ?? 5,
      comment: row.comment || '',
      outcome: row.outcome || '',
    });
    setFbEdit(row);
  }

  async function submitEditFeedback(e: React.FormEvent) {
    e.preventDefault();
    if (!fbEdit) return;
    setSaving(true);
    setError('');
    try {
      await updateAdminFeedback(fbEdit.kind, fbEdit.feedback_id, {
        rating: Number(fbEditForm.rating),
        comment: fbEditForm.comment.trim() || null,
        outcome: fbEditForm.outcome || null,
      });
      flash('Đã cập nhật phản hồi.');
      setFbEdit(null);
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleMealModeration(row: AdminFeedbackRow, flag: 'comment_hidden' | 'excluded_from_learning') {
    setMealModerationPending(true);
    setError('');
    try {
      await moderateAdminMealFeedback(row.feedback_id, flag, !row[flag]);
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMealModerationPending(false);
    }
  }

  async function handleDeleteFeedback(kind: 'plan' | 'exercise' | 'meal', id: number) {
    if (!window.confirm('Xóa phản hồi này khỏi hệ thống?')) return;
    try {
      await deleteAdminFeedback(kind, id);
      flash('Đã xóa phản hồi.');
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeleteRequest(requestId: string) {
    if (!window.confirm(`Xóa yêu cầu đề xuất ${requestId.slice(0, 12)}…?`)) return;
    try {
      await deleteAdminRequest(requestId);
      flash('Đã xóa nhật ký yêu cầu.');
      await loadRequests();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // --- Profile update ---
  async function submitAdminProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await updateAdminAccount(Number(authSession.user.id), {
        display_name: profileForm.display_name.trim(),
        role: 'admin',
        email_verified: true,
        ...(profileForm.new_password.trim() ? { new_password: profileForm.new_password.trim() } : {}),
      });
      updateSessionUser({ name: profileForm.display_name.trim() });
      setProfileForm((p) => ({ ...p, new_password: '' }));
      flash('Đã cập nhật hồ sơ quản trị viên.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  // --- AI handlers ---
  async function handleRetrain() {
    setRetrainBusy(true);
    setLastRetrain(null);
    setRetrainNotice('');
    try {
      const res = await retrainWorkoutAi({
        decay_rate: decayRate,
        sample_decay: sampleDecay,
        activate: autoActivate,
      });
      setLastRetrain(res);
      if (res.status === 'retrained') {
        setRetrainNotice(
          res.activated
            ? `Đã huấn luyện và kích hoạt model mới ${res.active_model_version}!`
            : `Đã huấn luyện ứng viên ${res.candidate_model_version} (chưa kích hoạt).`,
        );
        await loadAiTab();
      } else {
        setRetrainNotice(res.message || 'Chưa đủ phản hồi đồng ý để huấn luyện lại.');
      }
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  async function handleReloadCatalog() {
    setRetrainBusy(true);
    setRetrainNotice('');
    try {
      const res = await reloadWorkoutCatalog();
      setRetrainNotice(
        `Đã tải lại danh mục bài tập zero-shot (${res.catalog_size} bài) cho model ${res.model_version}.`,
      );
      await loadAiTab();
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  async function handleRollback() {
    setRetrainBusy(true);
    setRetrainNotice('');
    try {
      const res = await rollbackWorkoutAi('models/v3_feedback');
      setRetrainNotice(`Đã khôi phục về model nền ${res.model_version} (${res.model_dir}).`);
      await loadAiTab();
    } catch (err) {
      setRetrainNotice((err as Error).message);
    } finally {
      setRetrainBusy(false);
    }
  }

  const info = TAB_INFO[tab];
  const offline = aiStatus?.reports.offline_metrics;
  const qa = aiStatus?.reports.scenario_summary;
  const fb = aiStatus?.reports.feedback_loop;
  const drift = aiStatus?.reports.drift;
  const liveHistory = aiStatus?.reports.live_retrain_history || [];

  const dailyMap = new Map<string, { nutrition: number; workout: number }>();
  (overview?.counts.daily_requests || []).forEach((r) => {
    const cur = dailyMap.get(r.day) || { nutrition: 0, workout: 0 };
    cur[r.domain] += r.count;
    dailyMap.set(r.day, cur);
  });
  const dailyEntries = Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const maxDaily = Math.max(1, ...dailyEntries.map(([, v]) => v.nutrition + v.workout));

  return (
    <div className="admin-shell">
      {/* FULL-WIDTH WHITE TOP HEADER BAR */}
      <header className="admin-header">
        <div className="admin-header-left">
          <button
            type="button"
            className="admin-burger-btn"
            aria-label="Ẩn/hiện menu bên trái"
            onClick={toggleSidebar}
          >
            <Menu size={20} />
          </button>
          <div className="admin-header-brand">
            <span className="admin-logo-mark">
              <Leaf size={17} strokeWidth={2.2} />
            </span>
            <div className="admin-header-titles">
              <span>Hệ thống đề xuất dinh dưỡng &amp; tập luyện</span>
              <strong>Mầm Khỏe — Quản trị hệ thống</strong>
            </div>
          </div>
        </div>

        <div className="admin-header-right">
          <span className="admin-role-pill">Quản trị viên</span>
          <Link to="/" className="admin-icon-btn" title="Xem trang người dùng" aria-label="Xem trang người dùng">
            <Home size={18} />
          </Link>
          <button
            type="button"
            className="admin-icon-btn"
            title="Tổng quan trạng thái dịch vụ"
            aria-label="Tổng quan trạng thái dịch vụ"
            onClick={() => selectTab('overview')}
          >
            <Bell size={18} />
          </button>
          <button
            type="button"
            className="admin-avatar-trigger"
            aria-expanded={avatarMenuOpen}
            onClick={() => setAvatarMenuOpen((v) => !v)}
          >
            <span className="admin-avatar-circle">{getInitials(authSession.user.name)}</span>
            <ChevronDown size={14} />
          </button>
          {avatarMenuOpen && (
            <div className="admin-user-dropdown">
              <div className="admin-dropdown-head">
                <strong>{authSession.user.name}</strong>
                <small>{authSession.user.email}</small>
              </div>
              <button
                type="button"
                className="admin-dropdown-item"
                onClick={() => {
                  setAvatarMenuOpen(false);
                  selectTab('profile');
                }}
              >
                <UserCog size={14} /> Hồ sơ quản trị
              </button>
              <Link to="/" className="admin-dropdown-item" onClick={() => setAvatarMenuOpen(false)}>
                <ExternalLink size={14} /> Trang người dùng
              </Link>
              <button type="button" className="admin-dropdown-item danger" onClick={handleLogout}>
                <LogOut size={14} /> Đăng xuất
              </button>
            </div>
          )}
        </div>
      </header>

      {/* BODY: PURE WHITE BORDERED SIDEBAR + WHITE MAIN CANVAS */}
      <div className="admin-body">
        {mobileOpen && (
          <div className="admin-sidebar-backdrop" aria-hidden="true" onClick={() => setMobileOpen(false)} />
        )}

        <aside
          className={`admin-sidebar ${sidebarOpen ? '' : 'collapsed'} ${mobileOpen ? 'open' : ''}`}
          aria-label="Điều hướng quản trị"
        >
          <nav className="admin-sidebar-nav">
            <button
              type="button"
              className={`admin-nav-item ${tab === 'overview' ? 'active' : ''}`}
              aria-current={tab === 'overview' ? 'page' : undefined}
              onClick={() => selectTab('overview')}
            >
              <span className="admin-nav-label">
                <LayoutDashboard size={17} />
                <span>Tổng quan</span>
              </span>
            </button>

            <div className="admin-nav-group">
              <button
                type="button"
                className={`admin-nav-group-btn ${info.group === 'planning' ? 'active' : ''}`}
                aria-expanded={openGroups.planning}
                onClick={() => toggleGroup('planning')}
              >
                <span className="admin-nav-label">
                  <ClipboardList size={17} />
                  <span>Kế hoạch &amp; mục tiêu</span>
                </span>
                <ChevronRight
                  size={15}
                  className={`admin-nav-chevron ${openGroups.planning ? 'open' : ''}`}
                />
              </button>
              {openGroups.planning && (
                <div className="admin-nav-sublist">
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'plans' ? 'active' : ''}`}
                    onClick={() => selectTab('plans')}
                  >
                    <ClipboardList size={15} /> Kế hoạch người dùng
                  </button>
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'goals' ? 'active' : ''}`}
                    onClick={() => selectTab('goals')}
                  >
                    <Target size={15} /> Mục tiêu người dùng
                  </button>
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'measurements' ? 'active' : ''}`}
                    onClick={() => selectTab('measurements')}
                  >
                    <Ruler size={15} /> Chỉ số đo cơ thể
                  </button>
                </div>
              )}
            </div>

            <div className="admin-nav-group">
              <button
                type="button"
                className={`admin-nav-group-btn ${info.group === 'aiOps' ? 'active' : ''}`}
                aria-expanded={openGroups.aiOps}
                onClick={() => toggleGroup('aiOps')}
              >
                <span className="admin-nav-label">
                  <Brain size={17} />
                  <span>AI &amp; phản hồi</span>
                </span>
                <ChevronRight
                  size={15}
                  className={`admin-nav-chevron ${openGroups.aiOps ? 'open' : ''}`}
                />
              </button>
              {openGroups.aiOps && (
                <div className="admin-nav-sublist">
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'exercises' ? 'active' : ''}`}
                    onClick={() => selectTab('exercises')}
                  >
                    <Dumbbell size={15} /> Danh mục bài tập
                  </button>
                  <button type="button"
                    className={`admin-nav-subitem ${tab === 'meals' ? 'active' : ''}`}
                    onClick={() => selectTab('meals')}
                  >
                    <ClipboardList size={15} /> Danh mục bữa ăn
                  </button>
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'feedbacks' ? 'active' : ''}`}
                    onClick={() => selectTab('feedbacks')}
                  >
                    <MessageSquare size={15} /> Phản hồi &amp; kiểm duyệt
                  </button>
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'requests' ? 'active' : ''}`}
                    onClick={() => selectTab('requests')}
                  >
                    <Activity size={15} /> Nhật ký yêu cầu AI
                  </button>
                  <button
                    type="button"
                    className={`admin-nav-subitem ${tab === 'ai' ? 'active' : ''}`}
                    onClick={() => selectTab('ai')}
                  >
                    <Cpu size={15} /> Giám sát AI &amp; Mô hình
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className={`admin-nav-item ${tab === 'accounts' ? 'active' : ''}`}
              aria-current={tab === 'accounts' ? 'page' : undefined}
              onClick={() => selectTab('accounts')}
            >
              <span className="admin-nav-label">
                <Users size={17} />
                <span>Quản lý tài khoản</span>
              </span>
            </button>

            <button
              type="button"
              className={`admin-nav-item ${tab === 'profile' ? 'active' : ''}`}
              aria-current={tab === 'profile' ? 'page' : undefined}
              onClick={() => selectTab('profile')}
            >
              <span className="admin-nav-label">
                <UserCog size={17} />
                <span>Hồ sơ quản trị</span>
              </span>
            </button>
          </nav>

          <div className="admin-sidebar-identity">
            <strong>{authSession.user.name}</strong>
            <small>Quản trị viên</small>
          </div>
        </aside>

        {/* MAIN WHITE WORKSPACE */}
        <main className="admin-main">
          <nav className="admin-breadcrumb" aria-label="Đường dẫn trang">
            <button type="button" onClick={() => selectTab('overview')}>
              Trang chủ
            </button>
            {info.groupLabel && (
              <>
                <ChevronRight size={13} />
                <span>{info.groupLabel}</span>
              </>
            )}
            <ChevronRight size={13} />
            <strong>{info.label}</strong>
          </nav>

          <h1 className="admin-page-title">{info.title}</h1>

          {notice && (
            <div className="feedback-toast-banner" role="status">
              <CheckCircle2 size={16} /> <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="status-alert-card error" role="alert">
              <p>{error}</p>
            </div>
          )}

          {tab === 'exercises' && <AdminExercises />}
          {tab === 'meals' && <AdminMealCatalog />}

          {/* ===================== OVERVIEW ===================== */}
          {tab === 'overview' && (
            <div className="stack-col">
              {!overview ? (
                <div className="admin-empty-box">Đang tải tổng quan hệ thống…</div>
              ) : (
                <>
                  <section className="admin-flat-card">
                    <div className="panel-head">
                      <div>
                        <h2>Trạng thái các dịch vụ lõi</h2>
                        <p className="muted-line">
                          Kiểm tra trực tiếp API, MySQL, 2 mô hình AI và dịch vụ gửi email Gmail SMTP.
                        </p>
                      </div>
                      <Database size={18} />
                    </div>
                    <div className="admin-service-grid">
                      {Object.entries(overview.services).map(([key, svc]) => {
                        if (!svc) return null;
                        const badge = SERVICE_STATUS_LABEL[svc.status] || SERVICE_STATUS_LABEL.offline;
                        return (
                          <article key={key} className="admin-service-card">
                            <div className="admin-ml-top">
                              <b>{svc.name}</b>
                              <span className={`status-pill ${badge.cls}`}>{badge.label}</span>
                            </div>
                            {svc.database && <small>CSDL: <code>{svc.database}</code></small>}
                            {svc.modules && <small>{svc.modules} mô-đun học máy bổ trợ</small>}
                            {svc.url && !svc.detail && <small>Máy chủ: <code>{svc.url}</code></small>}
                            {svc.detail && (
                              <small>
                                Model: <code>{String(svc.detail.model_version || svc.detail.processor_version || '—')}</code>
                                {svc.detail.catalog_size ? ` · ${svc.detail.catalog_size} mục` : ''}
                              </small>
                            )}
                            {svc.error && <small className="text-danger">{svc.error}</small>}
                          </article>
                        );
                      })}
                    </div>
                  </section>

                  <section className="admin-kpi-grid">
                    <article className="admin-flat-card admin-kpi-card">
                      <span>Tài khoản hệ thống</span>
                      <strong>{overview.counts.accounts.total}</strong>
                      <small>
                        {overview.counts.accounts.active} hoạt động · {overview.counts.accounts.locked} khóa · {overview.counts.accounts.admins} admin
                      </small>
                    </article>
                    <article className="admin-flat-card admin-kpi-card">
                      <span>Kế hoạch người dùng</span>
                      <strong>{overview.counts.plans.applied}</strong>
                      <small>
                        đang áp dụng / {overview.counts.plans.total} tổng kế hoạch
                      </small>
                    </article>
                    <article className="admin-flat-card admin-kpi-card">
                      <span>Mục tiêu &amp; Chỉ số đo</span>
                      <strong>{overview.counts.goals?.active ?? 0}</strong>
                      <small>
                        mục tiêu đang mở / {overview.counts.goals?.total ?? 0} · {overview.counts.measurements?.total ?? 0} bản đo
                      </small>
                    </article>
                    <article className="admin-flat-card admin-kpi-card">
                      <span>Yêu cầu &amp; Phản hồi</span>
                      <strong>{overview.counts.requests.total}</strong>
                      <small>
                        Thành công: {overview.counts.requests.pass_rate_pct}% · {overview.counts.feedbacks.total} phản hồi
                      </small>
                    </article>
                  </section>

                  <section className="admin-flat-card">
                    <h2>Yêu cầu đề xuất 7 ngày gần đây</h2>
                    <p className="muted-line">Phân bổ lượt tạo thực đơn (DD) và lịch tập (TL).</p>
                    {dailyEntries.length === 0 ? (
                      <div className="admin-empty-box" style={{ marginTop: 12 }}>
                        Chưa có yêu cầu nào trong 7 ngày qua.
                      </div>
                    ) : (
                      <div className="admin-bar-list">
                        {dailyEntries.map(([day, val]) => {
                          const total = val.nutrition + val.workout;
                          return (
                            <div key={day} className="admin-bar-row">
                              <span className="admin-bar-day">{day.split('-').reverse().join('/')}</span>
                              <div className="admin-bar-track">
                                <div
                                  className="admin-bar-fill nutri"
                                  style={{ width: `${(val.nutrition / maxDaily) * 100}%` }}
                                />
                                <div
                                  className="admin-bar-fill work"
                                  style={{ width: `${(val.workout / maxDaily) * 100}%` }}
                                />
                              </div>
                              <span className="admin-bar-num">
                                {total} ({val.nutrition} DD / {val.workout} TL)
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* ===================== PLANS ===================== */}
          {tab === 'plans' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả kế hoạch'],
                  ['nutrition', 'Thực đơn dinh dưỡng'],
                  ['workout', 'Lịch tập luyện'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${planSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setPlanSubtab(key);
                      void loadPlans({ domain: key === 'all' ? '' : key });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  <select
                    className="admin-control"
                    value={planStatus}
                    onChange={(e) => setPlanStatus(e.target.value)}
                  >
                    <option value="">-- Chọn tình trạng --</option>
                    <option value="applied">Đang áp dụng</option>
                    <option value="preview">Xem trước</option>
                    <option value="replaced">Đã thay thế</option>
                    <option value="stopped">Đã dừng</option>
                  </select>
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Mã kế hoạch, tên, email..."
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadPlans()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadPlans()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadPlans()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                  <button
                    type="button"
                    className="admin-btn-soft"
                    onClick={() =>
                      exportRowsToCsv(
                        'ke-hoach-nguoi-dung.csv',
                        ['Mã', 'Người dùng', 'Email', 'Lĩnh vực', 'Chu kỳ từ', 'Chu kỳ đến', 'Trạng thái'],
                        plans.map((p) => [
                          p.plan_id,
                          p.account_name,
                          p.account_email,
                          p.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện',
                          fmtShortDate(p.period_start),
                          fmtShortDate(p.period_end),
                          PLAN_STATUS_LABEL[p.status]?.label || p.status,
                        ]),
                      )
                    }
                  >
                    <Download size={14} /> Xuất CSV
                  </button>
                </div>
              </div>

              {plans.length === 0 ? (
                <div className="admin-empty-box">Không tìm thấy kế hoạch nào phù hợp với điều kiện lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>Mã</th>
                        <th>Tài khoản</th>
                        <th>Lĩnh vực</th>
                        <th>Chu kỳ</th>
                        <th>Nội dung</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plans.map((p) => {
                        const st = PLAN_STATUS_LABEL[p.status] || { label: p.status, cls: 'replaced' };
                        return (
                          <tr key={p.plan_id}>
                            <td><code>#{p.plan_id}</code></td>
                            <td>
                              <b>{p.account_name}</b>
                              <div className="table-sub">{p.account_email}</div>
                            </td>
                            <td>{p.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                            <td>
                              {fmtShortDate(p.period_start)}
                              {p.period_end && p.period_end !== p.period_start ? ` → ${fmtShortDate(p.period_end)}` : ''}
                            </td>
                            <td>
                              {p.domain === 'nutrition' ? `${p.meal_count} bữa` : `${p.session_count} buổi`} · v{p.revision}
                            </td>
                            <td><span className={`status-pill ${st.cls}`}>{st.label}</span></td>
                            <td>
                              <div className="admin-row-actions">
                                <button
                                  type="button"
                                  className="admin-icon-action"
                                  onClick={() => void openPlanDetail(p.plan_id)}
                                >
                                  <Eye size={13} /> Xem
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-action"
                                  onClick={() => openPlanEdit(p)}
                                >
                                  <Pencil size={13} /> Sửa
                                </button>
                                {(p.status === 'applied' || p.status === 'preview') && (
                                  <button
                                    type="button"
                                    className="admin-icon-action"
                                    onClick={() => void handleStopPlan(p)}
                                  >
                                    <StopCircle size={13} /> Dừng
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="admin-icon-action danger"
                                  onClick={() => void handleDeletePlan(p)}
                                >
                                  <Trash2 size={13} /> Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{plans.length}</strong>
              </div>
            </>
          )}

          {/* ===================== GOALS (CRUD) ===================== */}
          {tab === 'goals' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả mục tiêu'],
                  ['nutrition', 'Dinh dưỡng'],
                  ['workout', 'Tập luyện'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${goalSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setGoalSubtab(key);
                      void loadGoals({ domain: key === 'all' ? '' : key });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  <select
                    className="admin-control"
                    value={goalStatus}
                    onChange={(e) => setGoalStatus(e.target.value)}
                  >
                    <option value="">-- Chọn trạng thái --</option>
                    <option value="active">Đang theo dõi</option>
                    <option value="completed">Hoàn thành</option>
                    <option value="stopped">Đã dừng</option>
                  </select>
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Tên, email, loại mục tiêu..."
                    value={goalSearch}
                    onChange={(e) => setGoalSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadGoals()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadGoals()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadGoals()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                  <button
                    type="button"
                    className="admin-btn-soft"
                    onClick={() =>
                      exportRowsToCsv(
                        'muc-tieu-nguoi-dung.csv',
                        ['ID', 'Người dùng', 'Email', 'Lĩnh vực', 'Mục tiêu', 'Cân đầu', 'Cân đích', 'Hạn', 'Trạng thái'],
                        goals.map((g) => [
                          g.goal_id,
                          g.account_name,
                          g.account_email,
                          g.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện',
                          GOAL_TYPE_LABEL[g.goal_type] || g.goal_type,
                          g.starting_weight_kg ?? '',
                          g.target_weight_kg ?? '',
                          fmtShortDate(g.target_date),
                          GOAL_STATUS_LABEL[g.status]?.label || g.status,
                        ]),
                      )
                    }
                  >
                    <Download size={14} /> Xuất CSV
                  </button>
                  <button type="button" className="admin-btn-primary" onClick={() => void openCreateGoal()}>
                    <Plus size={15} /> Thêm mục tiêu
                  </button>
                </div>
              </div>

              {goals.length === 0 ? (
                <div className="admin-empty-box">Không tìm thấy mục tiêu nào phù hợp với điều kiện lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Người dùng</th>
                        <th>Lĩnh vực</th>
                        <th>Loại mục tiêu</th>
                        <th>Cân nặng (kg)</th>
                        <th>Hạn mục tiêu</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {goals.map((g) => {
                        const st = GOAL_STATUS_LABEL[g.status] || { label: g.status, cls: 'replaced' };
                        return (
                          <tr key={g.goal_id}>
                            <td><code>#{g.goal_id}</code></td>
                            <td>
                              <b>{g.account_name}</b>
                              <div className="table-sub">{g.account_email}</div>
                            </td>
                            <td>{g.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                            <td>
                              <b>{GOAL_TYPE_LABEL[g.goal_type] || g.goal_type}</b>
                              {g.note && <div className="table-sub">{g.note}</div>}
                            </td>
                            <td>
                              {g.starting_weight_kg != null || g.target_weight_kg != null
                                ? `${g.starting_weight_kg ?? '—'} → ${g.target_weight_kg ?? '—'}`
                                : '—'}
                            </td>
                            <td>{fmtShortDate(g.target_date)}</td>
                            <td><span className={`status-pill ${st.cls}`}>{st.label}</span></td>
                            <td>
                              <div className="admin-row-actions">
                                <button type="button" className="admin-icon-action" onClick={() => openEditGoal(g)}>
                                  <Pencil size={13} /> Sửa
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-action danger"
                                  onClick={() => void handleDeleteGoal(g)}
                                >
                                  <Trash2 size={13} /> Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{goals.length}</strong>
              </div>
            </>
          )}

          {/* ===================== MEASUREMENTS (CRUD) ===================== */}
          {tab === 'measurements' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả bản đo'],
                  ['confirmed', 'Đã xác nhận'],
                  ['unconfirmed', 'Chưa xác nhận'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${measSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setMeasSubtab(key);
                      void loadMeasurements({
                        confirmed: key === 'confirmed' ? 'true' : key === 'unconfirmed' ? 'false' : '',
                      });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Tìm tên hoặc email..."
                    value={measSearch}
                    onChange={(e) => setMeasSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadMeasurements()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadMeasurements()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadMeasurements()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                  <button type="button" className="admin-btn-primary" onClick={() => void openCreateMeasurement()}>
                    <Plus size={15} /> Thêm bản đo
                  </button>
                </div>
              </div>

              {measurements.length === 0 ? (
                <div className="admin-empty-box">Không tìm thấy bản đo cơ thể nào phù hợp với điều kiện lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Người dùng</th>
                        <th>Cân nặng (kg)</th>
                        <th>Chiều cao (cm)</th>
                        <th>Thời điểm đo</th>
                        <th>Xác nhận</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {measurements.map((m) => (
                        <tr key={m.measurement_id}>
                          <td><code>#{m.measurement_id}</code></td>
                          <td>
                            <b>{m.account_name}</b>
                            <div className="table-sub">{m.account_email}</div>
                          </td>
                          <td>{m.weight_kg ?? '—'}</td>
                          <td>{m.height_cm ?? '—'}</td>
                          <td>{fmtDate(m.measured_at)}</td>
                          <td>
                            <span className={`status-pill ${m.measurements_confirmed ? 'active' : 'preview'}`}>
                              {m.measurements_confirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
                            </span>
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                className="admin-icon-action"
                                onClick={() => openEditMeasurement(m)}
                              >
                                <Pencil size={13} /> Sửa
                              </button>
                              <button
                                type="button"
                                className="admin-icon-action danger"
                                onClick={() => void handleDeleteMeasurement(m)}
                              >
                                <Trash2 size={13} /> Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{measurements.length}</strong>
              </div>
            </>
          )}

          {/* ===================== FEEDBACKS (CRUD) ===================== */}
          {tab === 'feedbacks' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả phản hồi'],
                  ['plan', 'Kế hoạch'],
                  ['exercise', 'Bài tập'],
                  ['meal', 'Bữa ăn'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${fbSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setFbSubtab(key);
                      void loadFeedbacks({ kind: key === 'all' ? '' : key });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  {fbSubtab === 'meal' ? (
                    <select className="admin-control" aria-label="Lọc theo số sao"
                      value={fbRating} onChange={(e) => {
                        const rating = e.target.value;
                        setFbRating(rating);
                        void loadFeedbacks({ rating });
                      }}>
                      <option value="">Tất cả số sao</option>
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <option key={rating} value={rating}>{rating} sao</option>
                      ))}
                    </select>
                  ) : (
                    <select
                      className="admin-control"
                      value={fbSentiment}
                      onChange={(e) => setFbSentiment(e.target.value)}
                    >
                      <option value="">-- Chọn cảm xúc --</option>
                      <option value="positive">Tích cực</option>
                      <option value="neutral">Trung lập</option>
                      <option value="negative">Cần cải thiện</option>
                    </select>
                  )}
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Nội dung, người dùng..."
                    value={fbSearch}
                    onChange={(e) => setFbSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadFeedbacks()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadFeedbacks()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadFeedbacks()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                  <button type="button" className="admin-btn-primary" onClick={() => void openCreateFeedback()}>
                    <Plus size={15} /> Thêm phản hồi
                  </button>
                </div>
              </div>

              {!feedbacks || feedbacks.items.length === 0 ? (
                <div className="admin-empty-box">Chưa có phản hồi nào phù hợp với điều kiện lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>Loại / Mục</th>
                        <th>Người dùng</th>
                        <th>Điểm</th>
                        <th>Nội dung</th>
                        {fbSubtab !== 'meal' && <th>Phân tích cảm xúc</th>}
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedbacks.items.map((item) => {
                        const a = item.analysis;
                        return (
                          <tr key={`${item.kind}-${item.feedback_id}`}>
                            <td>
                              <span className="status-pill replaced">{KIND_LABEL[item.kind] || item.kind}</span>
                              <div className="table-sub">{item.item_name}</div>
                            </td>
                            <td>
                              <b>{item.account_name}</b>
                              <div className="table-sub">{item.account_email}</div>
                              {item.test_account ? <span className="status-pill preview">Kiểm thử</span> : null}
                            </td>
                            <td>{item.rating !== null ? `${item.rating}/5` : '—'}</td>
                            <td>
                              {item.comment_hidden ? 'Nhận xét đã ẩn' : (item.comment || '—')}
                              {item.excluded_from_learning ? <div className="table-sub">Đã loại khỏi dữ liệu học</div> : null}
                              {item.outcome && <div className="table-sub">
                                {item.kind === 'meal'
                                  ? ('Khẩu phần ' + ({ small: 'ít', enough: 'vừa', large: 'nhiều' }[item.outcome] ?? item.outcome))
                                  : ('Kết quả: ' + item.outcome)}
                              </div>}
                              {item.kind === 'meal' && item.reject_reason && <div className="table-sub">
                                {({ taste_like: 'Hợp khẩu vị', taste_dislike: 'Không hợp khẩu vị', preparation: 'Khó chuẩn bị' }[item.reject_reason] ?? item.reject_reason)}
                              </div>}
                            </td>
                            {fbSubtab !== 'meal' && <td>
                              {a ? (
                                <>
                                  <span
                                    className={`status-pill ${
                                      a.sentiment === 'positive'
                                        ? 'active'
                                        : a.sentiment === 'negative'
                                        ? 'stopped'
                                        : 'preview'
                                    }`}
                                  >
                                    {a.sentiment_label}
                                  </span>
                                  <div className="table-sub">
                                    {a.topic_label}{a.confidence != null && ` (${Math.round(a.confidence * 100)}%)`}
                                  </div>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>}
                            <td>
                              <div className="admin-row-actions">
                                {item.kind === 'meal' ? <>
                                  {(item.comment || item.comment_hidden) && (
                                    <button type="button" className="admin-icon-action" disabled={mealModerationPending}
                                      onClick={() => void toggleMealModeration(item, 'comment_hidden')}>
                                      {item.comment_hidden ? 'Hiện nhận xét' : 'Ẩn nhận xét'}
                                    </button>
                                  )}
                                  <button type="button" className="admin-icon-action" disabled={mealModerationPending}
                                    onClick={() => void toggleMealModeration(item, 'excluded_from_learning')}>
                                    {item.excluded_from_learning ? 'Cho dùng để học' : 'Loại khỏi dữ liệu học'}
                                  </button>
                                </> : <>
                                  <button
                                    type="button"
                                    className="admin-icon-action"
                                    onClick={() => openEditFeedback(item)}
                                  >
                                    <Pencil size={13} /> Sửa
                                  </button>
                                  <button
                                    type="button"
                                    className="admin-icon-action danger"
                                    onClick={() => void handleDeleteFeedback(item.kind, item.feedback_id)}
                                  >
                                    <Trash2 size={13} /> Xóa
                                  </button>
                                </>}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{feedbacks?.items.length ?? 0}</strong>
                {feedbacks?.summary.avg_rating != null && (
                  <> · Điểm TB: <strong>{feedbacks.summary.avg_rating}/5</strong></>
                )}
              </div>
            </>
          )}

          {/* ===================== REQUESTS ===================== */}
          {tab === 'requests' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả yêu cầu'],
                  ['nutrition', 'Dinh dưỡng'],
                  ['workout', 'Tập luyện'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${reqSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setReqSubtab(key);
                      void loadRequests({ domain: key === 'all' ? '' : key });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  <select
                    className="admin-control"
                    value={reqStatus}
                    onChange={(e) => setReqStatus(e.target.value)}
                  >
                    <option value="">-- Chọn trạng thái --</option>
                    <option value="passed">passed</option>
                    <option value="out_of_scope">out_of_scope</option>
                    <option value="infeasible">infeasible</option>
                    <option value="error">error</option>
                  </select>
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Email, mã yêu cầu, model..."
                    value={reqSearch}
                    onChange={(e) => setReqSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadRequests()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadRequests()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadRequests()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                </div>
              </div>

              {requestsError && <div className="admin-empty-box" role="alert">{requestsError}</div>}
              {requestsLoading && requests.length === 0 ? (
                <div className="admin-empty-box" role="status">Đang tải nhật ký yêu cầu…</div>
              ) : requests.length === 0 ? (
                !requestsError && <div className="admin-empty-box">Chưa có yêu cầu đề xuất nào khớp bộ lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>Request ID</th>
                        <th>Tài khoản</th>
                        <th>Lĩnh vực</th>
                        <th>Trạng thái</th>
                        <th>Model</th>
                        <th>Thời gian</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((r) => (
                        <Fragment key={r.request_id}>
                          <tr>
                            <td><code>{r.request_id.slice(0, 12)}…</code></td>
                            <td>{r.account_email}</td>
                            <td>{r.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</td>
                            <td>
                              <span className={`status-pill ${r.execution_status === 'passed' ? 'active' : 'stopped'}`}>
                                {r.execution_status}
                              </span>
                            </td>
                            <td><code>{r.model_version}</code></td>
                            <td><span className="table-sub">{fmtDate(r.created_at)}</span></td>
                            <td>
                              <div className="admin-row-actions">
                                <button
                                  type="button"
                                  className="admin-icon-action"
                                  onClick={() =>
                                    setExpandedReq(expandedReq === r.request_id ? null : r.request_id)
                                  }
                                >
                                  <Eye size={13} /> {expandedReq === r.request_id ? 'Ẩn' : 'JSON'}
                                </button>
                                <button
                                  type="button"
                                  className="admin-icon-action danger"
                                  onClick={() => void handleDeleteRequest(r.request_id)}
                                >
                                  <Trash2 size={13} /> Xóa
                                </button>
                              </div>
                            </td>
                          </tr>
                          {expandedReq === r.request_id && (
                            <tr>
                              <td colSpan={7}>
                                {r.domain === 'nutrition' ? (
                                  <NutritionRequestSnapshot requestId={r.request_id} />
                                ) : (
                                  <pre className="json-snapshot-pre">
                                    {typeof r.input_snapshot === 'string'
                                      ? r.input_snapshot
                                      : JSON.stringify(r.input_snapshot, null, 2)}
                                  </pre>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{requests.length}</strong>
              </div>
            </>
          )}

          {/* ===================== ACCOUNTS (CRUD) ===================== */}
          {tab === 'accounts' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['all', 'Tất cả tài khoản'],
                  ['user', 'Người dùng'],
                  ['admin', 'Quản trị viên'],
                  ['locked', 'Đã khóa'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${accSubtab === key ? 'active' : ''}`}
                    onClick={() => {
                      setAccSubtab(key);
                      const nextRole = key === 'user' || key === 'admin' ? key : '';
                      const nextLocked = key === 'locked' ? 'true' : '';
                      setAccRole(nextRole);
                      setAccLocked(nextLocked);
                      void loadAccounts({ role: nextRole, locked: nextLocked });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="admin-filterbar">
                <div className="admin-filterbar-left">
                  <input
                    type="search"
                    className="admin-control admin-search-input"
                    placeholder="Tìm họ tên hoặc email..."
                    value={accSearch}
                    onChange={(e) => setAccSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void loadAccounts()}
                  />
                  <button type="button" className="admin-btn-primary" onClick={() => void loadAccounts()}>
                    <Search size={14} /> Tìm kiếm
                  </button>
                </div>
                <div className="admin-filterbar-right">
                  <button type="button" className="admin-btn-outline" onClick={() => void loadAccounts()}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> Tải lại
                  </button>
                  <button
                    type="button"
                    className="admin-btn-soft"
                    onClick={() =>
                      exportRowsToCsv(
                        'danh-sach-tai-khoan.csv',
                        ['ID', 'Họ tên', 'Email', 'Vai trò', 'Xác minh email', 'Trạng thái'],
                        accounts.map((a) => [
                          a.account_id,
                          a.display_name,
                          a.email,
                          a.role === 'admin' ? 'Quản trị viên' : 'Người dùng',
                          a.email_verified_at ? 'Đã xác minh' : 'Chưa xác minh',
                          a.locked_at ? 'Đã khóa' : 'Hoạt động',
                        ]),
                      )
                    }
                  >
                    <Download size={14} /> Xuất CSV
                  </button>
                  <button type="button" className="admin-btn-primary" onClick={openCreateAccount}>
                    <Plus size={15} /> Thêm tài khoản
                  </button>
                </div>
              </div>

              {accounts.length === 0 ? (
                <div className="admin-empty-box">Không tìm thấy tài khoản nào phù hợp với điều kiện lọc.</div>
              ) : (
                <div className="admin-table-box">
                  <table className="admin-data-table">
                    <thead>
                      <tr>
                        <th>Người dùng</th>
                        <th>Vai trò</th>
                        <th>Hoạt động</th>
                        <th>Trạng thái</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accounts.map((acc) => {
                        const locked = Boolean(acc.locked_at);
                        const isSelf = String(acc.account_id) === authSession.user.id;
                        return (
                          <tr key={acc.account_id}>
                            <td>
                              <b>{acc.display_name}</b>
                              <div className="table-sub">{acc.email}</div>
                            </td>
                            <td>
                              <span className={`status-pill ${acc.role === 'admin' ? 'preview' : 'replaced'}`}>
                                {acc.role === 'admin' ? 'Quản trị viên' : 'Người dùng'}
                              </span>
                            </td>
                            <td>
                              <div className="table-sub">
                                {acc.plans_count ?? 0} kế hoạch · {acc.requests_count ?? 0} yêu cầu
                              </div>
                              <div className="table-sub">
                                {acc.email_verified_at ? 'Đã xác minh email' : 'Chưa xác minh'}
                              </div>
                            </td>
                            <td>
                              <span className={`status-pill ${locked ? 'stopped' : 'active'}`}>
                                {locked ? 'Đã khóa' : 'Hoạt động'}
                              </span>
                              {locked && acc.lock_reason && <div className="table-sub">{acc.lock_reason}</div>}
                            </td>
                            <td>
                              <div className="admin-row-actions">
                                <button
                                  type="button"
                                  className="admin-icon-action"
                                  onClick={() => openEditAccount(acc)}
                                >
                                  <Pencil size={13} /> Sửa
                                </button>
                                {!acc.email_verified_at && (
                                  <button
                                    type="button"
                                    className="admin-icon-action"
                                    onClick={() => void handleVerifyEmail(acc)}
                                  >
                                    <UserCheck size={13} /> Xác minh
                                  </button>
                                )}
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      className="admin-icon-action"
                                      onClick={() => void handleToggleLock(acc)}
                                    >
                                      {locked ? (
                                        <>
                                          <Unlock size={13} /> Mở
                                        </>
                                      ) : (
                                        <>
                                          <Lock size={13} /> Khóa
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-icon-action danger"
                                      onClick={() => void handleDeleteAccount(acc)}
                                    >
                                      <Trash2 size={13} /> Xóa
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="admin-record-count">
                Tổng số bản ghi: <strong>{accounts.length}</strong>
              </div>
            </>
          )}

          {/* ===================== AI & MODELS ===================== */}
          {tab === 'ai' && (
            <>
              <div className="admin-subtabs" role="tablist">
                {([
                  ['workout', 'Workout AI V3 & 3 Tiêu chí'],
                  ['nutrition', 'AI Dinh dưỡng R10'],
                  ['modules', '4 Mô-đun bổ trợ'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    className={`admin-subtab ${aiSubtab === key ? 'active' : ''}`}
                    onClick={() => setAiSubtab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {aiSubtab === 'nutrition' && <AdminNutritionAi />}

              {aiSubtab === 'workout' && (
                <div className="stack-col">
                  {aiError ? (
                    <div className="admin-empty-box">{aiError}</div>
                  ) : !aiStatus ? (
                    <div className="admin-empty-box">Đang tải trạng thái Workout AI V3…</div>
                  ) : (
                    <>
                      <section className="admin-flat-card">
                        <div className="panel-head">
                          <div>
                            <h2>
                              {aiStatus.active_model.model_version} ({aiStatus.active_model.feature_count} đặc trưng)
                            </h2>
                            <p className="muted-line">Thư mục model: <code>{aiStatus.active_model.model_dir}</code></p>
                          </div>
                          <div className="admin-filterbar-right">
                            <button
                              type="button"
                              className="admin-btn-outline"
                              disabled={retrainBusy}
                              onClick={() => void handleReloadCatalog()}
                            >
                              <RefreshCw size={14} /> Nạp lại Catalog
                            </button>
                            <button
                              type="button"
                              className="admin-btn-outline"
                              disabled={retrainBusy}
                              onClick={() => void handleRollback()}
                            >
                              <RotateCcw size={14} /> Về v3.0 gốc
                            </button>
                          </div>
                        </div>
                        <div className="mk-ai-grid">
                          <div className="mk-ai-stat">
                            <small>Kho bài tập</small>
                            <strong>{aiStatus.active_model.catalog_size} bài (Zero-shot OK)</strong>
                          </div>
                          <div className="mk-ai-stat">
                            <small>Học phản hồi &amp; Time-Decay</small>
                            <strong>
                              {aiStatus.active_model.uses_feedback_history ? 'Bật' : 'Tắt'} · λ ={' '}
                              {aiStatus.active_model.default_decay_rate}
                            </strong>
                          </div>
                          <div className="mk-ai-stat">
                            <small>Phản hồi thật MySQL (đồng ý chia sẻ)</small>
                            <strong>
                              {aiStatus.operational_feedback.consented_eligible_rows} /{' '}
                              {aiStatus.operational_feedback.total_workout_feedback_rows} lượt
                            </strong>
                          </div>
                        </div>
                      </section>

                      <section className="admin-flat-card">
                        <h2>Huấn luyện lại model từ phản hồi vận hành (Fine-tune / Retrain)</h2>
                        <p className="muted-line">
                          Tự kích hoạt khi có ít nhất 5 người dùng đủ điều kiện, NDCG@5 cold-start đạt từ 0,88
                          và cả điểm cold-start lẫn điểm trên nhóm đánh giá đều không giảm so với model đang chạy.
                        </p>
                        <div className="mk-retrain-controls">
                          <label>
                            Time-Decay lịch sử (λ)
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              max="5"
                              value={decayRate}
                              onChange={(e) => setDecayRate(Number(e.target.value))}
                            />
                          </label>
                          <label>
                            Sample-Decay theo thời gian
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              max="5"
                              value={sampleDecay}
                              onChange={(e) => setSampleDecay(Number(e.target.value))}
                            />
                          </label>
                          <label className="checkbox-row">
                            <input
                              type="checkbox"
                              checked={autoActivate}
                              onChange={(e) => setAutoActivate(e.target.checked)}
                            />
                            Tự kích hoạt nếu đạt chuẩn
                          </label>
                          <button
                            type="button"
                            className="admin-btn-primary"
                            disabled={retrainBusy}
                            onClick={() => void handleRetrain()}
                          >
                            <Sparkles size={15} />
                            {retrainBusy ? 'Đang huấn luyện…' : 'Huấn luyện lại model V3'}
                          </button>
                        </div>
                        {retrainNotice && <p role="status" className="mk-saved">{retrainNotice}</p>}
                        {lastRetrain?.status === 'retrained' && lastRetrain.metrics && (
                          <div className="mk-v3-banner">
                            <strong>
                              Kết quả: {lastRetrain.candidate_model_version} (
                              {retrainStatus(lastRetrain, aiStatus.active_model.model_version)})
                            </strong>
                            {retrainDetails(lastRetrain) && <small>{retrainDetails(lastRetrain)}</small>}
                            <small>
                              NDCG@5 phản hồi: {lastRetrain.metrics.operational_before_ai_ndcg5} →{' '}
                              <b>{lastRetrain.metrics.operational_after_ai_ndcg5}</b> · Cold-start:{' '}
                              {lastRetrain.metrics.cold_start_before_ndcg5} →{' '}
                              <b>{lastRetrain.metrics.cold_start_after_ndcg5}</b>
                            </small>
                          </div>
                        )}
                        {liveHistory.length > 0 && (
                          <div className="admin-table-box" style={{ marginTop: 12 }}>
                            <table className="admin-data-table">
                              <thead>
                                <tr>
                                  <th>Phiên bản</th>
                                  <th>Dữ liệu MySQL</th>
                                  <th>Rule NDCG@5</th>
                                  <th>AI trước</th>
                                  <th>AI sau</th>
                                  <th>Cold-start</th>
                                  <th>Trạng thái</th>
                                </tr>
                              </thead>
                              <tbody>
                                {liveHistory.slice(0, 5).map((run) => (
                                  <tr key={run.candidate_model_version}>
                                    <td><code>{run.candidate_model_version}</code></td>
                                    <td>
                                      {run.operational_data?.used_training_rows} dòng
                                      {!!run.operational_data?.held_out_users && (
                                        <div>{run.operational_data.held_out_users} người dùng để đánh giá riêng</div>
                                      )}
                                    </td>
                                    <td>{run.metrics?.operational_rule_ndcg5}</td>
                                    <td>{run.metrics?.operational_before_ai_ndcg5}</td>
                                    <td><b>{run.metrics?.operational_after_ai_ndcg5}</b></td>
                                    <td>{run.metrics?.cold_start_before_ndcg5} → {run.metrics?.cold_start_after_ndcg5}</td>
                                    <td>
                                      {retrainStatus(run, aiStatus.active_model.model_version)}
                                      {retrainDetails(run) && <div className="muted-line">{retrainDetails(run)}</div>}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </section>

                      <div className="two-col-grid">
                        {offline && (
                          <section className="admin-flat-card">
                            <h2>Tiêu chí 1 · So sánh ngoại tuyến ({offline.test_queries} truy vấn)</h2>
                            <div className="admin-table-box" style={{ marginTop: 10 }}>
                              <table className="admin-data-table">
                                <thead>
                                  <tr>
                                    <th>Phương pháp</th>
                                    <th>NDCG@5</th>
                                    <th>NDCG@10</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {Object.entries(offline.metrics).map(([name, m]) => (
                                    <tr key={name}>
                                      <td><b>{name}</b></td>
                                      <td>{m['ndcg@5'].toFixed(4)}</td>
                                      <td>{m['ndcg@10'].toFixed(4)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {qa && (
                              <p className="muted-line" style={{ marginTop: 8 }}>
                                QA {qa.profile_count} hồ sơ: {qa.status_counts.assembled}/{qa.profile_count} ghép đủ,{' '}
                                {Object.keys(qa.violation_counts || {}).length} vi phạm.
                              </p>
                            )}
                          </section>
                        )}

                        {drift && (
                          <section className="admin-flat-card">
                            <h2>Tiêu chí 2 · 4 kịch bản biến động (Drift)</h2>
                            <div className="admin-table-box" style={{ marginTop: 10 }}>
                              <table className="admin-data-table">
                                <thead>
                                  <tr>
                                    <th>Kịch bản</th>
                                    <th>Rule</th>
                                    <th>AI V3</th>
                                    <th>Vi phạm</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  <tr>
                                    <td>1. Gym → Home</td>
                                    <td>{drift.scenario_1_environment_drift.post_drift_home['rule_ndcg@5']}</td>
                                    <td><b>{drift.scenario_1_environment_drift.post_drift_home['ai_v3_ndcg@5']}</b></td>
                                    <td>{drift.scenario_1_environment_drift.post_drift_home.equipment_violations}</td>
                                  </tr>
                                  <tr>
                                    <td>2A. Đổi BMI &amp; mục tiêu</td>
                                    <td>{drift.scenario_2_body_state_and_injury_drift.bmi_and_goal_shift.post_healthy_bmi_muscle_gain['rule_ndcg@5']}</td>
                                    <td><b>{drift.scenario_2_body_state_and_injury_drift.bmi_and_goal_shift.post_healthy_bmi_muscle_gain['ai_v3_ndcg@5']}</b></td>
                                    <td>0</td>
                                  </tr>
                                  <tr>
                                    <td>2B. Chấn thương gối / lưng</td>
                                    <td>
                                      {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee['rule_ndcg@5']} /{' '}
                                      {drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back['rule_ndcg@5']}
                                    </td>
                                    <td>
                                      <b>
                                        {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee['ai_v3_ndcg@5']} /{' '}
                                        {drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back['ai_v3_ndcg@5']}
                                      </b>
                                    </td>
                                    <td>
                                      {drift.scenario_2_body_state_and_injury_drift.sudden_injury.knee.contraindicated_part_violations +
                                        drift.scenario_2_body_state_and_injury_drift.sudden_injury.lower_back.contraindicated_part_violations}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td>3. Concept Drift</td>
                                    <td>
                                      {(
                                        drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_final'] -
                                        drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_vs_rule_final_ndcg@5']
                                      ).toFixed(4)}
                                    </td>
                                    <td>
                                      <b>
                                        {drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_shock']} →{' '}
                                        {drift.scenario_3_concept_drift_time_decay.recovery_summary['time_decay_ndcg@5_final']}
                                      </b>
                                    </td>
                                    <td>0</td>
                                  </tr>
                                  <tr>
                                    <td>4. Catalog Drift (+{drift.scenario_4_catalog_drift_zero_shot.new_unseen_exercises_added} bài)</td>
                                    <td>{drift.scenario_4_catalog_drift_zero_shot['rule_ndcg@5']}</td>
                                    <td><b>{drift.scenario_4_catalog_drift_zero_shot['ai_v3_zero_shot_ndcg@5']}</b></td>
                                    <td>{drift.scenario_4_catalog_drift_zero_shot.zero_shot_errors}</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </section>
                        )}
                      </div>

                      {fb && (
                        <section className="admin-flat-card">
                          <h2>Tiêu chí 3 · Tiến trình học phản hồi ({fb.rounds} chu kỳ)</h2>
                          <div className="admin-table-box" style={{ marginTop: 10 }}>
                            <table className="admin-data-table">
                              <thead>
                                <tr>
                                  <th>Vòng</th>
                                  <th>Rule NDCG@5</th>
                                  <th>Static AI</th>
                                  <th>Feedback V3</th>
                                  <th>Hoàn thành</th>
                                  <th>Hài lòng TB</th>
                                  <th>Lặp bài</th>
                                </tr>
                              </thead>
                              <tbody>
                                {fb.round_progression.map((r) => (
                                  <tr key={r.round}>
                                    <td>Vòng {r.round}</td>
                                    <td>{r.rule_based['ndcg@5']}</td>
                                    <td>{r.static_cold_start_ai['ndcg@5']}</td>
                                    <td><b>{r.feedback_loop_ai['ndcg@5']}</b></td>
                                    <td>{(r.feedback_loop_ai.completion_rate * 100).toFixed(1)}%</td>
                                    <td>{r.feedback_loop_ai.mean_satisfaction} / 5</td>
                                    <td>{(r.feedback_loop_ai.back_to_back_repeat_rate * 100).toFixed(1)}%</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </div>
              )}

              {aiSubtab === 'modules' && (
                <section className="admin-flat-card">
                  <h2>4 mô-đun học máy bổ trợ (Backend)</h2>
                  {health ? (
                    <div className="snapshot-totals-strip" style={{ marginTop: 10 }}>
                      <span>API: <b>{health.status}</b></span>
                      <span>Engine: <b>{health.intelligence_engine}</b></span>
                      <span>Nutrition mode: <code>{health.nutrition_ai_mode}</code></span>
                      <span>Workout mode: <code>{health.workout_ai_mode}</code></span>
                    </div>
                  ) : (
                    <p className="muted-line">Chưa kết nối được API `/api/health`.</p>
                  )}
                  {mlStatus && (
                    <div className="admin-ml-grid" style={{ marginTop: 12 }}>
                      {mlStatus.modules.map((mod) => (
                        <article key={mod.name} className="admin-ml-card">
                          <div className="admin-ml-top">
                            <b>{mod.name}</b>
                            <span className="status-pill active">{mod.status}</span>
                          </div>
                          <small>Version: <code>{mod.model_version || mod.version}</code></small>
                          {mod.pipeline && <small>Pipeline: {mod.pipeline}</small>}
                          {mod.checksum && (
                            <small>Artifact: <code>{mod.artifact}</code> ({mod.checksum})</small>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          {/* ===================== PROFILE ===================== */}
          {tab === 'profile' && (
            <section className="admin-flat-card" style={{ maxWidth: 620 }}>
              <h2>Thông tin tài khoản quản trị đang đăng nhập</h2>
              <p className="muted-line">Cập nhật tên hiển thị hoặc đổi mật khẩu quản trị.</p>
              <form className="admin-form-grid" style={{ marginTop: 16 }} onSubmit={submitAdminProfile}>
                <label className="admin-form-field full">
                  Email quản trị
                  <input type="email" value={authSession.user.email} disabled />
                </label>
                <label className="admin-form-field full">
                  Họ và tên hiển thị
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={profileForm.display_name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, display_name: e.target.value }))}
                  />
                </label>
                <label className="admin-form-field full">
                  Mật khẩu mới (để trống nếu không đổi)
                  <input
                    type="password"
                    minLength={8}
                    placeholder="Tối thiểu 8 ký tự"
                    value={profileForm.new_password}
                    onChange={(e) => setProfileForm((p) => ({ ...p, new_password: e.target.value }))}
                  />
                </label>
                <div className="admin-form-field full" style={{ display: 'flex', gap: 8, flexDirection: 'row' }}>
                  <button type="submit" className="admin-btn-primary" disabled={saving}>
                    {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
                  </button>
                  <button type="button" className="admin-btn-outline" onClick={handleLogout}>
                    <LogOut size={14} /> Đăng xuất
                  </button>
                </div>
              </form>
            </section>
          )}
        </main>
      </div>

      {/* ===================== MODALS ===================== */}

      {/* ACCOUNT ADD/EDIT MODAL */}
      {accModal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>{accModal.mode === 'create' ? 'Thêm tài khoản mới' : `Chỉnh sửa tài khoản #${accModal.row?.account_id}`}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setAccModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitAccount}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  <label className="admin-form-field full">
                    Họ và tên
                    <input
                      required
                      minLength={2}
                      maxLength={100}
                      value={accForm.display_name}
                      onChange={(e) => setAccForm((f) => ({ ...f, display_name: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field full">
                    Email
                    <input
                      type="email"
                      required
                      value={accForm.email}
                      onChange={(e) => setAccForm((f) => ({ ...f, email: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field">
                    Vai trò
                    <select
                      value={accForm.role}
                      onChange={(e) => setAccForm((f) => ({ ...f, role: e.target.value as 'user' | 'admin' }))}
                    >
                      <option value="user">Người dùng</option>
                      <option value="admin">Quản trị viên</option>
                    </select>
                  </label>
                  <label className="admin-form-field">
                    {accModal.mode === 'create' ? 'Mật khẩu (≥ 8 ký tự)' : 'Mật khẩu mới (tùy chọn)'}
                    <input
                      type="password"
                      required={accModal.mode === 'create'}
                      minLength={8}
                      value={accForm.password}
                      onChange={(e) => setAccForm((f) => ({ ...f, password: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field full" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={accForm.email_verified}
                      onChange={(e) => setAccForm((f) => ({ ...f, email_verified: e.target.checked }))}
                    />
                    Đã xác minh email
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setAccModal(null)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : accModal.mode === 'create' ? 'Tạo tài khoản' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GOAL ADD/EDIT MODAL */}
      {goalModal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>{goalModal.mode === 'create' ? 'Thêm mục tiêu người dùng' : `Chỉnh sửa mục tiêu #${goalModal.row?.goal_id}`}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setGoalModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitGoal}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  {goalModal.mode === 'create' && (
                    <label className="admin-form-field full">
                      Người dùng
                      <select
                        required
                        value={goalForm.account_id}
                        onChange={(e) => setGoalForm((f) => ({ ...f, account_id: e.target.value }))}
                      >
                        {accounts.map((a) => (
                          <option key={a.account_id} value={a.account_id}>
                            {a.display_name} ({a.email})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="admin-form-field">
                    Lĩnh vực
                    <select
                      value={goalForm.domain}
                      onChange={(e) => {
                        const d = e.target.value as 'nutrition' | 'workout';
                        setGoalForm((f) => ({ ...f, domain: d, goal_type: d === 'nutrition' ? 'lose' : 'hypertrophy' }));
                      }}
                    >
                      <option value="nutrition">Dinh dưỡng</option>
                      <option value="workout">Tập luyện</option>
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Loại mục tiêu
                    <select
                      value={goalForm.goal_type}
                      onChange={(e) => setGoalForm((f) => ({ ...f, goal_type: e.target.value }))}
                    >
                      {goalForm.domain === 'nutrition' ? (
                        <>
                          <option value="lose">Giảm cân</option>
                          <option value="maintain">Giữ cân</option>
                          <option value="gain">Tăng cân</option>
                        </>
                      ) : (
                        <>
                          <option value="hypertrophy">Tăng cơ</option>
                          <option value="strength">Tăng sức mạnh</option>
                          <option value="fat_loss">Giảm mỡ</option>
                          <option value="general_fitness">Thể lực chung</option>
                          <option value="endurance">Sức bền</option>
                        </>
                      )}
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Cân ban đầu (kg)
                    <input
                      type="number"
                      step="0.1"
                      min="25"
                      max="300"
                      value={goalForm.starting_weight_kg}
                      onChange={(e) => setGoalForm((f) => ({ ...f, starting_weight_kg: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field">
                    Cân mục tiêu (kg)
                    <input
                      type="number"
                      step="0.1"
                      min="25"
                      max="300"
                      value={goalForm.target_weight_kg}
                      onChange={(e) => setGoalForm((f) => ({ ...f, target_weight_kg: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field">
                    Trạng thái
                    <select
                      value={goalForm.status}
                      onChange={(e) =>
                        setGoalForm((f) => ({ ...f, status: e.target.value as 'active' | 'completed' | 'stopped' }))
                      }
                    >
                      <option value="active">Đang theo dõi</option>
                      <option value="completed">Hoàn thành</option>
                      <option value="stopped">Đã dừng</option>
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Ngày mục tiêu
                    <input
                      type="date"
                      value={goalForm.target_date}
                      onChange={(e) => setGoalForm((f) => ({ ...f, target_date: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field full">
                    Ghi chú
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={goalForm.note}
                      onChange={(e) => setGoalForm((f) => ({ ...f, note: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setGoalModal(null)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : goalModal.mode === 'create' ? 'Thêm mục tiêu' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MEASUREMENT ADD/EDIT MODAL */}
      {measModal && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>{measModal.mode === 'create' ? 'Thêm bản đo cơ thể' : `Chỉnh sửa bản đo #${measModal.row?.measurement_id}`}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setMeasModal(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitMeasurement}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  {measModal.mode === 'create' && (
                    <label className="admin-form-field full">
                      Người dùng
                      <select
                        required
                        value={measForm.account_id}
                        onChange={(e) => setMeasForm((f) => ({ ...f, account_id: e.target.value }))}
                      >
                        {accounts.map((a) => (
                          <option key={a.account_id} value={a.account_id}>
                            {a.display_name} ({a.email})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="admin-form-field">
                    Cân nặng (kg)
                    <input
                      type="number"
                      step="0.1"
                      min="25"
                      max="300"
                      value={measForm.weight_kg}
                      onChange={(e) => setMeasForm((f) => ({ ...f, weight_kg: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field">
                    Chiều cao (cm)
                    <input
                      type="number"
                      step="0.1"
                      min="100"
                      max="230"
                      value={measForm.height_cm}
                      onChange={(e) => setMeasForm((f) => ({ ...f, height_cm: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field full">
                    Thời điểm đo
                    <input
                      type="datetime-local"
                      value={measForm.measured_at}
                      onChange={(e) => setMeasForm((f) => ({ ...f, measured_at: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field full" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={measForm.measurements_confirmed}
                      onChange={(e) => setMeasForm((f) => ({ ...f, measurements_confirmed: e.target.checked }))}
                    />
                    Đã xác nhận chỉ số chính xác
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setMeasModal(null)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : measModal.mode === 'create' ? 'Thêm bản đo' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PLAN DETAIL MODAL */}
      {planDetail && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card wide">
            <div className="admin-modal-head">
              <h3>
                Chi tiết kế hoạch #{planDetail.plan_id} · {planDetail.account_name}
              </h3>
              <button type="button" className="admin-icon-btn" onClick={() => setPlanDetail(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <div className="snapshot-totals-strip">
                <span>Email: <b>{planDetail.account_email}</b></span>
                <span>Lĩnh vực: <b>{planDetail.domain === 'nutrition' ? 'Dinh dưỡng' : 'Tập luyện'}</b></span>
                <span>Chu kỳ: <b>{fmtShortDate(planDetail.period_start)}</b></span>
                <span>Trạng thái: <b>{PLAN_STATUS_LABEL[planDetail.status]?.label || planDetail.status}</b></span>
              </div>
              {planDetail.domain === 'nutrition' && (
                <div className="saved-meals-accordion">
                  {(planDetail.meals || []).map((m) => (
                    <details key={m.planned_meal_id} open>
                      <summary><b>{m.meal_name}</b> ({m.meal_role})</summary>
                      <ul>
                        {(m.items || []).map((it, idx) => (
                          <li key={idx}>
                            {it.food_name} — {Number(it.quantity_g).toFixed(0)} g
                            {it.energy_kcal != null ? ` (${Math.round(Number(it.energy_kcal))} kcal)` : ''}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              )}
              {planDetail.domain === 'workout' && (
                <div className="saved-meals-accordion">
                  {(planDetail.sessions || []).map((s) => (
                    <details key={s.planned_session_id} open>
                      <summary>
                        <b>{s.session_name}</b> — {fmtShortDate(s.scheduled_date)}
                        {s.estimated_duration_minutes ? ` (~${s.estimated_duration_minutes} phút)` : ''}
                      </summary>
                      <ul>
                        {(s.exercises || []).map((ex, idx) => (
                          <li key={idx}>
                            {ex.exercise_name} — {ex.sets} hiệp ×{' '}
                            {ex.prescription_type === 'duration'
                              ? `${ex.duration_seconds}s`
                              : `${ex.reps_min}–${ex.reps_max} lần`}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              )}
            </div>
            <div className="admin-modal-foot">
              <button type="button" className="admin-btn-outline" onClick={() => setPlanDetail(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAN EDIT MODAL */}
      {planEdit && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>Chỉnh sửa kế hoạch #{planEdit.plan_id}</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setPlanEdit(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitPlanEdit}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  <label className="admin-form-field full">
                    Trạng thái
                    <select
                      value={planForm.status}
                      onChange={(e) =>
                        setPlanForm((f) => ({
                          ...f,
                          status: e.target.value as 'preview' | 'applied' | 'stopped' | 'replaced',
                        }))
                      }
                    >
                      <option value="applied">Đang áp dụng</option>
                      <option value="preview">Xem trước</option>
                      <option value="replaced">Đã thay thế</option>
                      <option value="stopped">Đã dừng</option>
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Từ ngày
                    <input
                      type="date"
                      value={planForm.period_start}
                      onChange={(e) => setPlanForm((f) => ({ ...f, period_start: e.target.value }))}
                    />
                  </label>
                  <label className="admin-form-field">
                    Đến ngày
                    <input
                      type="date"
                      value={planForm.period_end}
                      onChange={(e) => setPlanForm((f) => ({ ...f, period_end: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setPlanEdit(null)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FEEDBACK CREATE MODAL */}
      {fbCreateOpen && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>Thêm phản hồi kế hoạch</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setFbCreateOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitCreateFeedback}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  <label className="admin-form-field full">
                    Người dùng
                    <select
                      required
                      value={fbCreateForm.account_id}
                      onChange={(e) => setFbCreateForm((f) => ({ ...f, account_id: e.target.value }))}
                    >
                      {accounts.map((a) => (
                        <option key={a.account_id} value={a.account_id}>
                          {a.display_name} ({a.email})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Kế hoạch
                    <select
                      required
                      value={fbCreateForm.plan_id}
                      onChange={(e) => setFbCreateForm((f) => ({ ...f, plan_id: e.target.value }))}
                    >
                      {plans.map((p) => (
                        <option key={p.plan_id} value={p.plan_id}>
                          #{p.plan_id} · {p.domain === 'nutrition' ? 'DD' : 'TL'} · {p.account_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-form-field">
                    Điểm đánh giá (1–5)
                    <select
                      value={fbCreateForm.rating}
                      onChange={(e) => setFbCreateForm((f) => ({ ...f, rating: Number(e.target.value) }))}
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} sao</option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-form-field full">
                    Nội dung nhận xét
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={fbCreateForm.comment}
                      onChange={(e) => setFbCreateForm((f) => ({ ...f, comment: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setFbCreateOpen(false)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : 'Lưu phản hồi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FEEDBACK EDIT MODAL */}
      {fbEdit && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <div className="admin-modal-head">
              <h3>Chỉnh sửa phản hồi ({KIND_LABEL[fbEdit.kind] || fbEdit.kind} #{fbEdit.feedback_id})</h3>
              <button type="button" className="admin-icon-btn" onClick={() => setFbEdit(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitEditFeedback}>
              <div className="admin-modal-body">
                <div className="admin-form-grid">
                  <label className="admin-form-field">
                    Điểm đánh giá (1–5)
                    <select
                      value={fbEditForm.rating}
                      onChange={(e) => setFbEditForm((f) => ({ ...f, rating: Number(e.target.value) }))}
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} sao</option>
                      ))}
                    </select>
                  </label>
                  {fbEdit.kind === 'exercise' && (
                    <label className="admin-form-field">
                      Kết quả tập
                      <select
                        value={fbEditForm.outcome}
                        onChange={(e) => setFbEditForm((f) => ({ ...f, outcome: e.target.value }))}
                      >
                        <option value="">Giữ nguyên</option>
                        <option value="completed">completed</option>
                        <option value="partial">partial</option>
                        <option value="skipped">skipped</option>
                      </select>
                    </label>
                  )}
                  {fbEdit.kind === 'meal' && (
                    <label className="admin-form-field">
                      Khẩu phần
                      <select
                        value={fbEditForm.outcome}
                        onChange={(e) => setFbEditForm((f) => ({ ...f, outcome: e.target.value }))}
                      >
                        <option value="">Giữ nguyên</option>
                        <option value="small">small</option>
                        <option value="enough">enough</option>
                        <option value="large">large</option>
                      </select>
                    </label>
                  )}
                  <label className="admin-form-field full">
                    Nội dung nhận xét
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={fbEditForm.comment}
                      onChange={(e) => setFbEditForm((f) => ({ ...f, comment: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="admin-modal-foot">
                <button type="button" className="admin-btn-outline" onClick={() => setFbEdit(null)}>
                  Hủy
                </button>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  {saving ? 'Đang lưu…' : 'Cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
