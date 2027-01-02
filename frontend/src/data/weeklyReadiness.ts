import type { Bundle, RemoteFoodLog, RemoteWorkoutLog } from '../api/health';
import { dailyWeights, today as getLocalToday } from '../api/profile';
import type { NutritionPlanData, SmartWarning } from '../types';

export type Completion = {
  done: number; due: number; skipped: number; unlogged: number; partial: number; in_progress: number;
};
type FoodEntry = Pick<RemoteFoodLog, 'eaten_date' | 'result' | 'planned_meal_key'> & {
  items: { energy_kcal: number | null; protein_g: number | null }[];
};
export type WeeklyReport = {
  start: string;
  today: string;
  nutrition: Completion;
  today_meals: Completion;
  today_workout?: Completion;
  protein_days?: string[];
  workout: Completion;
  early_workouts_today?: Record<string, string>;
  streak: number;
  food_logs: FoodEntry[];
  workout_logs: Pick<RemoteWorkoutLog, 'workout_date' | 'result' | 'planned_session_key'>[];
  feedback: {
    count: number; rated: number; average: number | null; topics: [string, number][];
    sentiment?: { positive: number; neutral: number; negative: number };
  };
  persona: { label: string; summary: string; bmi: number } | null;
  notice: string | null;
  prompt: { label: string; href: string } | null;
  warnings: (Pick<SmartWarning, 'id' | 'severity' | 'message' | 'title'> & { action_label: string; action_route: string })[];
};

export type ReadinessBreakdownItem = {
  key: 'meal' | 'protein' | 'workout' | 'trend';
  label: string;
  score: number | null;
  maxScore: number;
  detail: string;
};

export type ReadinessDayDot = {
  date: string;
  shortLabel: string;
  hasFood: boolean;
  hasWorkout: boolean;
  active: boolean;
  isToday: boolean;
};

export type TodayTopAction = {
  title: string;
  message: string;
  ctaLabel: string;
  ctaTo: string;
  tone: 'accent' | 'ok' | 'warn';
};

export type WeeklyReadinessResult = {
  totalScore: number | null;
  gradeLabel: string;
  tone: 'excellent' | 'good' | 'building' | 'reset';
  streakDays: number;
  loggedToday: boolean;
  last7Days: ReadinessDayDot[];
  breakdown: ReadinessBreakdownItem[];
  todayTopAction: TodayTopAction;
  summaryLine: string;
};

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatLocalDate(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

function shiftDate(baseStr: string, deltaDays: number): string {
  const d = parseLocalDate(baseStr);
  d.setDate(d.getDate() + deltaDays);
  return formatLocalDate(d);
}

function diffDays(aStr: string, bStr: string): number {
  const a = parseLocalDate(aStr).getTime();
  const b = parseLocalDate(bStr).getTime();
  return Math.round((b - a) / 86400000);
}

export function computeWeeklyReadiness(input: {
  report: WeeklyReport;
  measurements: Bundle['measurements'];
  nutritionPlan?: NutritionPlanData;
  goalType: 'lose' | 'maintain' | 'gain';
  weightKg?: number | null;
  todayStr?: string;
}): WeeklyReadinessResult {
  const todayStr = input.todayStr || getLocalToday();
  const { report, measurements, nutritionPlan, goalType, weightKg } = input;
  const { food_logs: foodLogs, workout_logs: workoutLogs, nutrition, workout, streak: streakDays } = report;

  const foodByDay = new Map<string, FoodEntry[]>();
  const loggedFoodDates = new Set<string>();
  for (const log of foodLogs) {
    const d = String(log.eaten_date).slice(0, 10);
    if (!d) continue;
    const arr = foodByDay.get(d) || [];
    arr.push(log);
    foodByDay.set(d, arr);
    if (log.result === 'logged') loggedFoodDates.add(d);
  }

  const activeWorkoutDates = new Set<string>();
  for (const log of workoutLogs) {
    const d = String(log.workout_date).slice(0, 10);
    if (d && (log.result === 'completed' || log.result === 'partial')) {
      activeWorkoutDates.add(d);
    }
  }

  // Build last 7 local days (oldest -> today)
  const last7Days: ReadinessDayDot[] = [];
  for (let i = -6; i <= 0; i++) {
    const dStr = shiftDate(todayStr, i);
    const hasFood = loggedFoodDates.has(dStr);
    const hasWorkout = activeWorkoutDates.has(dStr);
    const wd = parseLocalDate(dStr).getDay();
    last7Days.push({
      date: dStr,
      shortLabel: i === 0 ? 'Nay' : WEEKDAY_SHORT[wd],
      hasFood,
      hasWorkout,
      active: hasFood || hasWorkout,
      isToday: i === 0,
    });
  }

  const last7Set = new Set(last7Days.map((d) => d.date));

  const loggedToday = loggedFoodDates.has(todayStr) || activeWorkoutDates.has(todayStr);

  // 1. Meal regularity & adherence (0..30)
  const foodActiveDays7 = last7Days.filter((d) => d.hasFood).length;
  let loggedMeals7 = 0;
  let skippedMeals7 = 0;
  let todayKcal = 0;
  let todayProtein = 0;
  let todayIncomplete = false;
  const dailyProtein: number[] = [];

  for (const dStr of last7Set) {
    const dayLogs = foodByDay.get(dStr) || [];
    const logged = dayLogs.filter((log) => log.result === 'logged');
    loggedMeals7 += logged.length;
    skippedMeals7 += dayLogs.filter((log) => log.result === 'skipped').length;
    if (!logged.length) continue;

    const items = logged.flatMap((log) => log.items || []);
    const missingItems = logged.some((log) => !log.items?.length);
    const missingProtein = missingItems || items.some((it) => it.protein_g == null);
    const missingEnergy = missingItems || items.some((it) => it.energy_kcal == null);
    if (!missingProtein) {
      const protein = items.reduce((sum, it) => sum + Number(it.protein_g), 0);
      if (!report.protein_days || report.protein_days.includes(dStr)) dailyProtein.push(protein);
      if (dStr === todayStr) todayProtein = Math.round(protein * 10) / 10;
    }
    if (dStr === todayStr) {
      todayIncomplete = missingProtein || missingEnergy || report.today_meals.unlogged > 0;
      if (!missingEnergy) todayKcal = Math.round(items.reduce((sum, it) => sum + Number(it.energy_kcal), 0));
    }
  }

  const mealScore = Math.round(nutrition.due
    ? (foodActiveDays7 / 7) * 20 + (nutrition.done / nutrition.due) * 10
    : (foodActiveDays7 / 7) * 30);
  const mealDetail =
    foodActiveDays7 === 0
      ? 'Chưa ghi bữa ăn trong 7 ngày qua'
      : `Ghi đều ${foodActiveDays7}/7 ngày (${loggedMeals7} bữa đã ăn${skippedMeals7 > 0 ? `, ${skippedMeals7} bỏ qua` : ''})`;

  // 2. Protein target consistency (0..25)
  const targetProteinMin =
    nutritionPlan?.targets.proteinMin ?? (weightKg && weightKg >= 25 && weightKg <= 250 ? Math.round(weightKg * 1.4) : null);
  const avgProtein7 = dailyProtein.length
    ? Math.round(dailyProtein.reduce((sum, g) => sum + g, 0) / dailyProtein.length * 10) / 10
    : null;
  const proteinScore = avgProtein7 == null || targetProteinMin == null || targetProteinMin <= 0
    ? null
    : Math.min(25, Math.round(avgProtein7 / targetProteinMin * 25));
  const proteinDetail = targetProteinMin == null ? 'Chưa có số đo hoặc mục tiêu đạm' : avgProtein7 == null
    ? 'Chưa có ngày ghi đủ lượng đạm'
    : `TB ${avgProtein7} / ${targetProteinMin} g đạm trên ${dailyProtein.length} ngày đủ dữ liệu`;

  // Partial sessions keep the activity streak but do not meet a completed-session goal.
  const workoutScore = workout.due ? Math.round((workout.done / workout.due) * 25) : null;
  const workoutDetail = workout.due
    ? `Hoàn thành ${workout.done}/${workout.due} buổi đã đến ngày`
    : 'Chưa có buổi tập theo lịch trong 7 ngày qua';

  const weightPoints = dailyWeights(measurements, todayStr)
    .map((m) => ({ date: m.measuredAt, weight: m.weightKg }));

  let reviewWeight = false;
  let trendScore = 0;
  let trendDetail = 'Chưa có số đo cân nặng gần đây';
  let daysSinceLastMeas = 999;

  if (weightPoints.length > 0) {
    const latestPt = weightPoints[weightPoints.length - 1];
    daysSinceLastMeas = Math.max(0, diffDays(latestPt.date, todayStr));
    const recencyPts = daysSinceLastMeas <= 7 ? 10 : daysSinceLastMeas <= 14 ? 7 : 3;

    if (weightPoints.length === 1) {
      trendScore = Math.min(20, recencyPts + 4);
      trendDetail = `Đo lần gần nhất ${daysSinceLastMeas === 0 ? 'hôm nay' : `${daysSinceLastMeas} ngày trước`} (${latestPt.weight} kg)`;
    } else {
      const prevPt = weightPoints[weightPoints.length - 2];
      const gap = Math.max(1, diffDays(prevPt.date, latestPt.date));
      const delta = Math.round((latestPt.weight - prevPt.weight) * 100) / 100;
      const change = Math.abs(delta);
      const sign = delta > 0 ? '+' : '';
      const observed = `${sign}${delta.toLocaleString('vi-VN')} kg trong ${gap} ngày`;
      // The review rule is a data-entry check, not a diagnosis. Avoid extrapolating short gaps.
      const flagged = report.warnings?.some(w => w.id === 'warn-weight-review' || w.id === 'warn-fast-loss');
      reviewWeight = daysSinceLastMeas <= 7 && (change * 7 > Math.max(7, gap) || !!flagged);
      const perWeek = change * 7 / Math.max(7, gap);
      let points = 4;
      let label: string;
      if (reviewWeight) {
        label = 'Kiểm tra lại số đo và đơn vị';
      } else if (daysSinceLastMeas > 7 || gap > 14) {
        label = 'Cần thêm số đo gần đây';
      } else if (gap < 7) {
        label = 'Chưa đủ một tuần để đánh giá';
      } else if (goalType === 'maintain') {
        points = perWeek <= 0.4 ? 10 : 6;
        label = perWeek <= 0.4 ? 'Gần mức duy trì' : 'Lệch mục tiêu duy trì';
      } else if (perWeek < 0.1) {
        points = 6;
        label = 'Ít thay đổi';
      } else if ((goalType === 'lose' && delta < 0) || (goalType === 'gain' && delta > 0)) {
        points = 10;
        label = 'Cùng chiều mục tiêu';
      } else {
        label = 'Ngược chiều mục tiêu';
      }
      trendScore = recencyPts + points;
      trendDetail = `${observed} · ${label}`;
    }
  }

  const totalScore = reviewWeight || proteinScore == null || workoutScore == null ? null : Math.min(100, mealScore + proteinScore + workoutScore + trendScore);
  let gradeLabel = 'Cần kích hoạt lại';
  let tone: WeeklyReadinessResult['tone'] = 'reset';
  let summaryLine = 'Chỉ cần bắt đầu từ 1 bữa hoặc 1 buổi tập hôm nay để lấy lại đà.';

  if (loggedToday) {
    summaryLine = 'Hôm nay bạn đã ghi nhật ký. Hãy tiếp tục theo dõi vào ngày mai.';
  }

  if (reviewWeight) {
    gradeLabel = 'Cần kiểm tra số đo';
    summaryLine = 'Điểm tổng sẽ hiển thị khi có đủ dữ liệu và số đo phù hợp. Hãy kiểm tra cân nặng mới nhất.';
  } else if (totalScore == null) {
    gradeLabel = 'Chưa đủ dữ liệu';
    summaryLine = workoutScore == null
      ? 'Chưa có buổi tập đến ngày để tính điểm tổng. Bạn vẫn xem được từng chỉ số.'
      : 'Cần có mục tiêu đạm và ít nhất một ngày ghi đủ lượng đạm để tính điểm tổng.';
  } else if (totalScore >= 85) {
    gradeLabel = 'Xuất sắc';
    tone = 'excellent';
    summaryLine = 'Nhịp ăn uống và tập luyện của bạn rất đều đặn và đúng hướng.';
  } else if (totalScore >= 70) {
    gradeLabel = 'Phong độ tốt';
    tone = 'good';
    summaryLine = 'Bạn đang giữ nhịp khá ổn — chỉ còn vài điểm nhỏ nữa là tối ưu.';
  } else if (totalScore >= 50) {
    gradeLabel = 'Đang bắt nhịp';
    tone = 'building';
    summaryLine = 'Nền tảng đã có, hãy duy trì ghi nhật ký đều hơn trong tuần này.';
  }

  // Single most impactful action for today
  const targetKcal = nutritionPlan?.totalKcal
    ? Math.round(nutritionPlan.totalKcal)
    : null;
  const remProteinToday = targetProteinMin == null ? 0 : Math.max(0, Math.round((targetProteinMin - todayProtein) * 10) / 10);
  const remKcalToday = targetKcal != null ? Math.round(targetKcal - todayKcal) : null;
  const remainingWorkouts = workout.due - workout.done;

  let todayTopAction: TodayTopAction;

  if (activeWorkoutDates.has(todayStr) && !loggedFoodDates.has(todayStr)) {
    todayTopAction = {
      title: 'Bổ sung nhật ký ăn uống hôm nay',
      message: 'Buổi tập đã được tính vào chuỗi hôm nay. Ghi thêm bữa ăn để theo dõi dinh dưỡng.',
      ctaLabel: 'Ghi nhật ký ăn uống',
      ctaTo: '/nhat-ky/an-uong',
      tone: 'accent',
    };
  } else if (!nutritionPlan) {
    todayTopAction = {
      title: 'Tạo thực đơn cho hôm nay',
      message: 'Khi có thực đơn đang áp dụng, hệ thống sẽ tự tính ngân sách calo, đạm và danh sách đi chợ mỗi ngày.',
      ctaLabel: 'Đề xuất thực đơn',
      ctaTo: '/de-xuat/dinh-duong',
      tone: 'accent',
    };
  } else if (!loggedToday) {
    todayTopAction = {
      title:
        streakDays > 0
          ? `Ghi 1 bữa hôm nay để giữ chuỗi ${streakDays} ngày`
          : 'Ghi bữa ăn đầu tiên hôm nay để mở chuỗi mới',
      message: 'Chỉ mất vài giây bấm "Đã ăn" theo thực đơn đang áp dụng hoặc tìm nhanh món Việt.',
      ctaLabel: 'Ghi nhật ký ăn uống',
      ctaTo: '/nhat-ky/an-uong',
      tone: streakDays > 0 ? 'warn' : 'accent',
    };
  } else if (todayIncomplete) {
    todayTopAction = {
      title: 'Bổ sung thông tin bữa ăn hôm nay',
      message: report.today_meals.unlogged
        ? `Còn ${report.today_meals.unlogged} bữa chưa ghi. Hãy ghi bữa đã ăn hoặc đánh dấu bỏ qua.`
        : 'Có món chưa rõ năng lượng hoặc lượng đạm. Chưa thể tính chính xác phần còn thiếu.',
      ctaLabel: 'Xem nhật ký ăn uống',
      ctaTo: '/nhat-ky/an-uong',
      tone: 'warn',
    };
  } else if (remProteinToday > 12) {
    todayTopAction = {
      title: `Bổ sung thêm ${remProteinToday} g đạm hôm nay`,
      message:
        remKcalToday != null && remKcalToday > 0
          ? `Bạn còn dư khoảng ${remKcalToday} kcal — ưu tiên ức gà, trứng luộc hoặc sữa chua Hy Lạp để đủ đạm.`
          : 'Nên ưu tiên nguồn đạm nạc ít béo để đạt mục tiêu đạm mà không vượt quá năng lượng.',
      ctaLabel: 'Xem gợi ý bù đạm',
      ctaTo: '/nhat-ky/an-uong',
      tone: 'accent',
    };
  } else if (remainingWorkouts > 0 && !activeWorkoutDates.has(todayStr)) {
    todayTopAction = {
      title: `Xem lại ${remainingWorkouts} buổi chưa hoàn thành`,
      message: 'Đối chiếu nhật ký với các buổi đã đến ngày trong 7 ngày qua.',
      ctaLabel: 'Mở nhật ký tập luyện',
      ctaTo: '/nhat-ky/tap-luyen',
      tone: 'accent',
    };
  } else if (daysSinceLastMeas > 7) {
    todayTopAction = {
      title: 'Cập nhật cân nặng tuần này',
      message: 'Đã hơn 7 ngày chưa có số đo mới. Ghi lại cân nặng giúp dự đoán lộ trình chính xác hơn.',
      ctaLabel: 'Cập nhật số đo',
      ctaTo: '/tien-do',
      tone: 'warn',
    };
  } else {
    todayTopAction = {
      title: 'Chuẩn bị cho ngày mai',
      message: 'Mở danh sách đi chợ để gom nhanh nguyên liệu cho 3–7 ngày tới.',
      ctaLabel: 'Mở danh sách đi chợ',
      ctaTo: '/ke-hoach?tab=grocery',
      tone: 'ok',
    };
  }

  return {
    totalScore,
    gradeLabel,
    tone,
    streakDays,
    loggedToday,
    last7Days,
    breakdown: [
      { key: 'meal', label: 'Ăn uống đều đặn', score: mealScore, maxScore: 30, detail: mealDetail },
      { key: 'protein', label: 'Đạt mục tiêu đạm', score: proteinScore, maxScore: 25, detail: proteinDetail },
      { key: 'workout', label: 'Tập luyện trong tuần', score: workoutScore, maxScore: 25, detail: workoutDetail },
      { key: 'trend', label: 'Theo dõi cân nặng', score: reviewWeight ? null : trendScore, maxScore: 20, detail: trendDetail },
    ],
    todayTopAction,
    summaryLine,
  };
}
