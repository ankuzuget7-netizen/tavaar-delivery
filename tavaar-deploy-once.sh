#!/bin/bash
set -Eeuo pipefail
APP=/opt/tavaar
STAGE="$APP/.deploy-checkout"
LOG=/var/log/tavaar-deploy.log
exec >>"$LOG" 2>&1
printf '\n[%s] deployment started\n' "$(date -Is)"

trap 'rc=$?; printf "[%s] deployment failed rc=%s\n" "$(date -Is)" "$rc"; exit "$rc"' ERR

test -s "$STAGE/dist/index.js"
test -s "$STAGE/web-dist/index.html"
test -s "$STAGE/drizzle/0028_order_card_on_delivery.sql"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$APP/backups"
tar -czf "$APP/backups/precheckout-cron-${stamp}-dist.tar.gz" -C "$APP" dist web-dist

if [ -d "$APP/node_modules" ]; then
  NODE_PATH="$APP/node_modules" node <<'NODE'
const fs = require('fs');
const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const env = dotenv.parse(fs.readFileSync('/etc/tavaar.env', 'utf8'));
const raw = env.DATABASE_URL || env.MYSQL_URL;
if (!raw) throw new Error('DATABASE_URL/MYSQL_URL missing');
const u = new URL(raw);
(async () => {
  const c = await mysql.createConnection({
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
    multipleStatements: true,
  });
  const [rows] = await c.query("SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'paymentMethod'");
  if (!rows.length) throw new Error('orders.paymentMethod not found');
  if (!String(rows[0].COLUMN_TYPE).includes('card_on_delivery')) {
    const sql = fs.readFileSync('/opt/tavaar/.deploy-checkout/drizzle/0028_order_card_on_delivery.sql', 'utf8');
    await c.query(sql);
    console.log('migration applied');
  } else {
    console.log('migration already applied');
  }
  await c.end();
})().catch(e => { console.error(e.stack || e); process.exit(1); });
NODE
else
  echo 'node_modules missing; migration not attempted'
  exit 1
fi

rm -rf "$APP/dist.new" "$APP/web-dist.new"
cp -a "$STAGE/dist" "$APP/dist.new"
cp -a "$STAGE/web-dist" "$APP/web-dist.new"
chown -R tavaar:tavaar "$APP/dist.new" "$APP/web-dist.new"
mv "$APP/dist" "$APP/dist.previous-${stamp}"
mv "$APP/dist.new" "$APP/dist"
mv "$APP/web-dist" "$APP/web-dist.previous-${stamp}"
mv "$APP/web-dist.new" "$APP/web-dist"

systemctl restart tavaar.service
nginx -t
systemctl reload nginx
systemctl is-active --quiet tavaar.service
systemctl is-active --quiet nginx
systemctl is-active --quiet mariadb || systemctl is-active --quiet mysql
curl -fsS http://127.0.0.1/api/health
printf '[%s] deployment completed\n' "$(date -Is)"
rm -f /etc/cron.d/tavaar-deploy-once /root/tavaar-deploy-once.sh
