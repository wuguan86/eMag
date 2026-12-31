import { useMemo } from 'react';
import { findFbeOrderMatch, volumeM3FromDimensions } from '../config/fbeRates';
import { isNullableNonnegative, useLocalValue } from '../storage/hooks';
import { packageDimensionKey } from '../storage/packageDimensions';
import { checkEasyboxFit } from '../utils/easybox';

const toMillimeters = (centimeters: number | null) => centimeters === null ? null : centimeters * 10;
type FbeOverride = { spec: string; fee: number };

function isFbeOverride(value: unknown): value is FbeOverride | null {
  return value === null || (typeof value === 'object' && 'spec' in value && typeof value.spec === 'string'
    && 'fee' in value && value.fee !== null && isNullableNonnegative(value.fee));
}

export function usePackageMeasurements(packageId: string, invalid: Record<string, boolean>) {
  const [length, setLength] = useLocalValue<number | null>(packageDimensionKey(packageId, 'length'), null, isNullableNonnegative);
  const [width, setWidth] = useLocalValue<number | null>(packageDimensionKey(packageId, 'width'), null, isNullableNonnegative);
  const [height, setHeight] = useLocalValue<number | null>(packageDimensionKey(packageId, 'height'), null, isNullableNonnegative);
  const [actualWeightKg, setActualWeightKg] = useLocalValue<number | null>(`package.weightKg.${packageId}`, null, isNullableNonnegative);
  const [override, setOverride] = useLocalValue<FbeOverride | null>(`package.fbeOverride.${packageId}`, null, isFbeOverride);

  // 头程计费可能含外箱或抛重，单件规格始终以商品包装为准。
  const weightKg = invalid.unitWeight ? null : actualWeightKg;
  const lengthCm = invalid.length ? null : length;
  const widthCm = invalid.width ? null : width;
  const heightCm = invalid.height ? null : height;
  const volumeM3 = volumeM3FromDimensions(lengthCm, widthCm, heightCm);
  const fit = checkEasyboxFit(toMillimeters(lengthCm), toMillimeters(widthCm), toMillimeters(heightCm), weightKg);
  const fbeMatch = useMemo(() => findFbeOrderMatch(lengthCm, widthCm, heightCm, weightKg), [lengthCm, widthCm, heightCm, weightKg]);
  // 手动合同价只适用于当前商品的这组规格，清空后恢复查表。
  const spec = [weightKg, lengthCm, widthCm, heightCm].join('/');
  const fbeFeeRon = override?.spec === spec ? override.fee : fbeMatch?.orderFeeRon ?? null;
  const setFbeFeeRon = (fee: number | null) => setOverride(fee === null || fee === fbeMatch?.orderFeeRon ? null : { spec, fee });
  const dimensions = [
    { key: 'length', label: '长', value: length, onCommit: setLength },
    { key: 'width', label: '宽', value: width, onCommit: setWidth },
    { key: 'height', label: '高', value: height, onCommit: setHeight },
  ];
  return { dimensions, volumeM3, fit, fbeMatch, fbeFeeRon, setFbeFeeRon, weightKg, actualWeightKg, setActualWeightKg } as const;
}
