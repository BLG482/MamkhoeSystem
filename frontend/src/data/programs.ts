import type {
  EquipmentGroup,
  ExperienceLevel,
  WorkoutGoalType,
  WorkoutProgramCandidate,
} from '../types';

export const boostcampPrograms: WorkoutProgramCandidate[] = [
  {
    programRef: 'boostcamp-hero-build-2-ppl',
    name: 'Hero Build 2.0 PPL',
    goal: 'hypertrophy',
    level: 'beginner',
    equipment: 'Full Gym',
    daysPerWeek: 3,
    avgExercisesPerSession: 5.72,
    avgSetsPerSession: 13.17,
    estimatedMinutes: 41.5,
    targetRepZonePct: 100,
    compoundPct: 53.4,
    equipmentPurityPct: 100,
    rankScore: 0.946,
    sessions: [
      {
        sessionKey: 'session-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Nhóm cơ đẩy (Push)',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 42,
        exercises: [
          { exerciseKey: 'ex-1-1', name: 'Đẩy ngực tạ đơn ghế phẳng', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-1-2', name: 'Đẩy ngực tạ đơn ghế dốc lên', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-1-3', name: 'Xà kép có trợ lực', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Kiểm soát nhịp hạ', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-1-4', name: 'Đẩy vai Landmine', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-1-5', name: 'Kéo cáp tay sau', prescriptionType: 'reps', sets: 2, repsText: '8 lần', intensityNote: 'Tập trung cơ tam đầu', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-1-6', name: 'Duỗi cáp tay sau', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Nhịp chậm', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'session-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Nhóm cơ kéo (Pull)',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 40,
        exercises: [
          { exerciseKey: 'ex-2-1', name: 'Kéo lưng Pendlay Row', prescriptionType: 'reps', sets: 1, repsText: '12 lần', intensityNote: 'Giữ lưng trung lập', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-2-2', name: 'Kéo xô máy Lat Pulldown', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-2-3', name: 'Kéo tạ đòn Rack Pull', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-2-4', name: 'Kéo cáp vai sau Face Pull', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Siết bả vai', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-2-5', name: 'Cuốn tạ tay trước với cáp', prescriptionType: 'reps', sets: 4, repsText: '2×12 + 2×8 lần', intensityNote: 'Không vung lưng', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'session-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Nhóm cơ thân dưới (Legs)',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 43,
        exercises: [
          { exerciseKey: 'ex-3-1', name: 'Gánh đùi máy Hack Squat', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-3-2', name: 'Kéo lưng đùi sau Stiff Leg Deadlift', prescriptionType: 'reps', sets: 3, repsText: '8 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-3-3', name: 'Đạp đùi máy Leg Press', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-3-4', name: 'Gập lưng ghế Back Extension', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Siết mông–đùi sau', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-3-5', name: 'Cuốn đùi sau máy ngồi', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Kiểm soát biên độ', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-3-6', name: 'Đá đùi trước máy', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 60, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-fullbody-foundation-3d',
    name: 'Full-Body Foundation 3D',
    goal: 'hypertrophy',
    level: 'beginner',
    equipment: 'Full Gym',
    daysPerWeek: 3,
    avgExercisesPerSession: 5.0,
    avgSetsPerSession: 14.0,
    estimatedMinutes: 46,
    targetRepZonePct: 92,
    compoundPct: 60,
    equipmentPurityPct: 100,
    rankScore: 0.892,
    sessions: [
      {
        sessionKey: 'session-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Toàn thân A (Đẩy & Chân trước)',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 45,
        exercises: [
          { exerciseKey: 'ex-a-1', name: 'Goblet Squat với tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-a-2', name: 'Đẩy ngực máy ngực phẳng', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-a-3', name: 'Kéo cáp ngồi Seated Cable Row', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-a-4', name: 'Đẩy vai tạ đơn ngồi', prescriptionType: 'reps', sets: 3, repsText: '10 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-a-5', name: 'Plank giữ thẳng thân', prescriptionType: 'duration', sets: 2, repsText: '40 giây', intensityNote: 'Thở đều', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'session-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Toàn thân B (Kéo & Đùi sau)',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 46,
        exercises: [
          { exerciseKey: 'ex-b-1', name: 'Romanian Deadlift tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-b-2', name: 'Kéo xô máy Lat Pulldown', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-b-3', name: 'Đẩy ngực tạ đơn ghế dốc', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-b-4', name: 'Nâng tạ ngang vai Lateral Raise', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Nhẹ, chuẩn form', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-b-5', name: 'Gập bụng trên máy', prescriptionType: 'reps', sets: 2, repsText: '15 lần', intensityNote: 'Kiểm soát', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'session-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Toàn thân C (Cân bằng)',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 47,
        exercises: [
          { exerciseKey: 'ex-c-1', name: 'Đạp đùi máy Leg Press', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ex-c-2', name: 'Chống đẩy hoặc đẩy ngực cáp', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-c-3', name: 'Kéo lưng 1 tay tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi bên', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ex-c-4', name: 'Cuốn tạ tay trước + Duỗi tay sau', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Superset nhẹ', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ex-c-5', name: 'Đi bộ dốc nhẹ kết thúc buổi', prescriptionType: 'duration', sets: 1, repsText: '10 phút', intensityNote: 'Nhịp vừa sức', restSeconds: 0, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-upper-lower-4d',
    name: 'Upper / Lower Balanced 4D',
    goal: 'hypertrophy',
    level: 'intermediate',
    equipment: 'Full Gym',
    daysPerWeek: 4,
    avgExercisesPerSession: 5.5,
    avgSetsPerSession: 16,
    estimatedMinutes: 55,
    targetRepZonePct: 95,
    compoundPct: 58,
    equipmentPurityPct: 100,
    rankScore: 0.931,
    sessions: [
      {
        sessionKey: 'ul-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Thân trên A (Ưu tiên ngực & lưng)',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 55,
        exercises: [
          { exerciseKey: 'ul-1-1', name: 'Đẩy ngực tạ đòn Barbell Bench Press', prescriptionType: 'reps', sets: 4, repsText: '6–8 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 120, weightKg: null },
          { exerciseKey: 'ul-1-2', name: 'Kéo xô máy Lat Pulldown', prescriptionType: 'reps', sets: 4, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-1-3', name: 'Đẩy vai tạ đơn ngồi', prescriptionType: 'reps', sets: 3, repsText: '10 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-1-4', name: 'Kéo cáp ngồi Seated Row', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 75, weightKg: null },
          { exerciseKey: 'ul-1-5', name: 'Cuốn tay trước + Kéo cáp tay sau', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Giữ form', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'ul-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Thân dưới A (Squat chủ đạo)',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 55,
        exercises: [
          { exerciseKey: 'ul-2-1', name: 'Back Squat tạ đòn', prescriptionType: 'reps', sets: 4, repsText: '6–8 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 120, weightKg: null },
          { exerciseKey: 'ul-2-2', name: 'Romanian Deadlift tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 105, weightKg: null },
          { exerciseKey: 'ul-2-3', name: 'Đạp đùi Leg Press', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-2-4', name: 'Cuốn đùi sau nằm', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ul-2-5', name: 'Nhón bắp chân Standing Calf Raise', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Dừng 1s đáy', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'ul-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Thân trên B (Khối lượng trung bình)',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 52,
        exercises: [
          { exerciseKey: 'ul-3-1', name: 'Đẩy ngực dốc lên tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-3-2', name: 'Kéo lưng Chest-Supported Row', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-3-3', name: 'Ép ngực máy Pec Deck', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ul-3-4', name: 'Nâng tạ ngang vai Lateral Raise', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ul-3-5', name: 'Face Pull dây thừng', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Vai sau', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'ul-4',
        sessionOrder: 4,
        dayLabel: 'Buổi 4',
        name: 'Thân dưới B (Mông & Đùi sau)',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 56,
        exercises: [
          { exerciseKey: 'ul-4-1', name: 'Hip Thrust tạ đòn', prescriptionType: 'reps', sets: 4, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 105, weightKg: null },
          { exerciseKey: 'ul-4-2', name: 'Bulgarian Split Squat tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi chân', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'ul-4-3', name: 'Đá đùi trước máy', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ul-4-4', name: 'Cuốn đùi sau máy ngồi', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'ul-4-5', name: 'Treo xà nâng gối Hanging Knee Raise', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Core', restSeconds: 60, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-strength-5x5-3d',
    name: 'Linear Barbell Strength 3D',
    goal: 'strength',
    level: 'beginner',
    equipment: 'Garage Gym',
    daysPerWeek: 3,
    avgExercisesPerSession: 4.0,
    avgSetsPerSession: 12.0,
    estimatedMinutes: 50,
    targetRepZonePct: 90,
    compoundPct: 85,
    equipmentPurityPct: 100,
    rankScore: 0.918,
    sessions: [
      {
        sessionKey: 'str-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Sức mạnh A (Squat / Bench / Row)',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 50,
        exercises: [
          { exerciseKey: 'str-1-1', name: 'Back Squat tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: '75–80% 1RM', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-1-2', name: 'Barbell Bench Press', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: '75–80% 1RM', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-1-3', name: 'Barbell Bent-Over Row', prescriptionType: 'reps', sets: 3, repsText: '5–8 lần', intensityNote: 'Kiểm soát lưng', restSeconds: 120, weightKg: null },
          { exerciseKey: 'str-1-4', name: 'Plank giữ bụng', prescriptionType: 'duration', sets: 3, repsText: '45 giây', intensityNote: 'Core ổn định', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'str-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Sức mạnh B (Squat / Press / Deadlift)',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 50,
        exercises: [
          { exerciseKey: 'str-2-1', name: 'Back Squat tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: 'Tăng 2.5kg khi đủ 3×5', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-2-2', name: 'Overhead Press tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: 'Siết mông–bụng', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-2-3', name: 'Conventional Deadlift', prescriptionType: 'reps', sets: 2, repsText: '5 lần', intensityNote: 'Kỹ thuật chuẩn', restSeconds: 180, weightKg: null },
          { exerciseKey: 'str-2-4', name: 'Kéo xà đơn hoặc Inverted Row', prescriptionType: 'reps', sets: 3, repsText: '8–10 lần', intensityNote: 'Hỗ trợ lưng', restSeconds: 90, weightKg: null },
        ],
      },
      {
        sessionKey: 'str-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Sức mạnh C (Củng cố nền tảng)',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 48,
        exercises: [
          { exerciseKey: 'str-3-1', name: 'Back Squat tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: '75–80% 1RM', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-3-2', name: 'Barbell Bench Press', prescriptionType: 'reps', sets: 3, repsText: '5 lần', intensityNote: 'Dừng nhẹ ngực', restSeconds: 150, weightKg: null },
          { exerciseKey: 'str-3-3', name: 'Romanian Deadlift tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '8 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 120, weightKg: null },
          { exerciseKey: 'str-3-4', name: 'Farmer Walk tạ đơn', prescriptionType: 'duration', sets: 3, repsText: '30 giây', intensityNote: 'Lực nắm & core', restSeconds: 60, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-dumbbell-only-3d',
    name: 'Dumbbell Home Hypertrophy 3D',
    goal: 'hypertrophy',
    level: 'beginner',
    equipment: 'Dumbbell Only',
    daysPerWeek: 3,
    avgExercisesPerSession: 5.0,
    avgSetsPerSession: 14.0,
    estimatedMinutes: 40,
    targetRepZonePct: 95,
    compoundPct: 55,
    equipmentPurityPct: 100,
    rankScore: 0.912,
    sessions: [
      {
        sessionKey: 'db-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Toàn thân Tạ đơn A',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 40,
        exercises: [
          { exerciseKey: 'db-1-1', name: 'Goblet Squat tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'db-1-2', name: 'Đẩy ngực tạ đơn trên sàn / ghế', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'db-1-3', name: 'Kéo lưng 1 tay tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '12 mỗi bên', intensityNote: 'Siết bả vai', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-1-4', name: 'Đẩy vai tạ đơn đứng', prescriptionType: 'reps', sets: 3, repsText: '10 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-1-5', name: 'Cuốn bắp tay Hammer Curl', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Chậm', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'db-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Toàn thân Tạ đơn B',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 40,
        exercises: [
          { exerciseKey: 'db-2-1', name: 'Romanian Deadlift tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 75, weightKg: null },
          { exerciseKey: 'db-2-2', name: 'Chùng chân Reverse Lunge tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi chân', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'db-2-3', name: 'Chống đẩy kết hợp kéo tạ Renegade Row', prescriptionType: 'reps', sets: 3, repsText: '8–10 lần', intensityNote: 'Giữ hông cân', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-2-4', name: 'Nâng tạ ngang vai Lateral Raise', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 45, weightKg: null },
          { exerciseKey: 'db-2-5', name: 'Duỗi tay sau qua đầu 1 tạ đơn', prescriptionType: 'reps', sets: 2, repsText: '12 lần', intensityNote: 'Giữ khuỷu tay', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'db-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Toàn thân Tạ đơn C',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 39,
        exercises: [
          { exerciseKey: 'db-3-1', name: 'Split Squat tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi chân', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 75, weightKg: null },
          { exerciseKey: 'db-3-2', name: 'Mở ngực tạ đơn Dumbbell Fly', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Căng cơ ngực', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-3-3', name: 'Kéo lưng 2 tay cúi người Bent-Over Row', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-3-4', name: 'Glute Bridge đặt tạ đơn trên hông', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Siết mông', restSeconds: 60, weightKg: null },
          { exerciseKey: 'db-3-5', name: 'Dead Bug siết core', prescriptionType: 'reps', sets: 2, repsText: '10 mỗi bên', intensityNote: 'Lưng chạm sàn', restSeconds: 45, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-athome-bodyweight-3d',
    name: 'At-Home Bodyweight Mobility & Fit',
    goal: 'fitness',
    level: 'beginner',
    equipment: 'At Home',
    daysPerWeek: 3,
    avgExercisesPerSession: 4.5,
    avgSetsPerSession: 12,
    estimatedMinutes: 32,
    targetRepZonePct: 90,
    compoundPct: 65,
    equipmentPurityPct: 100,
    rankScore: 0.905,
    sessions: [
      {
        sessionKey: 'home-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Thể lực toàn thân A',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 32,
        exercises: [
          { exerciseKey: 'h-1-1', name: 'Squat trọng lượng cơ thể', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Nhịp kiểm soát', restSeconds: 60, weightKg: null },
          { exerciseKey: 'h-1-2', name: 'Chống đẩy (hoặc chống đẩy gối)', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Vừa sức', restSeconds: 60, weightKg: null },
          { exerciseKey: 'h-1-3', name: 'Glute Bridge nâng hông', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Dừng 1s đỉnh', restSeconds: 45, weightKg: null },
          { exerciseKey: 'h-1-4', name: 'Plank cẳng tay', prescriptionType: 'duration', sets: 3, repsText: '30 giây', intensityNote: 'Thở đều', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'home-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Cardio & Linh hoạt khớp',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 30,
        exercises: [
          { exerciseKey: 'h-2-1', name: 'Bước tại chỗ nâng cao gối nhẹ', prescriptionType: 'duration', sets: 3, repsText: '60 giây', intensityNote: 'Nhịp tim vừa', restSeconds: 45, weightKg: null },
          { exerciseKey: 'h-2-2', name: 'Reverse Lunge không tạ', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi chân', intensityNote: 'Giữ thăng bằng', restSeconds: 60, weightKg: null },
          { exerciseKey: 'h-2-3', name: 'Bird-Dog ổn định cột sống', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi bên', intensityNote: 'Chậm rãi', restSeconds: 45, weightKg: null },
          { exerciseKey: 'h-2-4', name: 'Giãn cơ mở ngực & gập hông', prescriptionType: 'duration', sets: 2, repsText: '45 giây', intensityNote: 'Thư giãn', restSeconds: 30, weightKg: null },
        ],
      },
      {
        sessionKey: 'home-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Thể lực toàn thân B',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 34,
        exercises: [
          { exerciseKey: 'h-3-1', name: 'Sumo Squat không tạ', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Mở gối theo mũi chân', restSeconds: 60, weightKg: null },
          { exerciseKey: 'h-3-2', name: 'Chống đẩy nghiêng tay trên ghế', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Giữ thân thẳng', restSeconds: 60, weightKg: null },
          { exerciseKey: 'h-3-3', name: 'Superman nâng ngực nhẹ', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tăng cơ lưng dưới', restSeconds: 45, weightKg: null },
          { exerciseKey: 'h-3-4', name: 'Dead Bug', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi bên', intensityNote: 'Core', restSeconds: 45, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-2day-minimal-fit',
    name: 'Minimalist 2-Day Full Body',
    goal: 'fitness',
    level: 'beginner',
    equipment: 'Full Gym',
    daysPerWeek: 2,
    avgExercisesPerSession: 5.0,
    avgSetsPerSession: 14,
    estimatedMinutes: 45,
    targetRepZonePct: 90,
    compoundPct: 70,
    equipmentPurityPct: 100,
    rankScore: 0.885,
    sessions: [
      {
        sessionKey: 'min-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Toàn thân tổng hợp A',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 45,
        exercises: [
          { exerciseKey: 'min-1-1', name: 'Đạp đùi Leg Press', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'min-1-2', name: 'Đẩy ngực máy ngồi', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'min-1-3', name: 'Kéo xô máy Lat Pulldown', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'min-1-4', name: 'Đẩy vai tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 60, weightKg: null },
          { exerciseKey: 'min-1-5', name: 'Plank', prescriptionType: 'duration', sets: 2, repsText: '40 giây', intensityNote: 'Core', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'min-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Toàn thân tổng hợp B',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 45,
        exercises: [
          { exerciseKey: 'min-2-1', name: 'Romanian Deadlift tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'min-2-2', name: 'Kéo cáp ngồi Seated Row', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa, còn dư 2 lần lặp', restSeconds: 75, weightKg: null },
          { exerciseKey: 'min-2-3', name: 'Chống đẩy hoặc đẩy ngực tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 75, weightKg: null },
          { exerciseKey: 'min-2-4', name: 'Chùng chân Walking Lunge', prescriptionType: 'reps', sets: 2, repsText: '10 mỗi chân', intensityNote: 'Mức vừa sức, kiểm soát tốt', restSeconds: 60, weightKg: null },
          { exerciseKey: 'min-2-5', name: 'Đạp xe hoặc đi bộ dốc nhẹ', prescriptionType: 'duration', sets: 1, repsText: '12 phút', intensityNote: 'Zone 2', restSeconds: 0, weightKg: null },
        ],
      },
    ],
  },
  {
    programRef: 'boostcamp-5day-ppl-adv',
    name: '5-Day Power & Hypertrophy Split',
    goal: 'hypertrophy',
    level: 'advanced',
    equipment: 'Full Gym',
    daysPerWeek: 5,
    avgExercisesPerSession: 5.4,
    avgSetsPerSession: 17,
    estimatedMinutes: 65,
    targetRepZonePct: 94,
    compoundPct: 56,
    equipmentPurityPct: 100,
    rankScore: 0.94,
    sessions: [
      {
        sessionKey: 'p5-1',
        sessionOrder: 1,
        dayLabel: 'Buổi 1',
        name: 'Ngực & Vai trước',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 65,
        exercises: [
          { exerciseKey: 'p5-1-1', name: 'Đẩy ngực tạ đòn ghế phẳng', prescriptionType: 'reps', sets: 4, repsText: '6–8 lần', intensityNote: 'Tập chắc, còn dư khoảng 1–2 lần lặp', restSeconds: 120, weightKg: null },
          { exerciseKey: 'p5-1-2', name: 'Đẩy ngực tạ đơn ghế dốc lên', prescriptionType: 'reps', sets: 4, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-1-3', name: 'Đẩy vai máy hoặc tạ đơn', prescriptionType: 'reps', sets: 3, repsText: '10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-1-4', name: 'Ép ngực cáp Cable Fly', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, còn dư khoảng 1–2 lần lặp', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-1-5', name: 'Duỗi tay sau dây thừng', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'p5-2',
        sessionOrder: 2,
        dayLabel: 'Buổi 2',
        name: 'Lưng & Tay trước',
        image: '/images/workout-pull.svg',
        estimatedDurationMinutes: 65,
        exercises: [
          { exerciseKey: 'p5-2-1', name: 'Kéo xà đơn có tạ hoặc Lat Pulldown', prescriptionType: 'reps', sets: 4, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-2-2', name: 'T-Bar Row hoặc Bent-Over Row', prescriptionType: 'reps', sets: 4, repsText: '8–10 lần', intensityNote: 'Tập chắc, còn dư khoảng 1–2 lần lặp', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-2-3', name: 'Kéo cáp 1 tay Single-Arm Row', prescriptionType: 'reps', sets: 3, repsText: '12 mỗi bên', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-2-4', name: 'Face Pull dây thừng', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Vai sau', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-2-5', name: 'Cuốn tạ EZ Bar Curl', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'p5-3',
        sessionOrder: 3,
        dayLabel: 'Buổi 3',
        name: 'Chân toàn diện',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 68,
        exercises: [
          { exerciseKey: 'p5-3-1', name: 'Back Squat tạ đòn', prescriptionType: 'reps', sets: 4, repsText: '6–8 lần', intensityNote: 'Tập chắc, còn dư khoảng 1–2 lần lặp', restSeconds: 150, weightKg: null },
          { exerciseKey: 'p5-3-2', name: 'Romanian Deadlift tạ đòn', prescriptionType: 'reps', sets: 3, repsText: '8–10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 120, weightKg: null },
          { exerciseKey: 'p5-3-3', name: 'Đạp đùi Leg Press', prescriptionType: 'reps', sets: 3, repsText: '12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-3-4', name: 'Cuốn đùi sau máy ngồi', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-3-5', name: 'Nhón bắp chân', prescriptionType: 'reps', sets: 4, repsText: '15 lần', intensityNote: 'Chậm', restSeconds: 45, weightKg: null },
        ],
      },
      {
        sessionKey: 'p5-4',
        sessionOrder: 4,
        dayLabel: 'Buổi 4',
        name: 'Thân trên (Khối lượng)',
        image: '/images/workout-push.svg',
        estimatedDurationMinutes: 60,
        exercises: [
          { exerciseKey: 'p5-4-1', name: 'Đẩy ngực tạ đơn ghế phẳng', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-4-2', name: 'Kéo cáp ngồi Seated Cable Row', prescriptionType: 'reps', sets: 3, repsText: '10–12 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-4-3', name: 'Nâng tạ ngang vai Lateral Raise', prescriptionType: 'reps', sets: 4, repsText: '15 lần', intensityNote: 'Tập chắc, còn dư khoảng 1–2 lần lặp', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-4-4', name: 'Kéo xô tay thẳng Straight-Arm Pulldown', prescriptionType: 'reps', sets: 3, repsText: '12–15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
        ],
      },
      {
        sessionKey: 'p5-5',
        sessionOrder: 5,
        dayLabel: 'Buổi 5',
        name: 'Mông, Đùi sau & Core',
        image: '/images/workout-legs.svg',
        estimatedDurationMinutes: 60,
        exercises: [
          { exerciseKey: 'p5-5-1', name: 'Hip Thrust tạ đòn', prescriptionType: 'reps', sets: 4, repsText: '10 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 105, weightKg: null },
          { exerciseKey: 'p5-5-2', name: 'Bulgarian Split Squat', prescriptionType: 'reps', sets: 3, repsText: '10 mỗi chân', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 90, weightKg: null },
          { exerciseKey: 'p5-5-3', name: 'Đá đùi trước máy', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Tập chắc, giữ chuẩn kỹ thuật', restSeconds: 60, weightKg: null },
          { exerciseKey: 'p5-5-4', name: 'Gập bụng cáp Cable Crunch', prescriptionType: 'reps', sets: 3, repsText: '15 lần', intensityNote: 'Core', restSeconds: 60, weightKg: null },
        ],
      },
    ],
  },
];

export type WorkoutQuery = {
  goal: WorkoutGoalType;
  level: ExperienceLevel;
  daysPerWeek: number;
  maxMinutes: number;
  equipment: EquipmentGroup;
  weekIndex: number;
};

const EQUIPMENT_COMPATIBILITY: Record<EquipmentGroup, EquipmentGroup[]> = {
  'Full Gym': ['Full Gym', 'Garage Gym', 'Dumbbell Only', 'At Home'],
  'Garage Gym': ['Garage Gym', 'Dumbbell Only', 'At Home'],
  'Dumbbell Only': ['Dumbbell Only', 'At Home'],
  'At Home': ['At Home'],
};

export function rankWorkoutPrograms(query: WorkoutQuery): {
  status: 'passed' | 'infeasible';
  reason?: string;
  candidates: WorkoutProgramCandidate[];
} {
  const allowedEquipment = EQUIPMENT_COMPATIBILITY[query.equipment];

  // Hard filter: equipment purity, daysPerWeek exact match, duration <= maxMinutes
  const strictMatches = boostcampPrograms.filter(
    (prog) =>
      allowedEquipment.includes(prog.equipment) &&
      prog.daysPerWeek === query.daysPerWeek &&
      prog.estimatedMinutes <= query.maxMinutes
  );

  if (strictMatches.length === 0) {
    return {
      status: 'infeasible',
      reason: `Chưa tìm được lịch tập nào đáp ứng đồng thời ${query.daysPerWeek} buổi/tuần, tối đa ${query.maxMinutes} phút/buổi và nhóm dụng cụ "${query.equipment}". Bạn thử tăng thời lượng hoặc đổi nhóm dụng cụ nhé.`,
      candidates: [],
    };
  }

  // Rank feasible programs by goal, level, equipment match, and session balance
  const scored = strictMatches
    .map((prog) => {
      let score = prog.rankScore;
      if (prog.goal === query.goal) score += 0.25;
      if (prog.level === query.level) score += 0.2;
      if (prog.equipment === query.equipment) score += 0.12;
      if (prog.programRef === 'boostcamp-hero-build-2-ppl' && query.goal === 'hypertrophy' && query.level === 'beginner') {
        score += 0.08;
      }
      return {
        ...prog,
        rankScore: Math.round(score * 1000) / 1000,
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 5);

  return {
    status: 'passed',
    candidates: scored,
  };
}
