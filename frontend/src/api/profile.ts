import type { Bundle } from './health';

const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export function today() {
  return vietnamDate.format(new Date());
}

// MySQL stores UTC timestamps without a zone. Date-only entries are calendar dates.
function measurementInstant(raw: string) {
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw) || raw.length === 10 ? raw : raw + 'Z');
}

export function measurementDay(raw: string) {
  const instant = measurementInstant(raw);
  return Number.isFinite(instant) ? vietnamDate.format(instant) : '';
}

export function dailyWeights(rows: Bundle['measurements'], through: string) {
  const byDate = new Map<string, { id: number; weightKg: number; measuredAt: string; time: number }>();
  for (const row of rows) {
    if (row.weight_kg == null) continue;
    const measuredAt = measurementDay(row.measured_at);
    if (!measuredAt || measuredAt > through) continue;
    const time = measurementInstant(row.measured_at);
    const prev = byDate.get(measuredAt);
    if (!prev || time > prev.time || (time === prev.time && row.measurement_id > prev.id)) {
      byDate.set(measuredAt, { id: row.measurement_id, measuredAt, time, weightKg: Number(row.weight_kg) });
    }
  }
  return [...byDate.values()].sort((a, b) => a.time - b.time);
}

export function ageAt(birth: string, day: string) {
  return Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - (day.slice(5) < birth.slice(5) ? 1 : 0);
}

export function latest(bundle: Bundle) {
  const day = today();
  const rows = bundle.measurements
    .filter((m) => measurementDay(m.measured_at) <= day)
    .sort((a, b) => measurementInstant(b.measured_at) - measurementInstant(a.measured_at) || b.measurement_id - a.measurement_id);
  const h = rows.find((m) => m.height_cm != null);
  const w = rows.find((m) => m.weight_kg != null);
  const height = Number(h?.height_cm || 0),
    weight = Number(w?.weight_kg || 0);
  return {
    height,
    weight,
    confirmed:
      (!height || (height >= 120 && height <= 220) || !!h?.measurements_confirmed) &&
      (!weight || (weight >= 35 && weight <= 160) || !!w?.measurements_confirmed),
  };
}

export function needsConfirmation({
  height,
  weight,
  confirmed,
}: {
  height: number;
  weight: number;
  confirmed: boolean;
}) {
  return (
    !confirmed &&
    ((height > 0 && (height < 120 || height > 220)) || (weight > 0 && (weight < 35 || weight > 160)))
  );
}
