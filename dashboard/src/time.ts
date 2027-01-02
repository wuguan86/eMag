export { formatBeijingTime } from '../../plugin/src/utils/beijingTime.ts';

export function beijingInputToUtc(value: string): string {
  return new Date(`${value}+08:00`).toISOString();
}
