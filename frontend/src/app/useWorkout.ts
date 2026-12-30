import { useCallback, useEffect, useRef, useState } from 'react';
import { getWeek, listWeeks, session, type Week } from '../api/health';
import type { PlannedSession } from '../types';

function program(plan: Week) {
  const sessions: PlannedSession[] = plan.sessions.map((s, i) => ({
    sessionKey: s.session_key,
    scheduledDate: s.scheduled_date.slice(0, 10),
    sessionOrder: i + 1,
    name: s.session_name,
    dayLabel: new Date(s.scheduled_date + 'T12:00:00').toLocaleDateString('vi-VN', {
      weekday: 'short',
      day: 'numeric',
      month: 'numeric',
    }),
    estimatedDurationMinutes: Number(s.estimated_duration_minutes),
    exercises: s.exercises.map((e) => ({
      exerciseKey: String(e.planned_exercise_id),
      sourceExerciseRef: e.source_exercise_ref ?? null,
      name: e.exercise_name,
      sets: e.sets,
      prescriptionType: e.prescription_type,
      repsText: e.prescription_type === 'duration' ? e.duration_seconds + ' giây' : e.reps_min + ' lần',
      restSeconds: e.rest_seconds,
      intensityNote: '',
      weightKg: null,
    })),
  }));
  const avg = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / sessions.length);
  return {
    planId: plan.plan_id,
    periodStart: plan.period_start,
    periodEnd: plan.period_end,
    name: 'Lịch tuần từ ' + plan.period_start.split('-').reverse().join('/'),
    sessions,
    daysPerWeek: sessions.length,
    estimatedMinutes: avg(sessions.map((s) => s.estimatedDurationMinutes)),
    avgExercisesPerSession: avg(sessions.map((s) => s.exercises.length)),
    avgSetsPerSession: avg(sessions.map((s) => s.exercises.reduce((sum, ex) => sum + ex.sets, 0))),
  };
}

export function useWorkout() {
  const [current, setCurrent] = useState<ReturnType<typeof program>>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(() => Boolean(session()));
  const reqIdRef = useRef(0);

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    if (!session()) {
      setCurrent(undefined);
      setError('');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const rows = await listWeeks();
      if (reqIdRef.current !== reqId) return;
      const plan = rows.find((r) => r.status === 'applied');
      if (plan) {
        const week = await getWeek(plan.plan_id);
        if (reqIdRef.current !== reqId) return;
        setCurrent(program(week));
      } else {
        setCurrent(undefined);
      }
    } catch (err) {
      if (reqIdRef.current === reqId) {
        setError(err instanceof Error ? err.message : 'Không tải được lịch tập tuần.');
      }
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      reqIdRef.current += 1;
    };
  }, [reload]);

  return { current, error, loading, reload };
}
