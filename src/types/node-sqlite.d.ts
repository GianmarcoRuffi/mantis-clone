declare module 'node:sqlite' {
  export type SQLInputValue = null | string | number | bigint | Uint8Array
  export type SQLOutputValue = null | string | number | bigint | Uint8Array

  export interface StatementSync {
    all(...parameters: SQLInputValue[]): Record<string, SQLOutputValue>[]
    get(...parameters: SQLInputValue[]): Record<string, SQLOutputValue> | undefined
    run(...parameters: SQLInputValue[]): {
      changes: number | bigint
      lastInsertRowid: number | bigint
    }
  }

  export class DatabaseSync {
    constructor(path: string, options?: { readOnly?: boolean })
    exec(sql: string): void
    prepare(sql: string): StatementSync
    close(): void
  }

  export function backup(source: DatabaseSync, destination: string): Promise<void>
}
