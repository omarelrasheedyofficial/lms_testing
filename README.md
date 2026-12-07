# CampusCore Security Tests

This repo holds the automated security tests I wrote for CampusCore, a university platform made of four portals: Admin, Student, Lecturer and Lab Teacher. It covers the test code, the evidence from each run, and the final reports. It was built for the KH6000CMD coursework.

The application code is not in here. Where a test found a real problem and the fix was approved, the change was made in the portals' own repos. The original files from before each fix are kept in `08-final-report/archive` so you can see what changed.

## Where things stand

All eight groups have been run. Out of 560 registered scenarios, the latest result for each is:

| Result | Count |
| --- | --- |
| Pass | 530 |
| Fail | 1 |
| Blocked | 9 |
| Not applicable | 20 |

The one failure is a Railway edge issue that returns a 502 on malformed percent-encoded URLs. It happens before the request reaches the app, so it can't be fixed in the app itself. The blocked scenarios are ones I couldn't verify honestly, for example because they need access to Railway logs or a real mailbox. Each one is explained in the reports.

If you only read one thing, start with `08-final-report/02-final-assessment/FINAL-SECURITY-ASSESSMENT.md`.

## How the tests are organised

Each folder is one group of tests, and they were run one at a time with review in between.

| Folder | What it covers |
| --- | --- |
| `00-setup` | Smoke checks that the tooling and isolation work |
| `01-authentication` | Login, passwords, sessions, tokens |
| `02-otp-security` | Admin email OTP, lockouts, resend behaviour |
| `03-input-validation` | Input handling and business logic |
| `04-file-security` | Uploads and storage |
| `05-database-security` | Database permissions and row level security |
| `06-browser-network-security` | Headers, CORS, cookies, error leaks |
| `07-monitoring-rate-limiting` | Audit logging and Redis rate limiting |
| `08-final-report` | Consolidated results, findings and evidence |

A few other folders support these:

- `shared` has the guard, the test runner, the reporting code and the scenario definitions.
- `env-parity` has the scripts that make the throwaway test database match production.
- `fixes` has the scripts used to apply the approved fixes, with rollbacks.
- `fixtures` has small test files used by the upload tests.

## Running it

You need Node 22 or newer.

```powershell
npm install
```

Copy `.env.example` to `.env` and fill it in with a separate, disposable Supabase project. Never point it at production. The guard will refuse any target that matches a service configured in the portal environments, but it's still your job to get this right.

You'll need these values:

- `TEST_DATABASE_URL`, `TEST_SUPABASE_URL`, `TEST_SUPABASE_ANON_KEY` and `TEST_SUPABASE_SERVICE_ROLE_KEY` for the test project.
- `TEST_ALLOWED_HOSTS`, a comma-separated list of any non-loopback hosts you approve as targets.
- An email and password for one synthetic account per portal: admin, student, lecturer and lab teacher. Create these only in the test project.

Then:

```powershell
npm run security:setup
npm run security:test -- --group 01
npm run security:test:all
npm run security:report
```

`security:test:all` only runs groups listed in `shared/config/approved-groups.json`, so add a group there before running it. To check what the guard thinks of a target without contacting it:

```powershell
node shared/config/guard-cli.mjs https://example.com
```

The runner exits with 0 when everything passes, 1 if anything fails, 3 if anything is blocked, and 78 if no group is approved to run. More detail on preparing the test environment is in `00-setup/README.md`.

## Safety rules

- The guard in `shared/config/guard.mjs` fails closed. It only allows loopback addresses and hosts you listed, and it blocks anything that matches a production service.
- Backends are never started from a portal's own folder, because that would load its production `.env`. They're launched with a clean environment instead.
- If a result is missing, it's recorded as blocked, never as a pass.
- Logs and reports go through a redaction step so secrets and personal data don't end up on disk.
- Raw execution logs, screenshots and the generated `results.json`, `results.csv` and `report.html` are git-ignored, since they can contain sensitive data. Run `npm run security:report` to rebuild the results locally.

## A few notes

- Client IP addresses in the evidence are masked to a /24 on purpose.
- The archived original files in `08-final-report/archive` had their comments removed along with the rest of the code, so any checksum manifests stored next to them won't match the files any more.
- The Redis checks in the isolated environment ran against a small test double, not a real Redis server. Anything verified against real Redis was done in production, read-only, and is labelled that way in the reports.
