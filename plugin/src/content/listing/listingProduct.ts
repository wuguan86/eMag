import type { EmagPrice } from '../../types';

export interface ListingProduct {
  id: string | null;
  url: string | null;
  imageUrl: string | null;
  title: string | null;
  brand: string | null;
  price: EmagPrice | null;
  originalPrice: EmagPrice | null;
  discount: number | null;
  rating: number | null;
  reviewCount: number | null;
  isPromoted: boolean;
  isGenius: boolean;
  seller: string | null;
  isEmagSeller: boolean | null;
}
