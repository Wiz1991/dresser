import { integer, text } from 'drizzle-orm/sqlite-core';

export const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();
export const flag = (name: string) => integer(name, { mode: 'boolean' });
export const time = (name: string) => integer(name);
export const stamp = (name: string) => integer(name, { mode: 'timestamp_ms' });
export const word = <T extends string>(name: string) => text(name).$type<T>();
