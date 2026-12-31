import { isNullableNonnegative } from './hooks';
import { getLocalCell } from './localStore';

const dimensions = ['length', 'width', 'height'] as const;

export function packageDimensionKey(productId: string, dimension: typeof dimensions[number]) {
  return `package.${dimension}.${productId}`;
}

export function clearPackageDimensions(productId: string) {
  for (const dimension of dimensions) {
    getLocalCell(packageDimensionKey(productId, dimension), null, isNullableNonnegative).set(null);
  }
}
