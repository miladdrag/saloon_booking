const bcrypt = require('bcrypt');
const { db } = require('../db');
const config = require('../config');

const username = config.ADMIN_USERNAME;
const password = config.ADMIN_INIT_PASSWORD;

const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
if (existing) {
  console.log(`کاربر ادمین «${username}» قبلا ساخته شده.`);
  process.exit(0);
}

const hash = bcrypt.hashSync(password, 12);
db.prepare(`INSERT INTO users (username, full_name, password_hash, role, active)
            VALUES (?, ?, ?, 'admin', 1)`).run(username, 'مدیر سیستم', hash);

console.log(`\n  کاربر ادمین «${username}» با موفقیت ساخته شد.`);
console.log(`  پسورد اولیه: ${password}`);
console.log(`  بعد از اولین ورود حتما پسورد رو عوض کن.\n`);
