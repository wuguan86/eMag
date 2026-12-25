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

const validMode = (value: unknown): value is ProfitSettings['shippingMode'] => value === 'fixed' || value === 'weight' || value === 'volume';
const positive = (value: unknown): value is number => isNonnegative(value) && value > 0;
const percentage = (value: unknown): value is number => isNonnegative(value) && value <= 100;
const rate = (value: unknown): value is number => isNonnegative(value) && value <= 1;
const nullableRate = (value: unknown): value is number | null => value === null || rate(value);
const validFulfillment = (value: unknown): value is ProfitSettings['fulfillmentMode'] => value === 'fbm' || value === 'fbe';
const geniusFeeForPrice = (price: number | null) => price === null ? 3 : price < 40 ? 3 : price < 50 ? 4 : price < 75 ? 5 : 8;

export function ProfitCalculator({ product, suggestedSalePrice = null }: { product: ProductSnapshot | null; suggestedSalePrice?: number | null }) {
  const [exchangeRate, setExchangeRate] = useLocalValue('profit.exchangeRate', defaultProfitSettings.exchangeRate, positive);
  const { market, pageMarket, vatRate, setMarket, setVatRate } = useProfitVat(product?.url ?? '');
  const [commissionOverride, setCommissionOverride] = useLocalValue<number | null>(product ? `commission.${product.productId}` : 'profit.manualCommissionRate', null, nullableRate);
  const matchedCommission = matchCommission(product?.breadcrumbs ?? null);
  const commissionRate = commissionOverride ?? matchedCommission.rate;
  const [fulfillmentMode, setFulfillmentMode] = useLocalValue('profit.fulfillmentMode', defaultProfitSettings.fulfillmentMode, validFulfillment);
  const [fbeFee, setFbeFee] = useLocalValue('profit.fbeLocalFeeRon', 15, isNonnegative);
  const [fbmFee, setFbmFee] = useLocalValue('profit.fbmLocalFeeRon', 0, isNonnegative);
  const [storageFeeRon, setStorageFeeRon] = useLocalValue('profit.storageFeeRon', 0, isNonnegative);
  const [geniusEnabled, setGeniusEnabled] = useLocalValue('profit.geniusEnabled', true, (value): value is boolean => typeof value === 'boolean');
  const [geniusManual, setGeniusManual] = useState(false);
  const [geniusFeeRon, setGeniusFeeRon] = useLocalValue('profit.geniusFeeRon', 3, isNonnegative);
  const [adRate, setAdRate] = useLocalValue('profit.adRate', 0, rate);
  const [returnLossRate, setReturnLossRate] = useLocalValue('profit.returnLossRate', 0.05, rate);
  const [settlementLossRate, setSettlementLossRate] = useLocalValue('profit.settlementLossRate', defaultProfitSettings.settlementLossRate, rate);
  const [smallOrderThresholdRon, setSmallOrderThresholdRon] = useLocalValue('profit.smallOrderThresholdRon', 250, positive);
  const [includeSmallOrderFee, setIncludeSmallOrderFee] = useLocalValue('profit.includeSmallOrderFee', false, (value): value is boolean => typeof value === 'boolean');
  const [shippingMode, setShippingMode] = useLocalValue('profit.shippingMode', 'fixed' as ProfitSettings['shippingMode'], validMode);
  const [shippingRmb, setShippingRmb] = useLocalValue('profit.shippingRmb', 12, isNonnegative);
  const [weightKg, setWeightKg] = useLocalValue<number | null>('profit.weightKg', null, isNullableNonnegative);
  const [productCount, setProductCount] = useLocalValue('profit.productCount', 1, (value): value is number => Number.isInteger(value) && (value as number) > 0);
  const [ratePerKg, setRatePerKg] = useLocalValue<number | null>('profit.ratePerKg', null, isNullableNonnegative);
  const [procurementRmb, setProcurementRmb] = useLocalValue<number | null>(product ? `cost.${product.productId}` : 'profit.manualProcurementRmb', null, isNullableNonnegative);
  const [manualSalePriceRon, setManualSalePriceRon] = useLocalValue<number | null>('profit.manualSalePriceRon', null, isNullableNonnegative);
  const [saleOverride, setSaleOverride] = useState<number | null>(suggestedSalePrice);
  const [manualVoucherBase, setManualVoucherBase] = useState<number | null>(null);
  const [saleRevision, setSaleRevision] = useState(0);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const priceRon = product ? saleOverride ?? product.priceRon : manualSalePriceRon;
  const voucherPriceRon = resolveVoucherPriceRon(product?.priceRon ?? manualVoucherBase, product?.voucher ?? null);
  const currentFee = fulfillmentMode === 'fbe' ? fbeFee : fbmFee;
  const setCurrentFee = fulfillmentMode === 'fbe' ? setFbeFee : setFbmFee;
  const onFbeEstimate = useCallback((fee: number | null) => { if (fulfillmentMode === 'fbe' && fee !== null) setFbeFee(fee); }, [fulfillmentMode, setFbeFee]);
  useEffect(() => { if (geniusEnabled && !geniusManual) setGeniusFeeRon(geniusFeeForPrice(priceRon)); }, [geniusEnabled, geniusManual, priceRon, setGeniusFeeRon]);
  const invalidCost = Object.entries(invalid).some(([key, value]) => value && (key !== 'weight' || shippingMode === 'weight'));
  const result = invalidCost ? null : calculateProfit({ priceRon, procurementRmb, exchangeRate, vatRate, commissionRate, shippingMode,
    shippingRmb, weightKg, productCount, ratePerKg, market, fulfillmentMode, localFeeRon: currentFee, returnLossRate, settlementLossRate,
    smallOrderThresholdRon, includeSmallOrderFee, adRate, geniusEnabled, geniusFeeRon, storageFeeRon });
  const singleItemWeightKg = weightKg === null ? null : weightKg / productCount;
  const smallOrder = priceRon !== null && priceRon > 0 && priceRon < smallOrderThresholdRon;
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
      <NumberField label="计费重量（总重）" value={weightKg} suffix="kg" positive allowEmpty onCommit={setWeightKg} onValidity={validity('weight')}/>
      <NumberField label="商品个数" value={productCount} positive integer onCommit={(value) => { if (value !== null) setProductCount(value); }} onValidity={validity('quantity')}/>
      {shippingMode === 'weight' ? <NumberField label="每公斤运费" value={ratePerKg} suffix="RMB/kg" allowEmpty onCommit={setRatePerKg} onValidity={validity('rate')}/>
        : <NumberField label={shippingMode === 'volume' ? '体积运费' : '单件运费'} value={shippingRmb} suffix="RMB" onCommit={(value) => { if (value !== null) setShippingRmb(value); }} onValidity={validity('shipping')}/>}
      <div className="field"><label>单件头程</label><output className="profit-output">{shippingMode === 'weight' && weightKg !== null && ratePerKg !== null ? `${round2(weightKg * ratePerKg / productCount).toFixed(2)} RMB` : shippingMode !== 'weight' ? `${round2(shippingRmb).toFixed(2)} RMB` : '—'}</output></div>
    </div></div>
    <div className="profit-group"><h3>模块 ② 尾程费用</h3><div className="form-grid"><div className="field"><label htmlFor="fulfillment-mode">履约模式</label><select id="fulfillment-mode" value={fulfillmentMode} onChange={(event) => setFulfillmentMode(event.target.value as ProfitSettings['fulfillmentMode'])}><option value="fbe">官方仓 FBE</option><option value="fbm">自发货 (FBM)</option></select></div>
      <NumberField key={fulfillmentMode} label={fulfillmentMode === 'fbe' ? 'FBE 配送费' : '当地运费'} value={currentFee} suffix="RON" onCommit={(value) => { if (value !== null) setCurrentFee(value); }} onValidity={validity('localFee')}/>
      <NumberField label="月仓储预估费" value={storageFeeRon} suffix="RON" onCommit={(value) => { if (value !== null) setStorageFeeRon(value); }} onValidity={validity('storage')}/>
    </div><EasyboxFields key={product?.productId ?? 'manual'} productId={product?.productId ?? 'manual'} weightKg={invalid.weight || invalid.quantity ? null : singleItemWeightKg} onFbeEstimate={onFbeEstimate}/></div>
    <div className="profit-group"><h3>模块 ③ 平台相关费用</h3><div className="form-grid">
      <NumberField key={commissionOverride === null ? 'auto' : 'manual'} label="平台佣金率" value={round2(commissionRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setCommissionOverride(value / 100); }} onValidity={validity('commission')}/>
      <NumberField label="广告费率" value={round2(adRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setAdRate(value / 100); }} onValidity={validity('ad')}/>
      <div className="field"><label htmlFor="genius-enabled">Genius 佣金</label><select id="genius-enabled" value={geniusEnabled ? 'on' : 'off'} onChange={(event) => { setGeniusEnabled(event.target.value === 'on'); setGeniusManual(false); }}><option value="on">开启</option><option value="off">关闭</option></select></div>
      {geniusEnabled && <NumberField label="Genius 费用" value={geniusFeeRon} suffix="RON" onCommit={(value) => { if (value !== null) { setGeniusFeeRon(value); setGeniusManual(true); } }} onValidity={validity('genius')}/>}
      <NumberField label="结汇损耗" value={round2(settlementLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setSettlementLossRate(value / 100); }} onValidity={validity('settlement')}/>
      <NumberField label="退货损耗率" value={round2(returnLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setReturnLossRate(value / 100); }} onValidity={validity('returnLoss')}/>
    </div><div className={smallOrder ? 'notice amber small-order' : 'notice small-order'}><label><input type="checkbox" checked={includeSmallOrderFee} onChange={(event) => setIncludeSmallOrderFee(event.target.checked)}/>计入小额订单附加费（低于门槛加收 2%）</label><NumberField label="小额订单门槛" value={smallOrderThresholdRon} suffix="RON" positive onCommit={(value) => { if (value !== null) setSmallOrderThresholdRon(value); }} onValidity={validity('threshold')}/></div>
      <p className="commission-hint">佣金与广告按不含税售价计提。{commissionOverride === null ? matchedCommission.category ? `已按类目自动匹配 · ${matchedCommission.category}` : '未匹配类目，采用 16% 参考值' : <button className="text-button" onClick={() => setCommissionOverride(null)}>恢复类目匹配</button>}</p>
    </div>
    {result && <details className="formula"><summary>查看费用明细</summary><dl className="profit-breakdown">
      <div><dt>不含税售价</dt><dd>{round2((priceRon ?? 0) / (1 + vatRate)).toFixed(2)} RON</dd></div>
      <div><dt>平台佣金</dt><dd>{round2(result.commissionRon).toFixed(2)} RON</dd></div>
      <div><dt>广告费</dt><dd>{round2(result.adFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>Genius 费用</dt><dd>{round2(result.geniusFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>FBE / 当地运费</dt><dd>{round2(result.localFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>仓储费用</dt><dd>{round2(result.storageFeeRon).toFixed(2)} RON</dd></div>
      <div><dt>结汇损耗</dt><dd>{round2(result.settlementLossRmb).toFixed(2)} RMB</dd></div>
      <div><dt>退货损耗</dt><dd>{round2(result.returnLossRmb).toFixed(2)} RMB</dd></div>
    </dl></details>}
    {!result && <p className="muted">请填写售价、采购成本及运费参数，并修正无效输入。</p>}
  </Section></>;
}
