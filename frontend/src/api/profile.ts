import type { Bundle } from './health';

export function today() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

export function ageAt(birth: string, day: string) {
  return Number(day.slice(0, 4)) - Number(birth.slice(0, 4)) - (day.slice(5) < birth.slice(5) ? 1 : 0);
}

export function latest(bundle: Bundle) {
  const day = today();
  const rows = bundle.measurements.filter((m) => m.measured_at.slice(0, 10) <= day);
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
