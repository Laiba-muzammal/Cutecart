# CuteCart – Database Backup and Recovery

## 1. Purpose

This document describes the backup, verification, restoration, and recovery procedures for the CuteCart production PostgreSQL database.

The objective is to protect production data and verify that a database backup can be restored successfully.

## 2. Production Database Environment

| Item | Configuration |
|---|---|
| Database | PostgreSQL |
| Hosting provider | Railway |
| PostgreSQL version | 18.7 |
| Backup format | PostgreSQL custom archive |
| Backup tool | `pg_dump` |
| Restore tool | `pg_restore` |
| Backup location | `D:\Cutecart-backups` |
| Local restore testing | Docker PostgreSQL 18 |

Production credentials must be stored securely and must never be committed to Git.

## 3. Backup Procedure

CuteCart uses PostgreSQL's `pg_dump` utility to create a logical database backup.

The following commands are executed in PowerShell.

### Step 1: Prepare the backup directory

```powershell
New-Item -ItemType Directory -Force -Path D:\Cutecart-backups
```

### Step 2: Provide the production database connection string

Use Railway's `DATABASE_PUBLIC_URL` in a secure PowerShell session.

```powershell
$secureUrl = Read-Host "Paste DATABASE_PUBLIC_URL" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureUrl)
$env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
```

Do not share or commit this connection string.

### Step 3: Create the backup

```powershell
docker run --rm -e DATABASE_URL -v "D:\Cutecart-backups:/backup" postgres:18-alpine sh -c 'pg_dump --format=custom --no-owner --no-acl -f /backup/cutecart-production.dump "$DATABASE_URL"'
```

The backup is saved as:

`D:\Cutecart-backups\cutecart-production.dump`

### Step 4: Verify backup integrity

```powershell
docker run --rm -v "D:\Cutecart-backups:/backup" postgres:18-alpine pg_restore --list /backup/cutecart-production.dump
```

A successful archive listing confirms that PostgreSQL can read the backup archive structure. It does not alone prove that every record can be restored.

## 4. Database Restoration Procedure

Restoration should first be tested in an isolated environment rather than directly on production.

### Step 1: Start a temporary PostgreSQL container

```powershell
docker run --name cutecart-restore-test -e POSTGRES_PASSWORD=LocalTestOnly_2026 -e POSTGRES_DB=cutecart_restore_test -p 55432:5432 -d postgres:18-alpine
```

### Step 2: Check database readiness

```powershell
docker exec cutecart-restore-test pg_isready -U postgres -d cutecart_restore_test
```

### Step 3: Restore the backup

```powershell
docker run --rm --network container:cutecart-restore-test -v "D:\Cutecart-backups:/backup" postgres:18-alpine pg_restore -h localhost -U postgres -d cutecart_restore_test --no-owner --no-acl --exit-on-error /backup/cutecart-production.dump
```

### Step 4: Verify restored tables

```powershell
docker exec cutecart-restore-test psql -U postgres -d cutecart_restore_test -c "\dt"
```

### Step 5: Verify restored records

```powershell
docker exec cutecart-restore-test psql -U postgres -d cutecart_restore_test -c "SELECT COUNT(*) AS product_count FROM products;"
```

The restore test completed successfully with:

- 25 restored database tables.
- 11 restored product records.

## 5. Backup Storage and Retention

- Keep backups separate from the production database.
- Store additional copies in a secure, access-controlled location.
- Encrypt backups before transferring or storing them remotely.
- Never commit database backups or credentials to Git.
- Define and periodically review a retention policy.
- Periodically test restoration using an isolated database.

The current backup was stored locally at `D:\Cutecart-backups`. An additional off-device copy and automated recurring schedule are not yet configured.

## 6. Recovery Procedure

If production database recovery becomes necessary:

1. Identify the latest valid backup.
2. Verify that the backup archive can be read.
3. Provision a compatible PostgreSQL environment.
4. Restore the backup into the target database.
5. Verify tables, records, and application-critical data.
6. Validate application connectivity and essential workflows.
7. Coordinate production recovery with the project team before changing the production database connection.

Never overwrite the production database without authorization and a verified recovery plan.

## 7. Platform Limitations

Railway's current plan does not provide access to automated backup scheduling or point-in-time recovery (PITR). These features require a plan upgrade.

Therefore, the current implementation uses manual PostgreSQL logical backups. Automated scheduling and remote backup storage remain future improvements.

## 8. Recovery Test Result

| Verification | Result |
|---|---|
| Production backup created | Passed |
| Backup archive listing | Passed |
| Isolated PostgreSQL container started | Passed |
| Database restoration | Passed |
| Tables restored | 25 |
| Product records restored | 11 |

**Overall result:** The manual backup and isolated restoration procedure was successfully tested.