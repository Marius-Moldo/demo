// Per-take reset of the demo account: every take saves drafts and submits a
// registration for the account, and the portal restores the latest one on the
// next login — which would prefill the form and spoil the blank-form recording.
// patient_record lives in the compose Postgres (published on host :5432); users
// live in the backend's SQLite, so the UUID is resolved via the API and the rows
// deleted via the backend venv's asyncpg (the host has no psql, and the docker
// CLI binary is currently corrupted on this machine).

import { execFileSync } from 'node:child_process';
import { DEMO_ACCOUNT } from './config.mjs';

const API = 'http://localhost:8001';
const BACKEND_PYTHON =
  '/home/marius/Studium/HIP/codebase/MaternityOCR/backend/.venv/bin/python';
const DELETE_SCRIPT = `
import asyncio, asyncpg, sys
async def main():
    conn = await asyncpg.connect(
        user="mutterpass", password="mutterpass",
        database="mutterpass", host="localhost", port=5432)
    n = await conn.execute("DELETE FROM patient_record WHERE user_id = $1", sys.argv[1])
    await conn.close()
    print(n)
asyncio.run(main())
`;

export async function resetDemoAccount() {
  const { email, password } = DEMO_ACCOUNT;

  const login = await fetch(`${API}/api/v1/auth/jwt/login`, {
    method: 'POST',
    body: new URLSearchParams({ username: email, password }),
  });
  if (!login.ok) throw new Error(`account reset: login HTTP ${login.status}`);
  const { access_token } = await login.json();
  const auth = { authorization: `Bearer ${access_token}` };

  const me = await (await fetch(`${API}/api/v1/users/me`, { headers: auth })).json();
  if (!/^[0-9a-f-]{36}$/i.test(me.id ?? '')) {
    throw new Error(`account reset: unexpected user id ${JSON.stringify(me.id)}`);
  }

  execFileSync(BACKEND_PYTHON, ['-c', DELETE_SCRIPT, me.id], { stdio: 'pipe' });

  // Gate: the resume endpoint must 404 now, otherwise login would restore data.
  const latest = await fetch(`${API}/api/v1/registration/latest`, { headers: auth });
  if (latest.status !== 404) {
    throw new Error(`account reset: registration/latest is ${latest.status}, expected 404`);
  }
  console.log(`account reset: ${email} has no stored registration`);
}
