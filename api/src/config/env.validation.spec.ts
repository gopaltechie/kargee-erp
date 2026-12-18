import { NodeEnv, validateDbEnv, validateEnv } from './env.validation.js';

const valid = {
  DB_HOST: 'localhost',
  DB_NAME: 'kargee',
  DB_USER: 'kargee',
  DB_PASSWORD: 'secret',
  JWT_SECRET: 'x'.repeat(32),
};

describe('validateEnv', () => {
  it('applies defaults for optional settings', () => {
    const env = validateEnv(valid);

    expect(env.NODE_ENV).toBe(NodeEnv.Development);
    expect(env.PORT).toBe(3000);
    expect(env.DB_PORT).toBe(5432);
    expect(env.DB_SSL).toBe(false);
    expect(env.SWAGGER_ENABLED).toBeUndefined();
  });

  it('converts numbers and booleans from strings', () => {
    const env = validateEnv({ ...valid, PORT: '8080', DB_PORT: '6543', DB_SSL: 'true', SWAGGER_ENABLED: 'false' });

    expect(env.PORT).toBe(8080);
    expect(env.DB_PORT).toBe(6543);
    expect(env.DB_SSL).toBe(true);
    expect(env.SWAGGER_ENABLED).toBe(false);
  });

  it('refuses to start without database settings', () => {
    expect(() => validateEnv({})).toThrow(/DB_HOST.*DB_NAME.*DB_USER.*DB_PASSWORD|Invalid environment/s);
  });

  it('rejects an out-of-range port and an unknown NODE_ENV', () => {
    expect(() => validateEnv({ ...valid, PORT: '70000' })).toThrow(/PORT/);
    expect(() => validateEnv({ ...valid, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('rejects a signing key shorter than 32 characters', () => {
    expect(() => validateEnv({ ...valid, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });

  it('validates only the database settings for the migration CLI', () => {
    const { JWT_SECRET: _omitted, ...dbOnly } = valid;

    expect(validateDbEnv(dbOnly).DB_NAME).toBe('kargee');
  });

  it('rejects a boolean that is not true or false', () => {
    expect(() => validateEnv({ ...valid, DB_SSL: 'maybe' })).toThrow(/DB_SSL/);
  });
});
