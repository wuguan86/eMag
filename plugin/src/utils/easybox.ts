const compartments = [
  { size: 'small', shortestSideMm: 100 },
  { size: 'medium', shortestSideMm: 190 },
  { size: 'large', shortestSideMm: 390 },
] as const;

export function checkEasyboxFit(lengthMm: number | null, widthMm: number | null, heightMm: number | null, weightKg: number | null) {
  const sides = [lengthMm, widthMm, heightMm];
  // 已填写的重量或边长足以确认超规时，即使其余尺寸未填也立即提示。
  if (weightKg !== null && Number.isFinite(weightKg) && weightKg > 20) return 'oversize';
  const measured = sides.filter((side): side is number => side !== null && Number.isFinite(side) && side > 0)
    .sort((left, right) => right - left);
  if (measured.some((side, index) => side > [470, 440, 390][index])) return 'oversize';
  if (measured.length !== 3 || weightKg === null || !Number.isFinite(weightKg) || weightKg <= 0) return 'incomplete';
  return compartments.find(({ shortestSideMm }) => measured[2] <= shortestSideMm)?.size ?? 'oversize';
}
