import { validateEnv } from './env.validation';

const base = {
  NODE_ENV: 'development',
  CORS_ORIGINS: 'http://localhost:4010',
  DB_HOST: '127.0.0.1',
  DB_USER: 'app',
  DB_PASSWORD: 'secret',
  DB_NAME: 'garodi_gym',
  REDIS_URL: 'redis://127.0.0.1:6379',
  JWT_ACCESS_SECRET: 'q9V2xK7mP4tR8wZ1nB6cH3jL5sD0fG2a',
};

describe('validateEnv', () => {
  it('applies defaults and converts types', () => {
    const env = validateEnv({ ...base, PORT: '3100', DB_SSL: 'true' });
    expect(env.PORT).toBe(3100);
    expect(env.DB_PORT).toBe(3306);
    expect(env.DB_SSL).toBe(true);
    expect(env.BUSINESS_TIMEZONE).toBe('Asia/Kolkata');
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('rejects missing required variables with a readable message', () => {
    const { DB_HOST: _omit, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/DB_HOST/);
  });

  it('rejects a non-redis REDIS_URL', () => {
    expect(() => validateEnv({ ...base, REDIS_URL: 'http://x' })).toThrow(/REDIS_URL/);
  });

  it('rejects wildcard or http origins in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'http://gym.example' })).toThrow(/https/);
    expect(validateEnv({ ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://gym.example' }).NODE_ENV).toBe('production');
  });

  it('requires secure cookies and a real JWT secret in production', () => {
    const prod = { ...base, NODE_ENV: 'production', CORS_ORIGINS: 'https://gym.example' };
    expect(() => validateEnv({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/);
    expect(() => validateEnv({ ...prod, JWT_ACCESS_SECRET: 'change-me-generate-with-openssl-rand-base64-48' })).toThrow(/placeholder/);
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'too-short' })).toThrow(/32 characters/);
  });

  it('rejects an invalid timezone format', () => {
    expect(() => validateEnv({ ...base, BUSINESS_TIMEZONE: 'IST' })).toThrow(/BUSINESS_TIMEZONE/);
  });
});
