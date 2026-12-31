const MANY_ROWS = 50_000;

export function watchReads(storage: DurableObjectStorage) {
  const exec: SqlStorage['exec'] = (text, ...values) => {
    const cursor = storage.sql.exec<any>(text, ...values);
    queueMicrotask(() => warnWhenLong(text, cursor.rowsRead));
    return cursor;
  };

  return {
    sql: { exec },
    transactionSync: <T>(work: () => T) => storage.transactionSync(work),
  } as DurableObjectStorage;
}

function warnWhenLong(text: string, rows: number) {
  if (rows > MANY_ROWS) {
    console.warn({ message: 'a query read many rows', rows, query: text.slice(0, 300) });
  }
}
