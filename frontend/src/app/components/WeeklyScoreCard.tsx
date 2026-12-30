import { Link } from 'react-router';
import { ArrowRight, Flame, Sparkles } from 'lucide-react';
import type { WeeklyReadinessResult } from '../../data/weeklyReadiness';

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function WeeklyScoreCard({ data }: { data: WeeklyReadinessResult }) {
  const dashOffset =
    RING_CIRCUMFERENCE - (Math.max(0, Math.min(100, data.totalScore ?? 0)) / 100) * RING_CIRCUMFERENCE;

  return (
    <section className={`panel-card weekly-readiness-card tone-${data.tone}`}>
      <div className="readiness-layout">
        <div className="readiness-score-col">
          <div className="readiness-ring-wrap" aria-label={data.totalScore == null ? 'Chưa đủ dữ liệu tính điểm tuần' : `Điểm phong độ tuần ${data.totalScore} trên 100`}>
            <svg viewBox="0 0 110 110" className="readiness-ring-svg">
              <circle cx="55" cy="55" r={RING_RADIUS} className="readiness-ring-track" />
              <circle
                cx="55"
                cy="55"
                r={RING_RADIUS}
                className="readiness-ring-fill"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="readiness-ring-center">
              <b>{data.totalScore ?? '—'}</b>
              <small>/ 100</small>
            </div>
          </div>

          <div className="readiness-score-meta">
            <span className="readiness-eyebrow">Điểm Phong Độ Tuần</span>
            <div className="readiness-badges">
              <span className={`readiness-grade tone-${data.tone}`}>{data.gradeLabel}</span>
              <span className={`streak-pill ${data.streakDays > 0 ? 'lit' : ''}`}>
                <Flame size={13} />
                {data.streakDays > 0
                  ? `Chuỗi ${data.streakDays} ngày`
                  : 'Chưa có chuỗi ngày'}
              </span>
            </div>
            <p className="readiness-summary">{data.summaryLine}</p>

            <div className="streak-week-strip" aria-label="Hoạt động 7 ngày gần nhất">
              {data.last7Days.map((day) => (
                <div
                  key={day.date}
                  className={`streak-day ${day.active ? 'active' : ''} ${day.isToday ? 'today' : ''}`}
                  title={`${day.date}: ${
                    day.active
                      ? [day.hasFood && 'đã ghi ăn', day.hasWorkout && 'đã tập']
                          .filter(Boolean)
                          .join(', ')
                      : 'chưa ghi nhận'
                  }`}
                >
                  <span className="streak-dot" />
                  <small>{day.shortLabel}</small>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="readiness-details-col">
          <div className="readiness-breakdown-grid">
            {data.breakdown.map((item) => {
              const pct = item.score != null && item.maxScore > 0 ? Math.round((item.score / item.maxScore) * 100) : 0;
              return (
                <div key={item.key} className="readiness-metric-row">
                  <div className="readiness-metric-top">
                    <span>{item.label}</span>
                    <b>
                      {item.score ?? '—'}/{item.maxScore}
                    </b>
                  </div>
                  <div className="readiness-metric-bar">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <small>{item.detail}</small>
                </div>
              );
            })}
          </div>

          <div className={`today-action-banner tone-${data.todayTopAction.tone}`}>
            <div className="today-action-copy">
              <span className="today-action-label">
                <Sparkles size={13} /> 1 việc cần làm hôm nay
              </span>
              <h3>{data.todayTopAction.title}</h3>
              <p>{data.todayTopAction.message}</p>
            </div>
            <Link to={data.todayTopAction.ctaTo} className="btn-pill btn-forest btn-sm today-action-btn">
              {data.todayTopAction.ctaLabel} <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
