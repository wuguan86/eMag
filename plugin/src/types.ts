import type { materialOptions } from './utils/gpsrMaterials';

export type ProductField = 'title' | 'imageUrl' | 'priceRon' | 'sellerName' | 'otherOfferCount';
export type ProductMetadataField = 'brandName' | 'breadcrumbs' | 'categoryLeafId' | 'lowestOtherOfferRon';
export type ProductDataField = ProductField | ProductMetadataField | 'voucher' | 'pagePrice' | 'isGenius'
  | 'reviewActivity' | 'productRating' | 'newOfferSellers' | 'lowestNewOffer' | 'offersCollapsed' | 'offerDrawerLoaded' | 'refurbishedOffer';

export type EmagCurrency = 'RON' | 'BGN' | 'HUF' | 'EUR';
export interface EmagPrice { amount: number; currency: EmagCurrency }
export interface EmagOfferSeller { name: string | null; price: EmagPrice | null; delivery: string | null; sellerType?: 'primary' | 'third-party' }
export interface EmagReviewActivity { latestDate: string | null; recentCount: number | null; incomplete: boolean }
export interface EmagProductRating { score: number | null; reviewCount: number | null; recommendationPercent: number | null }
export interface EmagRefurbishedOffer { available: boolean; startingPrice: EmagPrice | null }

export interface ProductVoucher {
  label: string;
  discountedPriceRon?: number;
  discount: { kind: 'percent' | 'fixed'; amount: number; minimumRon?: number; aboveMinimum?: boolean } | null;
}

export interface ProductSnapshot {
  productId: string;
  url: string;
  title: string | null;
  imageUrl: string | null;
  priceRon: number | null;
  sellerName: string | null;
  isEmagSeller: boolean | null;
  otherOfferCount: number | null;
  brandName: string | null;
  breadcrumbs: string[] | null;
  categoryLeafId?: number | null;
  lowestOtherOfferRon: number | null;
  pagePrice?: EmagPrice | null;
  isGenius?: boolean | null;
  reviewActivity?: EmagReviewActivity | null;
  productRating?: EmagProductRating | null;
  newOfferSellers?: EmagOfferSeller[] | null;
  lowestNewOffer?: EmagPrice | null;
  offersCollapsed?: boolean | null;
  offerDrawerLoaded?: boolean | null;
  refurbishedOffer?: EmagRefurbishedOffer | null;
  voucher?: ProductVoucher | null;
  sources: Partial<Record<ProductDataField, string>>;
  missingFields: ProductField[];
  capturedAt: number;
}

export interface ProfitSettings {
  exchangeRate: number;
  vatRate: number;
  commissionRate: number;
  shippingMode: 'fixed' | 'weight' | 'volume';
  shippingRmb: number;
  weightKg: number | null;
  productCount: number;
  ratePerKg: number | null;
  market: 'RO' | 'HU' | 'BG';
  currency?: EmagCurrency;
  fulfillmentMode: 'fbm' | 'fbe';
  localFeeRon: number;
  settlementLossRate: number;
  adRate?: number;
  geniusEnabled?: boolean;
  geniusFeeRon?: number;
  storageFeeRon?: number;
  returnLossRate?: number;
}

export interface ProfitInput extends ProfitSettings {
  priceRon: number | null;
  procurementRmb: number | null;
}

export interface ProfitResult {
  currency: EmagCurrency;
  netProfitRmb: number;
  netProfitRon: number;
  marginPercent: number;
  grossMarginPercent: number;
  roiPercent: number | null;
  breakEvenPriceRon: number | null;
  shippingRmb: number;
  vatRon: number;
  commissionRon: number;
  localFeeRon: number;
  adFeeRon: number;
  geniusFeeRon: number;
  storageFeeRon: number;
  clearanceFeeRon: number;
  returnLossRmb: number;
  settlementLossRmb: number;
  netRemittanceRmb: number;
  status: 'high' | 'low' | 'loss';
}

export type ComplianceIcon = 'ce' | 'weee' | 'age' | 'triman' | 'pap20';
export type LabelSize = '50x30' | '70x40' | '100x100';
export type GpsrLabelSize = '70x80' | '80x80' | '100x100' | 'custom';
export type GpsrLabelOrientation = 0 | 90;
export type GpsrMaterialId = typeof materialOptions[number]['id'] | 'custom';
export type GpsrWarningId = 'none' | 'choking' | 'fire';

export interface LocalizedText { zh: string; ro: string; bg: string; hu: string }
export type ProductNameLanguage = 'zh-CN' | 'ro' | 'bg' | 'hu' | 'en';
export interface ProductNameSource { text: string; language: ProductNameLanguage | '' }

export interface GpsrLabelDraft {
  productName: LocalizedText;
  productNameSource?: ProductNameSource;
  productNameRefined?: string;
  productNameRevision?: string;
  material: GpsrMaterialId | '';
  customMaterial?: Pick<LocalizedText, 'ro' | 'bg' | 'hu'>;
  model: string;
  productSize?: string;
  batch: string;
  ean13: string;
  manualUrl: string;
  labelSize: GpsrLabelSize;
  customWidth: number;
  customHeight: number;
  orientation: GpsrLabelOrientation;
  icons: Exclude<ComplianceIcon, 'pap20'>[];
  warningId: GpsrWarningId;
}

export interface GpsrLabelData {
  // 独立编辑型号与批次时分行打印，兼容插件沿用的单编号标签。
  separateBatch?: boolean;
  draft: GpsrLabelDraft;
  euRep: Company;
  manufacturer: Company;
}

export interface Company {
  name: string;
  address: string;
  email: string;
  phone: string;
}

export interface ComplianceProfile {
  productName: string;
  model: string;
  batch: string;
  euRep: Company;
  manufacturer: Company;
  warningId: string;
  customWarning?: string;
  icons: ComplianceIcon[];
  labelSize: LabelSize;
}

export interface DeclarationDraft {
  description: string;
  legislation: string;
  standards: string;
  place: string;
  date: string;
  signatory: string;
  position: string;
}

export interface StoredState {
  schemaVersion: 1;
  profit: ProfitSettings;
  profile: ComplianceProfile;
  declaration: DeclarationDraft;
}
