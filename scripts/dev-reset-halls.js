// scripts/dev-reset-halls.js
// فقط برای dev: سالن‌های dev رو پاک می‌کنه و dups رو از بین می‌بره
// (روی production استفاده نشه)
const Database = require('better-sqlite3');
const path = require('path');
const dbPath = path.join(__dirname, '..', 'data', 'salon.db');
const db = new Database(dbPath);

console.log('قبل:');
console.log(db.prepare('SELECT id, name, color, active FROM halls ORDER BY id').all());

// هر سالنی به جز "زیتون" و "سبز" قدیمی رو پاک کن — تا migration درست از اول بسازه
db.prepare(`DELETE FROM halls WHERE name NOT IN ('زیتون', 'سبز')`).run();

console.log('\nبعد:');
console.log(db.prepare('SELECT id, name, color, active FROM halls ORDER BY id').all());
db.close();
