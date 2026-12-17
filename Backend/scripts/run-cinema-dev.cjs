// Local Cinema preview only. Reuse existing credentials without writing .env.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { parse } = require('dotenv');
const { randomBytes } = require('node:crypto');
const os = require('node:os');

const backendDirectory = path.resolve(__dirname, '..');
const envPath = path.join(backendDirectory, '.env');
const fileEnv = fs.existsSync(envPath) ? parse(fs.readFileSync(envPath)) : {};
const source = { ...fileEnv, ...process.env };

function fail(message) {
  console.error(message);
  process.exit(1);
}
const isolated = process.argv.includes('--isolated-test');
if (isolated !== (source.CINEMA_ISOLATED_TEST === 'true'))
  fail('Cấu hình test cô lập cần npm run dev:test và CINEMA_ISOLATED_TEST=true.');
const databaseUrl = isolated ? process.env.DATABASE_URL : fileEnv.DATABASE_URL;
if (!databaseUrl) fail(isolated ? 'Thiếu DATABASE_URL kiểm thử.' : 'Thiếu DATABASE_URL trong Backend/.env.');
let connection;
try { connection = new URL(databaseUrl); }
catch { fail('DATABASE_URL không hợp lệ.'); }
if (!['postgres:', 'postgresql:'].includes(connection.protocol) || !connection.hostname)
  fail('DATABASE_URL phải là URL PostgreSQL hợp lệ.');
if (isolated && (connection.hostname !== '127.0.0.1' ||
    !/^\/cinema_[a-z0-9_]+_test$/.test(connection.pathname) || connection.search)) fail('Cần PostgreSQL kiểm thử riêng trên loopback.');
const port = source.CINEMA_DEV_PORT || source.PORT || String(require('../src/config/server-defaults.json').port);
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) fail('Cổng backend không hợp lệ. Kiểm tra PORT hoặc CINEMA_DEV_PORT.');

const cliArgs = process.argv.slice(2).filter(arg => arg !== '--isolated-test');
const simulate = cliArgs[0] === '--simulate-payment';
const provider = source.CINEMA_PAYMENT_PROVIDER || 'simulator';
if (simulate && provider !== 'simulator') fail('Chọn simulator để chạy CLI mô phỏng.');
const workersEnabled = source.CINEMA_WORKERS_ENABLED !== 'false';
// A development-only signing key; never exposed to React/Swagger or written into .env.
// Kept outside the repository.
let simulatorSecret = source.CINEMA_SIMULATOR_SECRET;
if (!simulatorSecret && provider === 'simulator') {
  const keyDirectory = path.join(os.tmpdir(), 'troond-cinema-dev-signing');
  fs.mkdirSync(keyDirectory, { recursive: true, mode: 0o700 });
  const keyPath = path.join(keyDirectory, 'simulator.key');
  try { fs.writeFileSync(keyPath, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  simulatorSecret = fs.readFileSync(keyPath, 'utf8').trim();
}
// Run the existing watcher directly: npm run dev now invokes this launcher.
if (cliArgs.length && !simulate) fail('Tham số không hợp lệ. Dùng --simulate-payment --reference <mã yêu cầu> --status SUCCESS|FAILED|UNKNOWN.');
const childArgs = simulate
  ? [require.resolve('tsx/cli'), 'src/scripts/cinema.simulate-payment.ts', ...cliArgs.slice(1)]
  : [require.resolve('tsx/cli'), 'watch', 'src/index.ts'];
const child = spawn(process.execPath, childArgs, {
  cwd: backendDirectory,
  env: {
    ...source,
    DATABASE_URL: databaseUrl,
    ADMIN_EMAIL: isolated ? source.ADMIN_EMAIL : fileEnv.ADMIN_EMAIL,
    ADMIN_PASSWORD: isolated ? source.ADMIN_PASSWORD : fileEnv.ADMIN_PASSWORD,
    NODE_ENV: 'development',
    HOST: isolated ? '127.0.0.1' : (process.env.HOST || '0.0.0.0'),
    PORT: port,
    CINEMA_ENABLED: 'true',
    CINEMA_PAYMENT_PROVIDER: provider,
    CINEMA_AUTH_STORAGE: 'postgres',
    CINEMA_WORKERS_ENABLED: String(workersEnabled),
    CINEMA_SIMULATOR_SECRET: simulatorSecret || '',
  },
  stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', () => fail('Không chạy được npm run dev. Kiểm tra Node/npm trong terminal.'));
child.on('exit', code => { process.exitCode = code ?? 1; });
