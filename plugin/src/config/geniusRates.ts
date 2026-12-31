// 罗马尼亚站单件订单参考档位，合单与合同差异由卖家手动核对。
export const geniusBands = [
  { minimum: 0, fee: 3 }, { minimum: 40, fee: 4 },
  { minimum: 50, fee: 5 }, { minimum: 75, fee: 8 },
] as const;

export function geniusFeeForPrice(price: number | null) {
  return [...geniusBands].reverse().find(({ minimum }) => (price ?? 0) >= minimum)?.fee ?? geniusBands[0].fee;
}
