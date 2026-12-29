import { useCallback, useEffect, useState } from 'react';
import type { ProductSnapshot, ProfitSettings } from '../types';
import { calculateProfit, defaultProfitSettings, round2 } from '../utils/profit';
import { isNonnegative, isNullableNonnegative, useLocalValue } from '../storage/hooks';
import { NumberField, Section } from './Fields';
import { EasyboxFields } from './EasyboxFields';
import { ProfitResultCard } from './ProfitResultCard';
import { useProfitVat } from './useProfitVat';
import { matchCommission } from '../config/commissionRules';
import { formatVoucherSummary, resolveVoucherPriceRon } from '../utils/voucher';
import profitStyles from './profit.css?inline';
import { ProductReferenceBar } from './ProductReferenceBar';
import { estimateStorageFeeRon } from '../config/fbeRates';

const validMode = (value: unknown): value is ProfitSettings['shippingMode'] => value === 'fixed' || value === 'weight' || value === 'volume';
const positive = (value: unknown): value is number => isNonnegative(value) && value > 0;
const validStorageMonth = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 12);
const percentage = (value: unknown): value is number => isNonnegative(value) && value <= 100;
const rate = (value: unknown): value is number => isNonnegative(value) && value <= 1;
const nullableRate = (value: unknown): value is number | null => value === null || rate(value);
const geniusFeeForPrice = (price: number | null) => price === null ? 3 : price < 40 ? 3 : price < 50 ? 4 : price < 75 ? 5 : 8;

export function ProfitCalculator({ product, suggestedSalePrice = null }: { product: ProductSnapshot | null; suggestedSalePrice?: number | null }) {
  const [exchangeRate, setExchangeRate] = useLocalValue('profit.exchangeRate', defaultProfitSettings.exchangeRate, positive);
  const { market, pageMarket, vatRate, setMarket, setVatRate } = useProfitVat(product?.url ?? '');
  const [commissionOverride, setCommissionOverride] = useLocalValue<number | null>(product ? `commission.${product.productId}` : 'profit.manualCommissionRate', null, nullableRate);
  const matchedCommission = matchCommission(product?.breadcrumbs ?? null, product?.categoryLeafId ?? null);
  const commissionRate = commissionOverride ?? matchedCommission.rate;
  const [fbeFee, setFbeFee] = useLocalValue('profit.fbeLocalFeeRon', 15, isNonnegative);
  const [storageFeeRon, setStorageFeeRon, storageFeeLoading] = useLocalValue('profit.storageFeeRon', 0, isNonnegative);
  const [storageFeeManual, setStorageFeeManual, storageFeeManualLoading] = useLocalValue<boolean | null>(
    'profit.storageFeeManual', null, (value): value is boolean | null => value === null || typeof value === 'boolean',
  );
  const [selectedStorageMonth, setSelectedStorageMonth] = useLocalValue('profit.storageNaturalMonth', null, validStorageMonth);
  const [storageAgeDays, setStorageAgeDays] = useLocalValue<number | null>('profit.storageAgeDays', 30, (value): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 0));
  const [geniusEnabled, setGeniusEnabled] = useLocalValue('profit.geniusEnabled', true, (value): value is boolean => typeof value === 'boolean');
  const [geniusFeeRon, setGeniusFeeRon] = useLocalValue('profit.geniusFeeRon', 3, isNonnegative);
  const [adRate, setAdRate] = useLocalValue('profit.adRate', 0, rate);
  const [returnLossRate, setReturnLossRate] = useLocalValue('profit.returnLossRate', 0.05, rate);
  const [settlementLossRate, setSettlementLossRate] = useLocalValue('profit.settlementLossRate', defaultProfitSettings.settlementLossRate, rate);
  const [shippingMode, setShippingMode] = useLocalValue('profit.shippingMode', 'fixed' as ProfitSettings['shippingMode'], validMode);
  const [shippingRmb, setShippingRmb] = useLocalValue('profit.shippingRmb', 12, isNonnegative);
  const [weightKg, setWeightKg] = useLocalValue<number | null>('profit.weightKg', null, isNullableNonnegative);
  const [productCount, setProductCount] = useLocalValue('profit.productCount', 1, (value): value is number => Number.isInteger(value) && (value as number) > 0);
  const [ratePerKg, setRatePerKg] = useLocalValue<number | null>('profit.ratePerKg', null, isNullableNonnegative);
  const [ratePerM3, setRatePerM3] = useLocalValue<number | null>('profit.ratePerM3', null, isNullableNonnegative);
  const [totalVolumeM3, setTotalVolumeM3] = useLocalValue<number | null>('profit.totalVolumeM3', null, isNullableNonnegative);
  const [procurementRmb, setProcurementRmb] = useLocalValue<number | null>(product ? `cost.${product.productId}` : 'profit.manualProcurementRmb', null, isNullableNonnegative);
  const [manualSalePriceRon, setManualSalePriceRon] = useLocalValue<number | null>('profit.manualSalePriceRon', null, isNullableNonnegative);
  const [saleOverride, setSaleOverride] = useState<number | null>(suggestedSalePrice);
  const [manualVoucherBase, setManualVoucherBase] = useState<number | null>(null);
  const [packageVolumeM3, setPackageVolumeM3] = useState<number | null>(null);
  const [saleRevision, setSaleRevision] = useState(0);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const priceRon = product ? saleOverride ?? product.priceRon : manualSalePriceRon;
  const voucherPriceRon = resolveVoucherPriceRon(product?.priceRon ?? manualVoucherBase, product?.voucher ?? null);
  const onFbeEstimate = useCallback((fee: number | null) => { if (fee !== null) setFbeFee(fee); }, [setFbeFee]);
  const onVolumeEstimate = useCallback((volume: number | null) => setPackageVolumeM3(volume), []);
  // 兼容已保存的自然月，未手动选择时按系统当前月份匹配季节。
  const storageMonth = selectedStorageMonth ?? new Date().getMonth() + 1;
  const storageEstimate = estimateStorageFeeRon(packageVolumeM3, storageAgeDays, storageMonth);
  const storageEstimateHint = packageVolumeM3 === null ? '填写商品包装尺寸后自动估算体积与仓储费'
    : `单件体积 ${(packageVolumeM3 * 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 0 })} cm³ · 每批入仓前 30 天免仓储费，超 30 天开始计费`;
  useEffect(() => { if (geniusEnabled) setGeniusFeeRon(geniusFeeForPrice(priceRon)); }, [geniusEnabled, priceRon, setGeniusFeeRon]);
  useEffect(() => {
    if (!storageFeeLoading && !storageFeeManualLoading && storageFeeManual === null) setStorageFeeManual(storageFeeRon > 0);
  }, [storageFeeLoading, storageFeeManualLoading, storageFeeManual, storageFeeRon, setStorageFeeManual]);
  useEffect(() => {
    if (storageFeeManual === false && storageEstimate !== null) setStorageFeeRon(storageEstimate);
  }, [storageEstimate, storageFeeManual, setStorageFeeRon]);
  const activeShippingFields = shippingMode === 'weight' ? ['weight', 'rate']
    : shippingMode === 'volume' ? ['totalVolume', 'volumeRate'] : ['fixedShipping'];
  const invalidCost = Object.entries(invalid).some(([key, value]) => value && (key === 'cost' || key === 'sale' || key === 'quantity' || activeShippingFields.includes(key)));
  const singleShippingRmb = shippingMode === 'weight' && weightKg !== null && ratePerKg !== null
    ? weightKg * ratePerKg / productCount
    : shippingMode === 'volume' && totalVolumeM3 !== null && ratePerM3 !== null
      ? totalVolumeM3 * ratePerM3 / productCount
      : shippingMode === 'fixed' ? shippingRmb / productCount : null;
  const result = invalidCost || singleShippingRmb === null ? null : calculateProfit({ priceRon, procurementRmb, exchangeRate, vatRate, commissionRate, shippingMode: 'fixed',
    shippingRmb: singleShippingRmb, weightKg, productCount, ratePerKg, market, fulfillmentMode: 'fbe', localFeeRon: fbeFee, returnLossRate, settlementLossRate,
    adRate, geniusEnabled, geniusFeeRon, storageFeeRon });
  const singleItemWeightKg = weightKg === null ? null : weightKg / productCount;
  const validity = (key: string) => (valid: boolean) => setInvalid((current) => ({ ...current, [key]: !valid }));
  const applySalePrice = (value: number | null) => {
    if (product) setSaleOverride(value); else setManualSalePriceRon(value);
    setSaleRevision((revision) => revision + 1);
    setInvalid((current) => ({ ...current, sale: false }));
  };
  return <><style>{profitStyles}</style><Section title="利润计算" detail={product ? '失焦或按 Enter 更新' : '手动输入商品售价与成本'}>
    {product && <ProductReferenceBar product={product}/>}
    <ProfitResultCard result={result}/>
    <div className="profit-group"><h3>基础定价与成本</h3><div className="form-grid">
      <div className="field"><label htmlFor="profit-market">VAT 参考站点</label><select id="profit-market" value={market} onChange={(event) => { setMarket(event.target.value as ProfitSettings['market']); setInvalid((state) => ({ ...state, vat: false })); }}><option value="RO">RO (21%)</option><option value="HU">HU (27%)</option><option value="BG">BG (20%)</option></select><p className="helper">金额统一按 RON 试算。{product && pageMarket !== 'RO' && '请先将商品售价换算为 RON。'}</p></div>
      <NumberField key={market} label="VAT 税率" value={round2(vatRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null && percentage(value)) setVatRate(value / 100); }} onValidity={validity('vat')}/>
      <NumberField label="汇率 · 1 RON = ?" value={exchangeRate} suffix="RMB" positive onCommit={(value) => { if (value !== null) setExchangeRate(value); }} onValidity={validity('exchange')}/>
      <NumberField key={saleRevision} label="销售价" value={priceRon} suffix="RON" positive onCommit={(value) => { if (value !== priceRon) setManualVoucherBase(value); if (product) setSaleOverride(value); else setManualSalePriceRon(value); }} onValidity={validity('sale')}/>
      <div className="field"><label>不含税售价</label><output className="profit-output">{priceRon && priceRon > 0 ? `${round2(priceRon / (1 + vatRate)).toFixed(2)} RON` : '—'}</output></div>
      <NumberField label="采购成本" value={procurementRmb} suffix="RMB" allowEmpty onCommit={setProcurementRmb} onValidity={validity('cost')}/>
      {product?.voucher && <div className="voucher-promotion"><div className="voucher-summary"><span className="badge voucher-discount">{formatVoucherSummary(product.voucher)}</span><span className="voucher-source" role="img" aria-label="促销券原文" title={product.voucher.label}>?</span></div><div className="voucher-actions">{voucherPriceRon !== null ? <><strong>{product.voucher.discountedPriceRon === voucherPriceRon ? '页面券后价' : '预估券后价'} {round2(voucherPriceRon).toFixed(2)} RON</strong><button className="voucher-apply" type="button" onClick={() => applySalePrice(voucherPriceRon)}>按券后价试算</button></> : <span className="muted">请在商品页核对优惠条件。</span>}</div></div>}
    </div></div>
    <div className="profit-group"><h3>模块 ① 头程费用</h3><div className="form-grid"><div className="field"><label htmlFor="shipping-mode">头程计费</label><select id="shipping-mode" value={shippingMode} onChange={(event) => setShippingMode(event.target.value as ProfitSettings['shippingMode'])}><option value="weight">按重量</option><option value="volume">按体积</option><option value="fixed">一口价</option></select></div>
      {shippingMode === 'weight' && <>
        <NumberField label="计费总重" value={weightKg} suffix="kg" positive allowEmpty onCommit={setWeightKg} onValidity={validity('weight')}/>
        <NumberField label="每公斤运费" value={ratePerKg} suffix="RMB/kg" allowEmpty onCommit={setRatePerKg} onValidity={validity('rate')}/>
      </>}
      {shippingMode === 'volume' && <>
        <NumberField label="计费总体积" value={totalVolumeM3} suffix="m³" allowEmpty onCommit={setTotalVolumeM3} onValidity={validity('totalVolume')}/>
        <NumberField label="每立方米运费" value={ratePerM3} suffix="RMB/m³" allowEmpty onCommit={setRatePerM3} onValidity={validity('volumeRate')}/>
        <div className="field"><span className="muted">模块②包装尺寸可用于估算整批总体积</span><button className="text-button" type="button" disabled={packageVolumeM3 === null} onClick={() => setTotalVolumeM3(packageVolumeM3 === null ? null : packageVolumeM3 * productCount)}>按包装尺寸计算</button></div>
      </>}
      {shippingMode === 'fixed' && <NumberField label="包干总运费" value={shippingRmb} suffix="RMB" onCommit={(value) => { if (value !== null) setShippingRmb(value); }} onValidity={validity('fixedShipping')}/>}
      <NumberField label="商品个数" value={productCount} positive integer onCommit={(value) => { if (value !== null) setProductCount(value); }} onValidity={validity('quantity')}/>
      <div className="field"><label>单件头程</label><output className="profit-output">{singleShippingRmb === null ? '—' : `${round2(singleShippingRmb).toFixed(2)} RMB`}</output></div>
    </div></div>
    <div className="profit-group"><h3>模块 ② 尾程费用</h3><div className="form-grid">
      <NumberField label="FBE 配送费" value={fbeFee} suffix="RON" onCommit={(value) => { if (value !== null) setFbeFee(value); }} onValidity={validity('localFee')}/>
    </div><EasyboxFields key={product?.productId ?? 'manual'} productId={product?.productId ?? 'manual'} weightKg={invalid.weight || invalid.quantity ? null : singleItemWeightKg} onFbeEstimate={onFbeEstimate} onVolumeEstimate={onVolumeEstimate}/></div>
    <div className="profit-group"><h3>模块 ③ 仓库管理</h3><div className="form-grid">
      <div className="field">
        <label htmlFor="storage-season">仓储季节</label>
        <select id="storage-season" value={storageMonth <= 9 ? 1 : 10} onChange={(event) => setSelectedStorageMonth(Number(event.target.value))}>
          <option value={1}>淡季（1–9 月）</option>
          <option value={10}>旺季（10–12 月）</option>
        </select>
      </div>
      <NumberField label="预计在仓天数" value={storageAgeDays} suffix="天" allowEmpty integer onCommit={setStorageAgeDays} onValidity={validity('storageAge')}/>
      <div className="profit-full-row"><NumberField label="预计仓储费" value={storageFeeRon} suffix="RON" onCommit={(value) => { if (value !== null) { setStorageFeeRon(value); setStorageFeeManual(true); } }} onValidity={validity('storage')}/>
        <p className="helper storage-hint"><span>{storageEstimateHint}</span>
          {storageFeeManual && <><span className="storage-hint-separator">·</span><button className="text-button" type="button" onClick={() => setStorageFeeManual(false)}>恢复自动估算</button></>}
        </p>
      </div>
    </div></div>
    <div className="profit-group"><h3>模块 ④ 平台相关费用</h3><div className="form-grid">
      <NumberField key={commissionOverride === null ? 'auto' : 'manual'} label="平台佣金率" value={round2(commissionRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setCommissionOverride(value / 100); }} onValidity={validity('commission')}/>
      <NumberField label="广告费率" value={round2(adRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setAdRate(value / 100); }} onValidity={validity('ad')}/>
      <div className="field"><label htmlFor="genius-enabled">Genius 佣金</label><select id="genius-enabled" value={geniusEnabled ? 'on' : 'off'} onChange={(event) => setGeniusEnabled(event.target.value === 'on')}><option value="on">开启</option><option value="off">关闭</option></select></div>
      {geniusEnabled && <><NumberField label="Genius 费用" value={geniusFeeRon} suffix="RON" onCommit={(value) => { if (value !== null) setGeniusFeeRon(value); }} onValidity={validity('genius')}/><p className="helper profit-full-row genius-hint">不含 VAT 的 RON 参考费，按单件含税售价估算，多件合单可能升档。</p></>}
      <NumberField label="结汇损耗" value={round2(settlementLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setSettlementLossRate(value / 100); }} onValidity={validity('settlement')}/>
      <NumberField label="退货损耗率" value={round2(returnLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setReturnLossRate(value / 100); }} onValidity={validity('returnLoss')}/>
    </div>
      <p className="commission-hint">佣金与广告按不含税售价计提。结汇损耗按扣完平台费后的净回款估算，退货损耗按含税售价估算。{commissionOverride === null
        ? matchedCommission.categoryId !== null ? `已匹配参考佣金 ${round2(matchedCommission.rate * 100)}%（可按合同修改） · ${matchedCommission.category}` : '未匹配类目（eMAG 通常 7%–25%，请按合同调整）'
        : <>当前佣金率为手动值 <button className="text-button" type="button" onClick={() => setCommissionOverride(null)}>恢复类目匹配</button></>}</p>
    </div>
    {result && <details className="formula"><summary onClick={() => setBreakdownOpen((open) => !open)}>{breakdownOpen ? '收起费用明细' : '查看费用明细'}</summary><dl className="profit-breakdown">
      <dt className="breakdown-heading">收入</dt>
      <div><dt>不含税售价</dt><dd>{round2((priceRon ?? 0) / (1 + vatRate)).toFixed(2)} RON</dd></div>
      <dt className="breakdown-heading">成本与支出</dt>
      <div><dt>商品采购成本</dt><dd>{round2(procurementRmb ?? 0).toFixed(2)} RMB · −{round2((procurementRmb ?? 0) / exchangeRate).toFixed(2)} RON</dd></div>
      <div><dt>单件头程运费</dt><dd>{round2(result.shippingRmb).toFixed(2)} RMB · −{round2(result.shippingRmb / exchangeRate).toFixed(2)} RON</dd></div>
      <div><dt>FBE 订单处理费</dt><dd>−{round2(result.localFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>仓储费（{storageAgeDays ?? '—'}天 · {storageMonth <= 9 ? '淡季' : '旺季'}）</dt><dd>−{round2(result.storageFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>平台佣金（{round2(commissionRate * 100)}%）</dt><dd>−{round2(result.commissionRon).toFixed(2)} RON</dd></div>
      <div><dt>广告费（{round2(adRate * 100)}%）</dt><dd>{result.adFeeRon === 0 ? '0.00' : `−${round2(result.adFeeRon).toFixed(2)}`} RON</dd></div>
      <div><dt>Genius 费用</dt><dd>{result.geniusFeeRon === 0 ? '0.00' : `−${round2(result.geniusFeeRon).toFixed(2)}`} RON</dd></div>
      <div><dt>结汇损耗（{round2(settlementLossRate * 100)}%）</dt><dd>−{round2(result.settlementLossRmb / exchangeRate).toFixed(2)} RON</dd></div>
      <div><dt>退货风险损耗（{round2(returnLossRate * 100)}%）</dt><dd>−{round2(result.returnLossRmb / exchangeRate).toFixed(2)} RON</dd></div>
      <dt className="breakdown-profit"><span>预估净利润</span><dd>{round2(result.netProfitRmb).toFixed(2)} RMB（{round2(result.netProfitRon).toFixed(2)} RON）</dd></dt>
    </dl></details>}
    {!result && <p className="muted">请填写售价、采购成本及运费参数，并修正无效输入。</p>}
  </Section></>;
}
