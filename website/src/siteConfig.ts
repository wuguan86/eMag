export interface SiteConfig {
  chromeStoreUrl: string;
  supportEmail: string;
  buildYear: number;
}

declare const __SITE_CONFIG__: SiteConfig;

export const siteConfig = __SITE_CONFIG__;
export const privacyPolicyHref = '/privacy.html';
