export interface FbeRateBand {
  id: string;
  maxL: number;
  maxW: number;
  maxH: number;
  maxGirth: number;
  rates: Array<[weightG: number, feeRon: number]>;
}

export const fbeRateBands: FbeRateBand[] = [
  { id: 'PLC-1', maxL: 200, maxW: 150, maxH: 10, maxGirth: 520, rates: [[100,3.4],[250,3.6],[500,3.8],[1000,4],[1500,4.2],[2000,4.4],[3000,4.9],[4000,5.4],[5000,5.9]] },
  { id: 'PLC-2', maxL: 330, maxW: 230, maxH: 25, maxGirth: 840, rates: [[100,3.8],[250,4],[500,4.2],[1000,4.4],[2000,4.6],[3000,5.1],[4000,5.6],[5000,6.1],[6000,6.6],[7000,7.1],[8000,7.6],[9000,8.1],[10000,8.6]] },
  { id: 'PLC-3', maxL: 330, maxW: 230, maxH: 50, maxGirth: 890, rates: [[1000,4.5],[2000,5],[3000,5.5],[4000,6],[5000,6.5],[6000,7]] },
  { id: 'PLC-4', maxL: 340, maxW: 170, maxH: 120, maxGirth: 920, rates: [[250,5],[500,5.2],[1000,5.4],[2000,5.8],[3000,6.3],[4000,6.8],[5000,7.3],[6000,7.8],[7000,8.3],[8000,8.8],[9000,9.3],[10000,9.8]] },
  { id: 'PLC-5', maxL: 450, maxW: 340, maxH: 260, maxGirth: 1650, rates: [[250,5.5],[500,5.7],[1000,5.9],[1500,6.1],[2000,6.3],[3000,6.8],[4000,7.3],[5000,7.8],[6000,8.3],[7000,8.8],[8000,9.3],[9000,9.8],[10000,10.3],[11000,10.8],[12000,11.3],[15000,12.1]] },
  { id: 'PLC-6', maxL: 610, maxW: 460, maxH: 460, maxGirth: 2450, rates: [[1250,7.2],[1500,7.4],[1750,7.6],[2000,7.8],[3000,8.3],[4000,8.8],[5000,9.3],[6000,9.8],[7000,10.3],[8000,10.8],[9000,11.3],[10000,11.8],[20000,16.8],[30000,21.8],[40000,25.8]] },
  { id: 'PLC-7', maxL: 1200, maxW: 600, maxH: 600, maxGirth: 3600, rates: [[1000,8.5],[2000,9.5],[3000,10.5],[4000,11.5],[5000,12.5],[6000,13.5],[7000,14.5],[8000,15.5],[9000,16.5],[10000,17.5],[15000,22.5],[20000,27.5],[25000,32.5],[30000,37.5],[35000,42.5],[40000,47.5],[45000,52.5],[50000,57.5],[55000,62.5],[60000,67.5]] },
  { id: 'PLC-8', maxL: 1200, maxW: 800, maxH: 800, maxGirth: 4400, rates: [[5000,15],[10000,20],[15000,25],[20000,30],[25000,35],[30000,40],[35000,45],[40000,50],[45000,55],[50000,60],[55000,65],[60000,70]] },
  { id: 'PLC-9', maxL: 1860, maxW: 750, maxH: 630, maxGirth: 4620, rates: [[10000,25],[15000,30],[20000,35],[25000,40],[30000,45],[35000,50],[40000,55],[45000,60],[50000,65],[55000,70],[60000,75],[65000,80],[70000,85],[75000,90],[80000,95],[85000,100],[90000,105]] },
];

export function findFbeOrderFee(lengthCm: number | null, widthCm: number | null, heightCm: number | null, weightKg: number | null): number | null {
  if (![lengthCm, widthCm, heightCm, weightKg].every((value) => value !== null && Number.isFinite(value) && value > 0)) return null;
  const [length, width, height] = [lengthCm!, widthCm!, heightCm!].map((value) => value * 10).sort((a, b) => b - a);
  const weightG = weightKg! * 1000;
  const girth = length + 2 * (width + height);
  const band = fbeRateBands.find(({ maxL, maxW, maxH, maxGirth }) => length <= maxL && width <= maxW && height <= maxH && girth <= maxGirth);
  return band?.rates.find(([maxWeight]) => weightG <= maxWeight)?.[1] ?? null;
}
