import { bullConnection } from './membership-scheduler.service';

describe('bullConnection', () => {
  it('parses host, port, database and credentials from REDIS_URL', () => {
    expect(bullConnection('redis://:s3cr%40t@cache.internal:6380/2')).toEqual({
      host: 'cache.internal', port: 6380, db: 2, username: undefined, password: 's3cr@t', tls: undefined, maxRetriesPerRequest: null,
    });
  });

  it('defaults port and database, and enables TLS for rediss://', () => {
    expect(bullConnection('rediss://cache.example')).toMatchObject({ port: 6379, db: 0, tls: {} });
  });
});
