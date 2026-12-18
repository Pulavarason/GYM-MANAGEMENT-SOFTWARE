const { randomUUID } = require('node:crypto');
const { resolve } = require('node:path');
const argon2 = require('argon2');
const { PrismaClient } = require('@prisma/client');

function loadLocalEnvironment() {
  if (process.env.DATABASE_URL) return;
  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('This command requires Node.js 20.12+ to load the project .env file.');
  }
  try {
    process.loadEnvFile(resolve(process.cwd(), '.env'));
  } catch (error) {
    if (error && error.code === 'ENOENT') throw new Error('No DATABASE_URL is set and the project .env file was not found.');
    throw error;
  }
}

function assertLocalDevelopmentDatabase() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to create a development Platform Admin in production.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  let url;
  try { url = new URL(process.env.DATABASE_URL); } catch { throw new Error('DATABASE_URL is not a valid PostgreSQL URL.'); }
  const host = url.hostname.toLowerCase();
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    throw new Error('This command only permits a local PostgreSQL host (localhost or loopback).');
  }
  return { host: host.replace(/^\[|\]$/g, ''), database: decodeURIComponent(url.pathname.replace(/^\//, '')) };
}

function readHidden(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    return Promise.reject(new Error('Run this command in an interactive terminal so the password can be entered without echo.'));
  }
  return new Promise((resolveInput, rejectInput) => {
    let value = '';
    const stdin = process.stdin;
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
    };
    const onData = chunk => {
      for (const char of String(chunk)) {
        if (char === '\u0003') { cleanup(); rejectInput(new Error('Password entry cancelled.')); return; }
        if (char === '\r' || char === '\n') { cleanup(); resolveInput(value); return; }
        if (char === '\u007f' || char === '\b') { value = value.slice(0, -1); continue; }
        if (char >= ' ' && char !== '\u007f') value += char;
      }
    };
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function verifyDatabaseConnection(database) {
  const db = new PrismaClient();
  try {
    await db.$connect();
  } catch {
    throw new Error(`Cannot connect to local PostgreSQL at ${database.host}. Start the local server and confirm .env DATABASE_URL.`);
  } finally {
    await db.$disconnect();
  }
}

async function provision(email, password) {
  const db = new PrismaClient();
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  try {
    return await db.$transaction(async tx => {
      const matches = await tx.users.findMany({
        where: { email: { equals: email, mode: 'insensitive' } },
        take: 2,
      });
      if (matches.length > 1) throw new Error('Multiple accounts match this email ignoring case; resolve the duplicate records first.');

      const existing = matches[0];
      if (!existing) {
        const userId = randomUUID();
        await tx.users.create({
          data: { id: userId, email, full_name: 'Platform Administrator', password_hash: passwordHash },
        });
        await tx.platformAdmins.create({ data: { user_id: userId, role: 'super_admin' } });
        return { action: 'created' };
      }

      const platformAdmin = await tx.platformAdmins.findUnique({ where: { user_id: existing.id } });
      if (!platformAdmin) {
        throw new Error('This email already belongs to a non-platform account. Refusing to promote a Gym Owner, Staff, or Member account. Choose a separate admin email.');
      }

      await tx.users.update({
        where: { id: existing.id },
        data: { email, full_name: 'Platform Administrator', password_hash: passwordHash, disabled_at: null },
      });
      await tx.platformAdmins.update({ where: { user_id: existing.id }, data: { role: 'super_admin' } });
      await tx.authSessions.deleteMany({ where: { user_id: existing.id } });
      await tx.passwordResetTokens.deleteMany({ where: { user_id: existing.id } });
      return { action: 'updated' };
    }, { isolationLevel: 'Serializable' });
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  loadLocalEnvironment();
  const database = assertLocalDevelopmentDatabase();
  await verifyDatabaseConnection(database);
  const email = String(process.argv[2] || process.env.PLATFORM_ADMIN_EMAIL || 'admin@gmail.com').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  const password = await readHidden('Platform Admin password (input hidden): ');
  const confirmation = await readHidden('Confirm password (input hidden): ');
  if (password !== confirmation) throw new Error('Passwords did not match. No account was changed.');
  if (password.length < 8) throw new Error('Password must be at least 8 characters to match the application login policy.');
  if (password.length < 12) console.warn('Warning: this development password is shorter than 12 characters. Replace it before using this account outside local development.');

  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { result = await provision(email, password); break; }
    catch (error) {
      const code = error && error.code;
      if (attempt < 2 && (code === 'P2002' || code === 'P2034')) continue;
      throw error;
    }
  }
  console.log(`${result.action === 'created' ? 'Created' : 'Updated'} Platform Admin ${email} in local database ${database.database} (${database.host}).`);
  console.log('Platform role: super_admin. Existing sessions for this account were revoked if it already existed.');
}

main().catch(error => {
  console.error(`Platform Admin creation failed: ${error instanceof Error ? error.message : 'Unknown error.'}`);
  process.exitCode = 1;
});
