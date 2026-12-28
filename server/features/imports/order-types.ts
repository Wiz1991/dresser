export interface Line {
  name: string;
  brand?: string;
  colour?: string;
  size?: string;
  price?: number;
  currency?: string;
  code?: string;
  image?: string;
  url?: string;
  qty: number;
}

export type OrderKind = 'order' | 'return' | 'cancel' | 'other';

export interface Order {
  kind: OrderKind;
  shop: string;
  own: boolean;
  host?: string;
  id?: string;
  at: number;
  lines: Line[];
  how: 'data' | 'layout' | 'ai';
  thin: boolean;
}

export interface Message {
  from: string;
  name?: string;
  subject: string;
  date: number;
  html?: string;
  text: string;
}
