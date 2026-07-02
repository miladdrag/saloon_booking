// uninstall-service.js
// حذف Windows Service (دیتابیس و فایل‌ها دست‌نخورده می‌مونن)
// با حساب ادمین:  node scripts/uninstall-service.js

const path = require('path');
const { Service } = require('node-windows');

const svc = new Service({
  name:   'SalonBooking',
  script: path.join(__dirname, '..', 'src', 'server.js'),
});

svc.on('uninstall', () => {
  console.log('✓ سرویس SalonBooking حذف شد.');
  console.log('  دیتابیس و کد دست‌نخورده موندن.');

  // حذف قانون فایروال
  try {
    const { execSync } = require('child_process');
    execSync(`powershell -NoProfile -Command "Get-NetFirewallRule -DisplayName 'Salon Booking*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule"`, { stdio: 'pipe' });
    console.log('✓ قوانین فایروال حذف شد');
  } catch {}
});

svc.on('alreadyuninstalled', () => {
  console.log('سرویس قبلا حذف شده.');
});

console.log('در حال حذف سرویس...');
svc.uninstall();
