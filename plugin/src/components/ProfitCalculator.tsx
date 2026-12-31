import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { EmagCurrency, ProductSnapshot, ProfitSettings } from '../types';
import { calculateProfit, defaultProfitSettings, findMaximumProcurementRmb, minimumPrice, round2 } from '../utils/profit';
import { isNonnegative, isNullableNonnegative, useLocalValue } from '../storage/hooks';
import { batchLocalUpdates } from '../storage/localStore';
import { clearPackageDimensions } from '../storage/packageDimensions';
import { CollapsibleGroup, NumberField, Section } from './Fields';
import { FulfillmentEstimate, PackageFields } from './PackageFields';
import { ShippingTotalField } from './ShippingTotalField';
import { usePackageMeasurements } from './usePackageMeasurements';
import { ProfitResultCard } from './ProfitResultCard';
import { useProfitVat } from './useProfitVat';
import { matchCommission } from '../config/commissionRules';
import { formatVoucherSummary, resolveVoucherPriceRon } from '../utils/voucher';
import profitStyles from './profit.css?inline';
import { ProductReferenceBar } from './ProductReferenceBar';
import { geniusFeeForPrice } from '../config/geniusRates';
import { estimateStorageFeeRon } from '../config/fbeRates';
import { emagMarketFromUrl, marketCurrencies } from '../utils/emagMarket';

const validMode = (value: unknown): value is ProfitSettings['shippingMode'] => value === 'fixed' || value === 'weight' || value === 'volume';
const positive = (value: unknown): value is number => isNonnegative(value) && value > 0;
const validStorageMonth = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 12);
const percentage = (value: unknown): value is number => isNonnegative(value) && value <= 100;
const rate = (value: unknown): value is number => isNonnegative(value) && value <= 1;
const nullableRate = (value: unknown): value is number | null => value === null || rate(value);
const batchTotal = (unit: number | null, count: number) => unit === null ? null : Number((unit * count).toPrecision(12));

export function ProfitCalculator({ product, suggestedSalePrice = null }: { product: ProductSnapshot | null; suggestedSalePrice?: number | null }) {
  const productMarket = emagMarketFromUrl(product?.url ?? '') ?? 'RO';
  const { market, vatRate, setMarket, setVatRate } = useProfitVat(product?.url ?? '');
  const calculationMarket = product ? productMarket : market;
  const currency: EmagCurrency = product?.pagePrice?.currency === 'BGN' && calculationMarket === 'BG' ? 'BGN' : marketCurrencies[calculationMarket];
  const productKey = product ? `emag:${calculationMarket}:${product.productId}` : null;
  // 沿用已保存的初始包装尺寸键，重置时直接清空其中的值。
  const packageId = `${productKey ?? 'manual'}:0`;
  const [exchangeRate, setExchangeRate] = useLocalValue(currency === 'RON' ? 'profit.exchangeRate' : `profit.${currency}.exchangeRate`, defaultProfitSettings.exchangeRate, positive);
  const [commissionOverride, setCommissionOverride] = useLocalValue<number | null>(product
    ? calculationMarket === 'RO' ? `commission.${product.productId}` : `commission.${productKey}`
    : 'profit.manualCommissionRate', null, nullableRate);
  const matchedCommission = calculationMarket === 'RO' ? matchCommission(product?.breadcrumbs ?? null, product?.categoryLeafId ?? null) : null;
  const commissionRate = commissionOverride ?? matchedCommission?.rate ?? defaultProfitSettings.commissionRate;
  const [savedFbeFee, setSavedFbeFee] = useLocalValue<number | null>(currency === 'RON' ? 'profit.fbeLocalFeeRon' : `profit.${currency}.fbeLocalFee`, currency === 'RON' ? 15 : 0, isNullableNonnegative);
  const [storageFeeRon, setStorageFeeRon, storageFeeLoading] = useLocalValue(currency === 'RON' ? 'profit.storageFeeRon' : `profit.${currency}.storageFee`, 0, isNonnegative);
  const [storageFeeManual, setStorageFeeManual, storageFeeManualLoading] = useLocalValue<boolean | null>(
    currency === 'RON' ? 'profit.storageFeeManual' : `profit.${currency}.storageFeeManual`, null, (value): value is boolean | null => value === null || typeof value === 'boolean',
  );
  const [selectedStorageMonth, setSelectedStorageMonth] = useLocalValue('profit.storageNaturalMonth', null, validStorageMonth);
  const [storageAgeDays, setStorageAgeDays] = useLocalValue<number | null>('profit.storageAgeDays', 30, (value): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 0));
  const [geniusEnabled, setGeniusEnabled] = useLocalValue('profit.geniusEnabled', true, (value): value is boolean => typeof value === 'boolean');
  const [geniusFeeRon, setGeniusFeeRon] = useLocalValue(currency === 'RON' ? 'profit.geniusFeeRon' : `profit.${currency}.geniusFee`, currency === 'RON' ? 3 : 0, isNonnegative);
  const [adRate, setAdRate] = useLocalValue('profit.adRate', 0, rate);
  const [returnLossRate, setReturnLossRate] = useLocalValue('profit.returnLossRate', 0.05, rate);
  const [settlementLossRate, setSettlementLossRate] = useLocalValue('profit.settlementLossRate', defaultProfitSettings.settlementLossRate, rate);
  const [shippingMode, setShippingMode] = useLocalValue('profit.shippingMode', defaultProfitSettings.shippingMode, validMode);
  const [shippingRmb, setShippingRmb] = useLocalValue<number | null>('profit.shippingRmb', defaultProfitSettings.shippingRmb, isNullableNonnegative);
  const [manualWeightKg, setManualWeightKg] = useLocalValue<number | null>('profit.weightKg', null, isNullableNonnegative);
  const [productCount, setProductCount] = useLocalValue('profit.productCount', defaultProfitSettings.productCount, (value): value is number => Number.isInteger(value) && (value as number) > 0);
  const [ratePerKg, setRatePerKg] = useLocalValue<number | null>('profit.ratePerKg', null, isNullableNonnegative);
  const [ratePerM3, setRatePerM3] = useLocalValue<number | null>('profit.ratePerM3', null, isNullableNonnegative);
  const [manualVolumeM3, setManualVolumeM3] = useLocalValue<number | null>('profit.totalVolumeM3', null, isNullableNonnegative);
  const [procurementRmb, setProcurementRmb] = useLocalValue<number | null>(product ? `cost.${calculationMarket === 'RO' ? product.productId : productKey}` : 'profit.manualProcurementRmb', null, isNullableNonnegative);
  const [manualSalePriceRon, setManualSalePriceRon] = useLocalValue<number | null>(currency === 'RON' ? 'profit.manualSalePriceRon' : `profit.${currency}.manualSalePrice`, null, isNullableNonnegative);
  const [saleOverride, setSaleOverride] = useState<number | null>(suggestedSalePrice);
  const [manualVoucherBase, setManualVoucherBase] = useState<number | null>(null);
  const [saleRevision, setSaleRevision] = useState(0);
  const [targetMargin, setTargetMargin] = useState('20');
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const validCollapsed = (value: unknown): value is boolean => typeof value === 'boolean';
  const [targetCollapsed, setTargetCollapsed] = useLocalValue('profit.collapsed.target', false, validCollapsed);
  const [baseCollapsed, setBaseCollapsed] = useLocalValue('profit.collapsed.base', false, validCollapsed);
  const [packageCollapsed, setPackageCollapsed] = useLocalValue('profit.collapsed.package', false, validCollapsed);
  const [shippingCollapsed, setShippingCollapsed] = useLocalValue('profit.collapsed.shipping', false, validCollapsed);
  const [fulfillmentCollapsed, setFulfillmentCollapsed] = useLocalValue('profit.collapsed.fulfillment', false, validCollapsed);
  const [storageCollapsed, setStorageCollapsed] = useLocalValue('profit.collapsed.storage', true, validCollapsed);
  const [platformCollapsed, setPlatformCollapsed] = useLocalValue('profit.collapsed.platform', true, validCollapsed);
  const [resetVersion, setResetVersion] = useState(0);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  const productPrice = calculationMarket === productMarket
    ? product?.pagePrice?.currency === currency ? product.pagePrice.amount : productMarket === 'RO' ? product?.priceRon ?? null : null
    : null;
  const priceRon = product ? saleOverride ?? productPrice : manualSalePriceRon;
  const voucherPriceRon = resolveVoucherPriceRon(productPrice ?? manualVoucherBase, product?.voucher ?? null);
  const measurements = usePackageMeasurements(packageId, invalid);
  const { volumeM3: packageVolumeM3, weightKg: unitWeightKg } = measurements;
  const estimatedWeightKg = invalid.quantity ? null : batchTotal(unitWeightKg, productCount);
  const estimatedVolumeM3 = invalid.quantity ? null : batchTotal(packageVolumeM3, productCount);
  const weightKg = manualWeightKg ?? estimatedWeightKg;
  const totalVolumeM3 = manualVolumeM3 ?? estimatedVolumeM3;
  // 规格齐全时直接查表，避免把某个商品的估算费写成其他商品的默认费用。
  const useFbeTable = calculationMarket === 'RO' && unitWeightKg !== null && packageVolumeM3 !== null;
  const fbeFee = useFbeTable ? measurements.fbeFeeRon : savedFbeFee;
  const setFbeFee = useFbeTable ? measurements.setFbeFeeRon : setSavedFbeFee;
  // 兼容已保存的自然月，未手动选择时按系统当前月份匹配季节。
  const storageMonth = selectedStorageMonth ?? new Date().getMonth() + 1;
  const storageEstimate = calculationMarket === 'RO' ? estimateStorageFeeRon(packageVolumeM3, storageAgeDays, storageMonth) : null;
  const storageEstimateHint = packageVolumeM3 === null ? '填写商品包装尺寸后自动估算体积与仓储费'
    : `单件体积 ${(packageVolumeM3 * 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 0 })} cm³ · 每批入仓前 30 天免仓储费，超 30 天开始计费`;
  useEffect(() => { if (geniusEnabled && currency === 'RON') setGeniusFeeRon(geniusFeeForPrice(priceRon)); }, [geniusEnabled, currency, priceRon, setGeniusFeeRon]);
  useEffect(() => {
    if (!storageFeeLoading && !storageFeeManualLoading && storageFeeManual === null) setStorageFeeManual(storageFeeRon > 0);
  }, [storageFeeLoading, storageFeeManualLoading, storageFeeManual, storageFeeRon, setStorageFeeManual]);
  useEffect(() => {
    if (storageFeeManual === false && storageEstimate !== null) setStorageFeeRon(storageEstimate);
  }, [storageEstimate, storageFeeManual, setStorageFeeRon]);
  const activeShippingFields = shippingMode === 'weight' ? ['weight', 'rate']
    : shippingMode === 'volume' ? ['totalVolume', 'volumeRate'] : ['fixedShipping'];
  const invalidShipping = invalid.quantity || activeShippingFields.some((key) => invalid[key]);
  const invalidCost = invalid.cost || invalid.sale || invalid.localFee || invalid.unitWeight || invalid.length || invalid.width || invalid.height;
  const singleShippingRmb = invalidShipping ? null : shippingMode === 'weight' && weightKg !== null && ratePerKg !== null
    ? weightKg * ratePerKg / productCount
    : shippingMode === 'volume' && totalVolumeM3 !== null && ratePerM3 !== null
      ? totalVolumeM3 * ratePerM3 / productCount
      : shippingMode === 'fixed' && shippingRmb !== null ? shippingRmb / productCount : null;
  const settings = { exchangeRate, vatRate, commissionRate, shippingMode: 'fixed' as const,
    weightKg, productCount, ratePerKg, market: calculationMarket, currency, fulfillmentMode: 'fbe' as const, localFeeRon: fbeFee ?? 0, returnLossRate, settlementLossRate,
    adRate, geniusEnabled, geniusFeeRon, storageFeeRon };
  const result = invalidCost || singleShippingRmb === null || fbeFee === null ? null : calculateProfit({ ...settings, shippingRmb: singleShippingRmb, priceRon, procurementRmb });
  const maximumProcurementRmb = result && singleShippingRmb !== null && priceRon !== null && Number.isFinite(Number(targetMargin))
    ? findMaximumProcurementRmb({ ...settings, shippingRmb: singleShippingRmb, priceRon, procurementRmb: 0 }, Number(targetMargin) / 100) : null;
  const minimumSalePrice = result ? minimumPrice({ ...settings, shippingRmb: singleShippingRmb ?? 0, priceRon, procurementRmb }, geniusEnabled, Number(targetMargin)) : null;
  const breakdownRef = useRef<HTMLDetailsElement>(null);
  const showBreakdown = () => {
    setBreakdownOpen(true);
    requestAnimationFrame(() => {
      breakdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };
  const percentAmount = (value: number) => `≈ ${round2((priceRon ?? 0) / (1 + vatRate) * value).toFixed(2)} ${currency}`;
  const costAmount = (value: number) => `−${round2(value).toFixed(2)} ${currency}`;
  const compactNumber = (value: number | null) => value === null ? '—' : String(round2(value)).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  const localAmount = (value: number | null, unit: string) => value === null ? `— ${unit}` : `${round2(value).toFixed(2)} ${unit}`;
  const validity = (key: string) => (valid: boolean) => setInvalid((current) => ({ ...current, [key]: !valid }));
  const applySalePrice = (value: number | null) => {
    if (product) setSaleOverride(value); else setManualSalePriceRon(value);
    setSaleRevision((revision) => revision + 1);
    setInvalid((current) => ({ ...current, sale: false }));
  };
  const resetCurrentProduct = () => {
    setSaleOverride(null);
    setManualVoucherBase(null);
    setResetVersion((value) => value + 1);
    setInvalid({});
    batchLocalUpdates(() => {
      if (!product) setManualSalePriceRon(null);
      setProcurementRmb(null);
      setCommissionOverride(null);
      setShippingMode(defaultProfitSettings.shippingMode);
      setProductCount(defaultProfitSettings.productCount);
      setShippingRmb(null);
      setManualWeightKg(null);
      measurements.setActualWeightKg(null);
      setRatePerKg(null);
      setRatePerM3(null);
      setManualVolumeM3(null);
      measurements.setFbeFeeRon(null);
      setSavedFbeFee(null);
      clearPackageDimensions(packageId);
      if (calculationMarket === 'RO' && storageFeeManual === false) setStorageFeeRon(0);
    });
  };
  return <><style>{profitStyles}</style><Section title="利润计算" action={<div className="profit-heading-actions"><span className="muted">{product ? '失焦或按 Enter 更新' : '手动输入商品售价与成本'}</span><button type="button" className="reset-product" onClick={resetCurrentProduct}><RotateCcw size={11}/>重置当前商品</button></div>}>
    {product && <ProductReferenceBar product={product}/>}
    <ProfitResultCard result={result} onShowBreakdown={showBreakdown}/>
    {result && <CollapsibleGroup title="目标利润采购价反推" summary={`最高 ¥${maximumProcurementRmb?.toFixed(2) ?? '—'} · 最低 ${minimumSalePrice?.toFixed(2) ?? '—'}`} collapsed={targetCollapsed} onToggle={setTargetCollapsed}><div className="form-grid">
      <NumberField label="目标含税净利率" value={Number(targetMargin)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setTargetMargin(String(value)); }}/>
      <div className="field"><label>最高采购价</label><output className="profit-output">{maximumProcurementRmb === null ? '当前条件不可达' : `${maximumProcurementRmb.toFixed(2)} RMB`}</output></div>
      <div className="field"><label>最低目标售价</label><output className="profit-output">{minimumSalePrice === null ? '当前条件不可达' : `${minimumSalePrice.toFixed(2)} ${currency}`}</output></div>
      <p className="helper profit-full-row">按人民币净利润 ÷ 当地含税销售收入计算；采购价按分向下取整并代回公式验证。</p>
    </div></CollapsibleGroup>}
    <CollapsibleGroup key={`base:${resetVersion}`} title="基础定价与成本" summary={`${localAmount(priceRon, currency)} / 成本 ¥${compactNumber(procurementRmb)}`} collapsed={baseCollapsed} onToggle={setBaseCollapsed}><div className="form-grid">
      <div className="field"><label htmlFor="profit-market">VAT 参考站点</label><select id="profit-market" value={market} onChange={(event) => { setMarket(event.target.value as ProfitSettings['market']); setInvalid((state) => ({ ...state, vat: false })); }}><option value="RO">RO（RON）</option><option value="HU">HU（HUF）</option><option value="BG">BG（EUR）</option></select><p className="helper">本币金额按 {currency} 输入，1 {currency} 折合人民币的汇率由你填写。VAT 仅供参考。</p></div>
      <NumberField key={market} label="VAT 税率" value={round2(vatRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null && percentage(value)) setVatRate(value / 100); }} onValidity={validity('vat')}/>
      <NumberField label={`汇率 · 1 ${currency} = ?`} value={exchangeRate} suffix="RMB" positive onCommit={(value) => { if (value !== null) setExchangeRate(value); }} onValidity={validity('exchange')}/>
      <NumberField key={saleRevision} label="销售价" value={priceRon} suffix={currency} positive onCommit={(value) => { if (value !== priceRon) setManualVoucherBase(value); if (product) setSaleOverride(value); else setManualSalePriceRon(value); }} onValidity={validity('sale')}/>
      <div className="field"><label>不含税售价</label><output className="profit-output">{priceRon && priceRon > 0 ? `${round2(priceRon / (1 + vatRate)).toFixed(2)} ${currency}` : '—'}</output></div>
      <NumberField label="采购成本" value={procurementRmb} suffix="RMB" allowEmpty onCommit={setProcurementRmb} onValidity={validity('cost')}/>
      {product?.voucher && <div className="voucher-promotion"><div className="voucher-summary"><span className="badge voucher-discount">{formatVoucherSummary(product.voucher)}</span><span className="voucher-source" role="img" aria-label="促销券原文" title={product.voucher.label}>?</span></div><div className="voucher-actions">{voucherPriceRon !== null ? <><strong>{product.voucher.discountedPriceRon === voucherPriceRon ? '页面券后价' : '预估券后价'} {round2(voucherPriceRon).toFixed(2)} RON</strong><button className="voucher-apply" type="button" onClick={() => applySalePrice(voucherPriceRon)}>按券后价试算</button></> : <span className="muted">请在商品页核对优惠条件。</span>}</div></div>}
    </div></CollapsibleGroup>
    <CollapsibleGroup key={`package:${packageId}:${resetVersion}`} title="商品与包装"
      summary={[`${productCount} 件`, unitWeightKg !== null && `${unitWeightKg} kg/件`, packageVolumeM3 !== null && `${measurements.dimensions.map(({ value }) => value).join('×')} cm`].filter(Boolean).join(' · ')}
      collapsed={packageCollapsed} onToggle={setPackageCollapsed}>
      <PackageFields measurements={measurements} productCount={productCount} setProductCount={setProductCount} validity={validity}/>
    </CollapsibleGroup>
    <CollapsibleGroup key={`shipping:${resetVersion}`} title="模块 ① 头程费用" summary={localAmount(singleShippingRmb, 'RMB')} collapsed={shippingCollapsed} onToggle={setShippingCollapsed}><div className="form-grid shipping-fields"><div className="field"><label htmlFor="shipping-mode">头程计费</label><select id="shipping-mode" value={shippingMode} onChange={(event) => {
      setShippingMode(event.target.value as ProfitSettings['shippingMode']);
      setInvalid((current) => ({ ...current, weight: false, rate: false, totalVolume: false, volumeRate: false, fixedShipping: false }));
    }}><option value="weight">按重量</option><option value="volume">按体积</option><option value="fixed">一口价</option></select></div>
      {shippingMode === 'weight' && <>
        <ShippingTotalField mode="weight" estimate={estimatedWeightKg} manual={manualWeightKg} onCommit={setManualWeightKg} onValidity={validity('weight')}/>
        <NumberField label="每公斤运费" value={ratePerKg} suffix="RMB/kg" allowEmpty onCommit={setRatePerKg} onValidity={validity('rate')}/>
      </>}
      {shippingMode === 'volume' && <>
        <ShippingTotalField mode="volume" estimate={estimatedVolumeM3} manual={manualVolumeM3} onCommit={setManualVolumeM3} onValidity={validity('totalVolume')}/>
        <NumberField label="每立方米运费" value={ratePerM3} suffix="RMB/m³" allowEmpty onCommit={setRatePerM3} onValidity={validity('volumeRate')}/>
      </>}
      {shippingMode === 'fixed' && <NumberField label="包干总运费" value={shippingRmb} suffix="RMB" allowEmpty onCommit={setShippingRmb} onValidity={validity('fixedShipping')}/>}
      <div className={shippingMode === 'fixed' ? 'shipping-fixed-result' : 'field'}><label>单件头程</label><output className="profit-output">{singleShippingRmb === null ? '—' : `${round2(singleShippingRmb).toFixed(2)} RMB`}</output></div>
    </div></CollapsibleGroup>
    <CollapsibleGroup key={`fulfillment:${resetVersion}`} title="模块 ② 尾程费用" summary={`FBE ${localAmount(fbeFee, currency)}`} collapsed={fulfillmentCollapsed} onToggle={setFulfillmentCollapsed}><div className="form-grid fulfillment-fields">
      <NumberField label="FBE 履约费" value={fbeFee} suffix={currency} allowEmpty onCommit={setFbeFee} onValidity={validity('localFee')}/>
      <FulfillmentEstimate measurements={measurements} market={calculationMarket}/>
    </div></CollapsibleGroup>
    <CollapsibleGroup title="模块 ③ 仓库管理" summary={`${storageAgeDays ?? '—'}天 · ${localAmount(storageFeeRon, currency)}`} collapsed={storageCollapsed} onToggle={setStorageCollapsed}><div className="form-grid">
      <div className="field">
        <label htmlFor="storage-season">仓储季节</label>
        <select id="storage-season" value={storageMonth <= 9 ? 1 : 10} onChange={(event) => setSelectedStorageMonth(Number(event.target.value))}>
          <option value={1}>淡季（1–9 月）</option>
          <option value={10}>旺季（10–12 月）</option>
        </select>
      </div>
      <NumberField label="预计在仓天数" value={storageAgeDays} suffix="天" allowEmpty integer onCommit={setStorageAgeDays} onValidity={validity('storageAge')}/>
      <div className="profit-full-row"><NumberField label="预计仓储费" value={storageFeeRon} suffix={currency} onCommit={(value) => { if (value !== null) { setStorageFeeRon(value); setStorageFeeManual(true); } }} onValidity={validity('storage')}/>
        <p className="helper storage-hint"><span>{currency === 'RON' ? storageEstimateHint : '该站点仓储费率未核实，请手动填写。'}</span>
          {storageFeeManual && <><span className="storage-hint-separator">·</span><button className="text-button" type="button" onClick={() => setStorageFeeManual(false)}>恢复自动估算</button></>}
        </p>
      </div>
    </div></CollapsibleGroup>
    <CollapsibleGroup title="模块 ④ 平台相关费用" summary={`佣金${compactNumber(commissionRate * 100)}% · Genius ${geniusEnabled ? compactNumber(geniusFeeRon) : '关闭'}`} collapsed={platformCollapsed} onToggle={setPlatformCollapsed}><div className="form-grid">
      <div><NumberField key={`${commissionOverride === null ? 'auto' : 'manual'}:${resetVersion}`} label="平台佣金率" value={round2(commissionRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setCommissionOverride(value / 100); }} onValidity={validity('commission')}/><small className="percentage-amount">{percentAmount(commissionRate)}</small></div>
      <div><NumberField label="广告费率" value={round2(adRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setAdRate(value / 100); }} onValidity={validity('ad')}/><small className="percentage-amount">{percentAmount(adRate)}</small></div>
      <div className="field"><label htmlFor="genius-enabled">Genius 佣金</label><select id="genius-enabled" value={geniusEnabled ? 'on' : 'off'} onChange={(event) => setGeniusEnabled(event.target.value === 'on')}><option value="on">开启</option><option value="off">关闭</option></select></div>
      {geniusEnabled && <><NumberField label={currency === 'RON' ? 'Genius 费用' : 'Genius 费用（手动）'} value={geniusFeeRon} suffix={currency} onCommit={(value) => { if (value !== null) setGeniusFeeRon(value); }} onValidity={validity('genius')}/><p className="helper profit-full-row genius-hint">{currency === 'RON' ? 'RON 参考费，多件合单可能升档。' : '该站点费用未核实，请手动填写或关闭此项。'}</p></>}
      <div><NumberField label="结汇损耗率" value={round2(settlementLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setSettlementLossRate(value / 100); }} onValidity={validity('settlement')}/><small className="percentage-amount">≈ {round2(result?.settlementLossRmb ?? 0).toFixed(2)} RMB</small></div>
      <div><NumberField label="退货损耗率" value={round2(returnLossRate * 100)} suffix="%" max={100} onCommit={(value) => { if (value !== null) setReturnLossRate(value / 100); }} onValidity={validity('returnLoss')}/><small className="percentage-amount">≈ {round2(result?.returnLossRmb ?? 0).toFixed(2)} RMB</small></div>
      <p className="commission-hint">佣金与广告按不含税售价计提。结汇损耗按扣完平台费后的净回款估算，退货损耗按含税售价估算。{commissionOverride === null
        ? matchedCommission === null ? '该站点暂缺类目费率，16% 仅作试算默认值，请按合同修改。'
          : matchedCommission.categoryId !== null ? `已匹配参考佣金 ${round2(matchedCommission.rate * 100)}%（可按合同修改） · ${matchedCommission.category}` : '未匹配罗马尼亚站类目，16% 仅作试算默认值，请按合同修改。'
        : <>当前佣金率为手动值 <button className="text-button" type="button" onClick={() => setCommissionOverride(null)}>恢复类目匹配</button></>}</p>
    </div></CollapsibleGroup>
    {result && <details ref={breakdownRef} open={breakdownOpen} className="formula">
      <summary onClick={(event) => { event.preventDefault(); setBreakdownOpen((open) => !open); }}>
        {breakdownOpen ? '收起费用明细' : '查看费用明细'}
      </summary>
      <div className="cost-visual" aria-label="成本占比"><div className="cost-stack">
        {[
          ['procurement', (procurementRmb ?? 0), '#315fbd'], ['freight', result.shippingRmb, '#5479cb'], ['fbe', result.localFeeRon * exchangeRate, '#7795d4'],
          ['storage', result.storageFeeRon * exchangeRate, '#97addd'], ['commission', result.commissionRon * exchangeRate, '#c2a257'],
          ['ad', result.adFeeRon * exchangeRate, '#d99a50'], ['genius', result.geniusFeeRon * exchangeRate, '#ba7891'],
          ['settlement', result.settlementLossRmb, '#7f91ae'], ['returns', result.returnLossRmb, '#7ca68e'],
        ].map(([name, amount, color]) => Number(amount) > 0 && <span key={String(name)} style={{ flexGrow: Number(amount), backgroundColor: String(color) }} title={`${name}: ${round2(Number(amount)).toFixed(2)} RMB`}/>)}
      </div><div className="cost-legend"><span>采购</span><span>头程</span><span>FBE</span><span>仓储</span><span>佣金</span><span>广告</span><span>Genius</span><span>结汇</span><span>退货</span></div></div>
      <dl className="profit-breakdown">
      <dt className="breakdown-heading">收入</dt>
      <div><dt>含税售价</dt><dd>{round2(priceRon ?? 0).toFixed(2)} {currency}</dd></div>
      <div><dt>VAT 税额</dt><dd>{costAmount(result.vatRon)}</dd></div>
      <div><dt>不含税售价</dt><dd>{round2((priceRon ?? 0) / (1 + vatRate)).toFixed(2)} {currency}</dd></div>
      <dt className="breakdown-heading">成本与支出</dt>
      <div><dt>商品采购成本</dt><dd>{round2(procurementRmb ?? 0).toFixed(2)} RMB · {costAmount((procurementRmb ?? 0) / exchangeRate)}</dd></div>
      <div><dt>单件头程</dt><dd>{round2(result.shippingRmb).toFixed(2)} RMB · {costAmount(result.shippingRmb / exchangeRate)}</dd></div>
      <div><dt>FBE 履约费</dt><dd>{costAmount(result.localFeeRon)}</dd></div>
      <div><dt>仓储费（{storageAgeDays ?? '—'}天 · {storageMonth <= 9 ? '淡季' : '旺季'}）</dt><dd>{costAmount(result.storageFeeRon)}</dd></div>
      <div><dt>平台佣金（{round2(commissionRate * 100)}%）</dt><dd>{costAmount(result.commissionRon)}</dd></div>
      <div><dt>广告费（{round2(adRate * 100)}%）</dt><dd>{costAmount(result.adFeeRon)}</dd></div>
      <div><dt>Genius 费用</dt><dd>{costAmount(result.geniusFeeRon)}</dd></div>
      <div><dt>结汇损耗（{round2(settlementLossRate * 100)}%）</dt><dd>{costAmount(result.settlementLossRmb / exchangeRate)}</dd></div>
      <div><dt>退货损耗（{round2(returnLossRate * 100)}%）</dt><dd>{costAmount(result.returnLossRmb / exchangeRate)}</dd></div>
      <dt className="breakdown-profit"><span>预估净利润</span><dd>{round2(result.netProfitRmb).toFixed(2)} RMB（{round2(result.netProfitRon).toFixed(2)} {currency}）</dd></dt>
      </dl></details>}
    {!result && <p className="muted">请填写售价、采购成本、头程费用和 FBE 履约费，并修正无效输入。</p>}
  </Section></>;
}
