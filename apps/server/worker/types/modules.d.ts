declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}

declare module 'cloudflare:workers' {
  import type { DurableObjectState } from '@cloudflare/workers-types';

  export class DurableObject<Env = unknown> {
    constructor(ctx: DurableObjectState, env: Env);
    protected ctx: DurableObjectState;
    protected env: Env;
  }

  export const env: Cloudflare.Env;
}

declare module 'cloudflare:node' {
  export function handleAsNodeRequest(port: number, request: Request): Promise<Response>;
  export function httpServerHandler(options: { port: number }): unknown;
}

declare module 'sql.js' {
  type Value = string | number | bigint | Uint8Array | null;

  export interface Statement {
    bind(values?: Value[]): boolean;
    step(): boolean;
    get(): Value[];
    getColumnNames(): string[];
    getAsObject(): Record<string, Value>;
    run(values?: Value[]): void;
    reset(): void;
    free(): boolean;
  }

  export interface Database {
    run(sql: string, values?: Value[]): Database;
    exec(sql: string, values?: Value[]): { columns: string[]; values: Value[][] }[];
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: Uint8Array | null) => Database;
  }

  export default function start(options?: object): Promise<SqlJsStatic>;
}

declare module '*.sql' {
  const text: string;
  export default text;
}

declare module '*.tsv' {
  const text: string;
  export default text;
}
