import { getDatabase } from '@netlify/database';

export type Sql = ReturnType<typeof getDatabase>['sql'];

let client: Sql | undefined;

export function getSql(): Sql {
  client ??= getDatabase().sql;
  return client;
}
