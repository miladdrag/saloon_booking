const { db } = require('../db');

const stmt = db.prepare(`INSERT INTO audit_log (user_id, username, action, entity, entity_id, ip, details)
                          VALUES (?, ?, ?, ?, ?, ?, ?)`);

function audit({ user, action, entity = null, entityId = null, ip = null, details = null }) {
  try {
    stmt.run(
      user?.id ?? null,
      user?.username ?? null,
      action,
      entity,
      entityId,
      ip,
      details ? JSON.stringify(details) : null
    );
  } catch (e) {
    console.error('[audit] failed:', e.message);
  }
}

module.exports = { audit };
