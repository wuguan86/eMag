import runtimeConfig from './fbe-runtime.json';

interface RuntimeFbeBand {
  plc: string;
  length_mm: number;
  width_mm: number;
  height_mm: number;
  girth_mm: number;
  weights: Array<[weightG: number, orderFeeRon: number, removalFeeRon: number, disposalFeeRon: number]>;
}

interface RuntimeStorageRate {
  age_min_days: number;
  age_max_days: number;
  season: 'Jan-Sep' | 'Oct-Dec';
  daily_fee_ron_m3: number;
}

export interface FbeOrderMatch {
  plc: string;
  weightBandG: number;
  orderFeeRon: number;
  removalFeeRon: number;
  disposalFeeRon: number;
}

const fbeBands = runtimeConfig.fbe_plc_bands as RuntimeFbeBand[];
const storageRates = runtimeConfig.storage_daily_fees as RuntimeStorageRate[];

export function findFbeOrderMatch(lengthCm: number | null, widthCm: number | null, heightCm: number | null, weightKg: number | null): FbeOrderMatch | null {
  if (![lengthCm, widthCm, heightCm, weightKg].every((value) => value !== null && Number.isFinite(value) && value > 0)) return null;
  const [length, width, height] = [lengthCm!, widthCm!, heightCm!].map((value) => value * 10).sort((a, b) => b - a);
  const weightG = weightKg! * 1000;
  const girth = length + 2 * (width + height);
  const candidates = fbeBands.flatMap((band) => {
    if (length > band.length_mm || width > band.width_mm || height > band.height_mm || girth > band.girth_mm) return [];
    const weightTier = band.weights.find(([weightLimit]) => weightG <= weightLimit);
    return weightTier ? [{ band, weightTier }] : [];
  });
  candidates.sort((left, right) => left.weightTier[1] - right.weightTier[1]
    || Number(left.band.plc.slice(4)) - Number(right.band.plc.slice(4)));
  const match = candidates[0];
  if (!match) return null;
  const { band, weightTier } = match;
  return {
    plc: band.plc,
    weightBandG: weightTier[0],
    orderFeeRon: weightTier[1],
    removalFeeRon: weightTier[2],
    disposalFeeRon: weightTier[3],
  };
}

export function findFbeOrderFee(lengthCm: number | null, widthCm: number | null, heightCm: number | null, weightKg: number | null): number | null {
  return findFbeOrderMatch(lengthCm, widthCm, heightCm, weightKg)?.orderFeeRon ?? null;
}

export function estimateStorageFeeRon(volumeM3: number | null, ageDays: number | null, month: number): number | null {
  if (volumeM3 === null || !Number.isFinite(volumeM3) || volumeM3 < 0 || ageDays === null || !Number.isInteger(ageDays) || ageDays < 0 || month < 1 || month > 12) return null;
  if (ageDays <= 30 || volumeM3 === 0) return 0;
  const season = month <= 9 ? 'Jan-Sep' : 'Oct-Dec';
  const rate = storageRates.find((entry) => entry.season === season && ageDays >= entry.age_min_days && ageDays <= entry.age_max_days)
    ?? storageRates.find((entry) => entry.season === season && entry.age_max_days === Math.max(...storageRates.filter((candidate) => candidate.season === season).map((candidate) => candidate.age_max_days)));
  if (!rate) return null;
  return Math.round(volumeM3 * rate.daily_fee_ron_m3 * (ageDays - 30) * 100) / 100;
}

export function volumeM3FromDimensions(lengthCm: number | null, widthCm: number | null, heightCm: number | null): number | null {
  if (![lengthCm, widthCm, heightCm].every((value) => value !== null && Number.isFinite(value) && value > 0)) return null;
  return (lengthCm! * widthCm! * heightCm!) / 1_000_000;
}
