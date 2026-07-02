const path = require('path');
const PROJECT_ROOT = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(PROJECT_ROOT, '.env') });

const isProd = process.env.NODE_ENV === 'production';
const required = (key) => {
  const v = process.env[key];
  const placeholder = v && v.includes('change_this');
  if (isProd && (!v || placeholder || v.length < 32)) {
    console.error(`\n[FATAL] ${key} در حالت production باید یه رشته‌ی تصادفی حداقل ۳۲ کاراکتری باشه. فایل .env رو ویرایش کن.\n`);
    process.exit(1);
  }
  return v;
};

module.exports = {
  PORT: parseInt(process.env.PORT || '3000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  JWT_SECRET: required('JWT_SECRET') || 'dev_only_secret_do_not_use_in_prod',
  JWT_REFRESH_SECRET: required('JWT_REFRESH_SECRET') || 'dev_only_refresh_secret',
  ACCESS_TOKEN_TTL: process.env.ACCESS_TOKEN_TTL || '1h',
  REFRESH_TOKEN_TTL: process.env.REFRESH_TOKEN_TTL || '7d',
  DB_PATH: path.isAbsolute(process.env.DB_PATH || '')
    ? process.env.DB_PATH
    : path.join(PROJECT_ROOT, process.env.DB_PATH || './data/salon.db'),
  PROJECT_ROOT,
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || 'admin',
  ADMIN_INIT_PASSWORD: process.env.ADMIN_INIT_PASSWORD || 'ChangeMe123!',
};
