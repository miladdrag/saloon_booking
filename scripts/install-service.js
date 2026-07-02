// install-service.js
// نصب برنامه به عنوان Windows Service با node-windows (بدون NSSM)
// با حساب ادمین اجرا بشه:  node scripts/install-service.js

const path = require('path');
const fs = require('fs');
const { Service } = require('node-windows');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const SCRIPT       = path.join(PROJECT_ROOT, 'src', 'server.js');
const ENV_FILE     = path.join(PROJECT_ROOT, '.env');

// --- چک پیش‌نیازها ---
if (!fs.existsSync(SCRIPT)) {
  console.error('[خطا] فایل ورودی پیدا نشد:', SCRIPT);
  process.exit(1);
}
if (!fs.existsSync(ENV_FILE)) {
  console.error('[خطا] فایل .env پیدا نشد. اول .env.example رو کپی کن و پرش کن.');
  process.exit(1);
}

const svc = new Service({
  name:        'SalonBooking',
  description: 'Salon Booking — وب اپلیکیشن مدیریت رزرو سالن چندمنظوره',
  script:      SCRIPT,
  nodeOptions: [],
  workingDirectory: PROJECT_ROOT,
  env: [
    { name: 'NODE_ENV', value: 'production' }
  ],
  // اگه crash کرد، بعد ۳ ثانیه restart کن
  wait: 2,
  grow: 0.25,
  maxRetries: 40,
});

svc.on('install', () => {
  console.log('\nسرویس SalonBooking نصب شد. در حال شروع...');
  svc.start();
});

svc.on('alreadyinstalled', () => {
  console.log('[!] سرویس از قبل نصبه. اول uninstall کن یا restart بزن.');
  process.exit(0);
});

svc.on('start', () => {
  console.log('✓ سرویس SalonBooking در حال اجراست.');
  console.log('  وضعیت:  Get-Service SalonBooking');
  console.log('  لاگ‌ها: Event Viewer → Applications and Services → SalonBooking');
  console.log('  یا:    %ProgramData%\\salon-booking\\daemon\\salonbooking.out.log');

  // فایروال
  try {
    const { execSync } = require('child_process');
    const dotenv = require('dotenv');
    const env = dotenv.parse(fs.readFileSync(ENV_FILE));
    const port = env.PORT || '3000';
    const ruleName = `Salon Booking (port ${port})`;
    try {
      execSync(`powershell -NoProfile -Command "Get-NetFirewallRule -DisplayName '${ruleName}' -ErrorAction Stop"`, { stdio: 'pipe' });
      console.log(`✓ فایروال: قانون پورت ${port} از قبل وجود داره`);
    } catch {
      execSync(`powershell -NoProfile -Command "New-NetFirewallRule -DisplayName '${ruleName}' -Direction Inbound -LocalPort ${port} -Protocol TCP -Action Allow | Out-Null"`, { stdio: 'pipe' });
      console.log(`✓ فایروال: پورت ${port} باز شد`);
    }
  } catch (e) {
    console.log('[!] نتوانست قانون فایروال بسازه. دستی بساز:');
    console.log(`    New-NetFirewallRule -DisplayName "Salon Booking" -Direction Inbound -LocalPort 3000 -Protocol TCP -Action Allow`);
  }
});

svc.on('error', (err) => {
  console.error('[خطا]', err);
});

console.log('در حال نصب سرویس SalonBooking ...');
svc.install();
