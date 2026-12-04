import quotas from '../../data/id-general-limits-2027.json';

/** A simple first-choice planning scenario, not a forecast of later choices or groups. */
export function idGeneralProjection(code: string | null, draw: unknown) {
  const d = draw as { year?: number; applied?: number[]; drew?: number[] } | null;
  const quota = (quotas.quotas as Record<string, number>)[code ?? ''];
  const applicants = d?.applied?.[0];
  if (d?.year !== 2026 || !Number.isFinite(applicants) || !applicants || applicants < 0 || !Number.isFinite(quota) || quota < 0) return null;
  return { year: 2027, quota, applicants, assumedApplicants: applicants * 0.95, odds: Math.min(1, quota / (applicants * 0.95)) };
}

