const { Pool } = require("pg");

const useSsl =
  process.env.DB_SSL === "true" ||
  (Boolean(process.env.DATABASE_URL) && !/localhost|127\.0\.0\.1/i.test(process.env.DATABASE_URL));

const poolConfig = {
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
};

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ...poolConfig,
    })
  : new Pool({
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT || 5432),
      ...poolConfig,
    });

module.exports = pool;
