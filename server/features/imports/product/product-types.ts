import type { Care, Fibre } from '../../../../domain/types.ts';

export interface Size {
  size: string;
  inStock?: boolean;
  price?: number;
}

export interface Product {
  name: string;
  brand?: string;
  colour?: string;
  price?: number;
  was?: number;
  currency?: string;
  colours?: { name: string; image?: string }[];
  sizes: Size[];
  inStock?: boolean;
  comp: Fibre[];
  care?: Care;
  images: string[];
  more?: string[];
  code?: string;
  url: string;
  shop: string;
  how: 'page' | 'lookup' | 'search' | 'text';
  doubts?: ('name' | 'brand' | 'colour' | 'code')[];
}

export type FoundPage = {
  state: 'ok';
  product: Product;
  html?: string;
  text: string;
};

export type MissedPage = {
  state: 'blocked' | 'gone' | 'other' | 'down';
  message: string;
  url: string;
};

export type Found = FoundPage | MissedPage;
