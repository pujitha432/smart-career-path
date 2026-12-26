import dotenv from 'dotenv';
import dns from 'node:dns';
import { fileURLToPath } from 'node:url';

// Resolve the backend env file from this module, not from the shell's cwd.
const envPath = fileURLToPath(new URL('./.env', import.meta.url));
dotenv.config({ path: envPath });

// Some Windows environments expose an unavailable loopback DNS resolver to
// Node. Allow an explicit resolver list for Atlas SRV lookups when needed.
const configuredDnsServers = (process.env.MONGODB_DNS_SERVERS || '')
  .split(',')
  .map((server) => server.trim())
  .filter(Boolean);
if (configuredDnsServers.length) dns.setServers(configuredDnsServers);

export function hasMongoUri() {
  const uri = process.env.MONGODB_URI?.trim();
  return Boolean(uri && /^mongodb(?:\+srv)?:\/\//i.test(uri) && !/[<>]|xxxxx/i.test(uri));
}
