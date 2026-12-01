/** Prepare a consistent backup and private import files; never prints credentials or records. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';

const directory = path.resolve('data/cloud-migration');
fs.mkdirSync(directory,{recursive:true,mode:0o700});
const backup = path.join(directory,`finance-${new Date().toISOString().replace(/[:.]/g,'-')}.db`);
const original = new Database(process.env.FINANCE_DB ?? 'data/finance.db',{readonly:true});
await original.backup(backup);
original.close();
const db = new Database(backup,{readonly:true});
const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as {name:string}[]).map(({name}) => {
  if (!/^[a-z_]+$/.test(name)) throw new Error('Unexpected database table.');
  const columns = (db.prepare(`PRAGMA table_info("${name}")`).all() as {name:string}[]).map(row => row.name);
  const rows = db.prepare(`SELECT * FROM "${name}"`).all() as Record<string,string|number|null>[];
  return {name,columns,rows:rows.map(row => columns.map(column => row[column]))};
});
db.close();
const config = Object.fromEntries(['settings','accounts','clients','rules.local'].map(name => {
  const file = `config/${name}.json`;
  return [name,fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : name === 'rules.local' ? [] : JSON.parse(fs.readFileSync(`config/${name}.example.json`,'utf8'))];
}));
try { process.loadEnvFile('.env.local'); } catch { /* integrations optional */ }
const secrets: Record<string,string> = {MIGRATION_TOKEN:crypto.randomBytes(32).toString('hex')};
for (const name of ['MYDATA_USER_ID','MYDATA_SUBSCRIPTION_KEY','MYDATA_ENV','ENABLEBANKING_APP_ID','ENABLEBANKING_REDIRECT_URL']) {
  if (process.env[name]) secrets[name] = process.env[name]!;
}
if (process.env.ENABLEBANKING_APP_ID) {
  const pem = process.env.ENABLEBANKING_KEY_PATH || `config/${process.env.ENABLEBANKING_APP_ID}.pem`;
  if (process.env.ENABLEBANKING_PRIVATE_KEY) secrets.ENABLEBANKING_PRIVATE_KEY = process.env.ENABLEBANKING_PRIVATE_KEY;
  else if (fs.existsSync(pem)) secrets.ENABLEBANKING_PRIVATE_KEY = fs.readFileSync(pem,'utf8');
}
fs.writeFileSync(path.join(directory,'payload.json'),JSON.stringify({tables,config}),{mode:0o600});
fs.writeFileSync(path.join(directory,'secrets.json'),JSON.stringify(secrets),{mode:0o600});
console.log(JSON.stringify({backup, tables:Object.fromEntries(tables.map(table => [table.name,table.rows.length])), integrationSecrets:Object.keys(secrets).filter(name => name !== 'MIGRATION_TOKEN')}));
