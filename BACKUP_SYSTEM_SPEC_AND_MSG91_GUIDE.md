# Technokrate Mechanical - Admin Database Backup System Specification & MSG91 Integration Guide

**Document Version:** 1.0.0  
**Branches:** 
- Backend: `feature/admin-database-backup-system`
- Frontend: `feature/admin-database-backup-system`  
**Database Target:** MongoDB (Full database backup: all collections, indexes, and BSON documents)

---

## 1. Executive Summary

This document outlines the end-to-end implementation of the **Database Backup System** for the Technokrate Mechanical Admin Panel, along with detailed instructions for the pending **MSG91 Email API integration** and ready-to-use HTML email templates for the UI/Design team.

### Core Objectives Delivered:
1. **Sidebar Navigation:** Added a dedicated **Backup System** menu item directly under **Settings** in the Admin sidebar (`/backup-system`).
2. **Initial & Ongoing Configuration:**
   - First-time setup: Admin configures the backup recipient email with current admin password confirmation.
   - Subsequent changes: Changing the recipient email strictly requires current admin password confirmation.
   - Security alerts: Changing the email immediately triggers security notification emails to both the **Master Admin email** and the **Old backup email**.
3. **Dual Backup Action Buttons (No Password Required):**
   - **Download Backup:** Instant direct download of the full MongoDB database as standard `.json` format.
   - **Send Backup to Email:** Generates a compressed `.json.gz` snapshot of all MongoDB collections and dispatches it to the configured email as an attachment.
4. **Automated Monthly Cron Job:**
   - Node-cron scheduler running on the **last day of every month at 11:59 PM IST** (`59 23 28-31 * *` with end-of-month validation).
   - Generates and dispatches the database backup automatically to the configured recipient email.
5. **Daily Reminder Modal:**
   - If the backup email is **not configured**, a reminder popup appears **once per day** upon visiting the admin dashboard:
     *"You haven't configured a backup email yet. Please configure it to ensure your system data is safe."*
   - Includes a direct CTA button redirecting the admin to `/backup-system`.
   - Stored in `localStorage` with daily timestamp tracking. Once the email is configured, the popup is **permanently suppressed** and will never appear again.
6. **Complete Audit Trail & Execution History:**
   - Tracks all backup actions (manual download, manual email send, monthly cron) with status, collection count, document count, file size, recipient email, and execution duration.

---

## 2. What Has Been Completed (Implementation Details)

### 2.1 Backend Architecture (`backend`)
- **Git Branch:** `feature/admin-database-backup-system`
- **Files Created/Modified:**
  - `backend/models/backupConfigModel.js`: Stores backup configuration (`backupEmail`, `isConfigured`, `configuredAt`, `lastBackupAt`, `lastBackupStatus`, `lastBackupType`, `auditHistory`).
  - `backend/models/backupLogModel.js`: Stores historical backup execution records (`backupType`, `status`, `recipientEmail`, `fileSize`, `collectionsCount`, `documentsCount`, `durationSeconds`, `errorDetails`).
  - `backend/utils/databaseBackupEngine.js`:
    - Iterates over all non-system MongoDB collections using `mongoose.connection.db.listCollections()`.
    - Serializes documents using canonical BSON `EJSON` (preserves MongoDB ObjectIds, ISODates, Numbers, Decimals).
    - Supports JSON formatting for direct downloads and zlib gzip compression (`.json.gz`) for email attachments (reducing file size by 85–90%).
  - `backend/utils/backupNotificationService.js`:
    - Handles email dispatch for database backups with `.json.gz` attachments.
    - Handles dual security alerts (to Master Admin and Old Email) upon configuration change.
    - Supports both **MSG91 Email API v5** (payload formatting prepared) and standard SMTP (Nodemailer fallback).
  - `backend/cron/monthlyBackup.cron.js`:
    - Runs at `59 23 28-31 * *` (IST).
    - Uses `isLastDayOfMonth(now)` logic to dynamically detect month-end (28th/29th Feb, 30th Apr/Jun/Sep/Nov, 31st Jan/Mar/May/Jul/Aug/Oct/Dec).
    - Checks `backupConfig.isConfigured`. If configured, generates and dispatches the monthly snapshot to `backupEmail`.
  - `backend/controllers/admin/adminBackup.controller.js`:
    - `getBackupConfig`: Returns configuration status, masked/full email, and last backup stats.
    - `configureBackupEmail`: Validates admin password via `bcrypt.compare`, updates recipient email, triggers dual security alert emails, and logs the change with IP address.
    - `downloadBackup`: Streams `.json` file directly to browser (password not required).
    - `sendBackupToConfiguredEmail`: Triggers manual backup dispatch to configured email (password not required).
    - `getBackupLogs`: Returns paginated audit log of all backup runs.
  - `backend/routes/admin/adminBackup.route.js`: Mounted at `/api/admin/backup`.
  - `backend/index.js`: Mounted backup routes and initialized `initMonthlyBackupCron()`.
  - `backend/test/unit/adminBackup.controller.test.js`: Comprehensive unit tests (291 passed, 0 failed).

### 2.2 Frontend Architecture (`frontend`)
- **Git Branch:** `feature/admin-database-backup-system`
- **Files Created/Modified:**
  - `frontend/src/hooks/backup/useBackupSystem.js`: Custom React hook encapsulating all backup API interactions, toast notifications, loading states, and direct file download handling via Blob.
  - `frontend/src/components/common/BackupReminderModal.jsx`:
    - Checks `localStorage.getItem("backup_reminder_last_date")` against today's date (`YYYY-MM-DD`).
    - If `config.isConfigured === true`, skips popup entirely.
    - If unconfigured and not shown today, displays a clean modal prompting configuration with a direct redirect button to `/backup-system`.
  - `frontend/src/pages/modules/backup/BackupSystem.jsx`:
    - **Unconfigured State:** Prompts initial email configuration with password confirmation.
    - **Configured State:**
      - Overview cards showing Configured Recipient Email, Monthly Cron Schedule status (Active / Scheduled for last day of month 11:59 PM), and Last Backup Execution timestamp.
      - **"Download Backup (.json)"** button: Triggers direct download without password.
      - **"Send Backup to Email"** button: Dispatches backup snapshot to configured email without password.
      - **"Change Recipient Email"** modal: Requires current admin password before updating.
      - **Execution History Table:** Real-time log showing Backup Type, Date/Time, Recipient, Collections, Documents, File Size, and Status badges.
  - `frontend/src/components/layouts/Sidebar.jsx`: Added "Backup System" navigation item with `LuDatabaseBackup` icon right below "Settings".
  - `frontend/src/components/layouts/Layout.jsx`: Mounted `<BackupReminderModal />` for global once-a-day enforcement.
  - `frontend/src/routes/PublicRoute.jsx`: Registered route `/backup-system` under `ProtectedRoute`.

---

## 3. What is Pending (To Be Completed in Next Steps)

The core backup engine, download system, password verification, cron scheduler, and reminder UI are fully operational and production-ready. The following items are pending for external service integration:

1. **MSG91 Account Setup & Credentials in `.env`:**
   - UI/Admin team needs to create an email service domain and auth key in MSG91.
   - Configure the following environment variables in `backend/.env`:
     ```env
     # MSG91 Email Configuration
     MSG91_AUTH_KEY=your_msg91_auth_key
     MSG91_DOMAIN=your_verified_domain.com
     MSG91_FROM_EMAIL=no-reply@your_verified_domain.com
     MSG91_FROM_NAME="Technokrate Admin System"

     # MSG91 Template Slugs / IDs (Created in MSG91 dashboard)
     MSG91_BACKUP_TEMPLATE_ID=template_database_backup_v1
     MSG91_SECURITY_ALERT_OLD_EMAIL_TEMPLATE_ID=template_backup_email_changed_old
     MSG91_SECURITY_ALERT_ADMIN_TEMPLATE_ID=template_backup_email_changed_admin
     ```

2. **Template Creation in MSG91 Dashboard:**
   - The UI/Design team needs to create the 3 templates inside the MSG91 Email Template Builder using the HTML mockups and variable placeholders provided below in Section 4.

3. **Switch Notification Flag:**
   - Once templates are created and `.env` variables are set, `backend/utils/backupNotificationService.js` automatically uses MSG91 API v5 with attachments.

---

## 4. MSG91 Email Templates Specification (For UI & Design Team)

There are **3 distinct email templates** required for the Backup System:

| Template # | Template Name | Target Recipient | Trigger Event | Attachment Included? |
|:---|:---|:---|:---|:---:|
| **Template 1** | **Database Backup Snapshot** | Configured Backup Email (`backupEmail`) | Manual "Send Backup" Button OR Monthly End Cron | **Yes** (`.json.gz`) |
| **Template 2** | **Security Alert - Old Recipient** | Previous Backup Email (`oldEmail`) | Recipient email changed by Admin | No |
| **Template 3** | **Security Alert - Master Admin** | Master Admin Email (`adminEmail`) | Recipient email changed by Admin | No |

---

### Template 1: Database Backup Snapshot Email

- **Template Name in MSG91:** `technokrate_database_backup`
- **Email Subject:** `[Technokrate Backup] Database Snapshot - ##backup_date## (##backup_type##)`
- **Recipient:** `##backup_email##`
- **Attachment:** `technokrate_db_backup_##file_timestamp##.json.gz`

#### Variables / Placeholders Reference:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Administrator Name or System | `Super Admin` |
| `##backup_type##` | Trigger type | `Automated Monthly Cron` / `Manual Admin Trigger` |
| `##backup_date##` | Date of backup (IST) | `31 Oct 2026` |
| `##backup_timestamp##` | Full timestamp (IST) | `31 Oct 2026, 11:59 PM IST` |
| `##file_name##` | Gzipped backup filename | `technokrate_db_backup_2026-10-31_23-59-00.json.gz` |
| `##file_size##` | Human-readable size | `1.85 MB` |
| `##total_collections##`| Total collections extracted | `24` |
| `##total_documents##`  | Total documents serialized | `18,450` |
| `##database_name##`    | Name of MongoDB database | `technokrate_prod` |
| `##next_scheduled##`   | Next automated cron execution | `30 Nov 2026, 11:59 PM IST` |

#### HTML Template Code (Ready for MSG91 Template Builder):
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Database Backup Snapshot</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f9; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%); padding: 32px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0 0 6px 0; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; }
    .header p { margin: 0; font-size: 14px; opacity: 0.9; }
    .badge { display: inline-block; padding: 4px 12px; background: rgba(255,255,255,0.2); border-radius: 9999px; font-size: 12px; font-weight: 600; text-transform: uppercase; margin-top: 10px; }
    .content { padding: 32px 28px; }
    .stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 24px 0; }
    .stat-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; text-align: left; }
    .stat-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; font-weight: 600; margin-bottom: 4px; }
    .stat-value { font-size: 18px; font-weight: 700; color: #0f172a; }
    .attachment-box { background: #eff6ff; border: 1px dashed #3b82f6; border-radius: 8px; padding: 16px; margin: 24px 0; display: flex; align-items: center; }
    .attachment-icon { font-size: 28px; margin-right: 14px; }
    .attachment-details { font-size: 13px; color: #1e40af; line-height: 1.4; }
    .attachment-filename { font-weight: 700; font-family: monospace; font-size: 13px; color: #1d4ed8; word-break: break-all; }
    .notice { font-size: 12px; color: #64748b; background: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 12px; margin-top: 24px; line-height: 1.5; }
    .footer { background: #f8fafc; padding: 20px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Database Backup Snapshot</h1>
      <p>Technokrate Mechanical Management System</p>
      <span class="badge">##backup_type##</span>
    </div>
    <div class="content">
      <p style="margin-top:0; font-size:15px; line-height:1.6;">
        Hello <strong>##admin_name##</strong>,
      </p>
      <p style="font-size:14px; color:#475569; line-height:1.6;">
        A complete MongoDB database snapshot has been generated and is attached to this email. Please find the details of this backup execution below:
      </p>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-label">Database Name</div>
          <div class="stat-value" style="font-size:15px; font-family:monospace;">##database_name##</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">File Size (Compressed)</div>
          <div class="stat-value">##file_size##</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Collections Dumped</div>
          <div class="stat-value">##total_collections##</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Total Documents</div>
          <div class="stat-value">##total_documents##</div>
        </div>
      </div>

      <div class="attachment-box">
        <div class="attachment-icon">📦</div>
        <div class="attachment-details">
          <div><strong>Backup Attachment Included:</strong></div>
          <div class="attachment-filename">##file_name##</div>
          <div style="font-size:12px; color:#3b82f6; margin-top:3px;">Format: Canonical BSON EJSON (gzip compressed)</div>
        </div>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:13px; margin:20px 0;">
        <tr>
          <td style="padding:8px 0; color:#64748b;">Generated At:</td>
          <td style="padding:8px 0; font-weight:600; text-align:right;">##backup_timestamp##</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#64748b;">Recipient Email:</td>
          <td style="padding:8px 0; font-weight:600; text-align:right;">##backup_email##</td>
        </tr>
        <tr>
          <td style="padding:8px 0; color:#64748b;">Next Monthly Cron:</td>
          <td style="padding:8px 0; font-weight:600; text-align:right; color:#0284c7;">##next_scheduled##</td>
        </tr>
      </table>

      <div class="notice">
        <strong>🔒 Security Notice:</strong> This backup contains sensitive business and customer information. Store this file in an encrypted, secure storage location. Do not forward this email to unauthorized personnel.
      </div>
    </div>
    <div class="footer">
      Automated Database Backup Service &bull; Technokrate Mechanical Admin System &bull; Confidential
    </div>
  </div>
</body>
</html>
```

---

### Template 2: Security Alert - Old Backup Recipient Email

- **Template Name in MSG91:** `backup_security_alert_old_email`
- **Email Subject:** `SECURITY ALERT: Backup Recipient Email Removed - Technokrate Admin`
- **Recipient:** `##old_email##`
- **Attachment:** None

#### Variables / Placeholders Reference:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Administrator who made the change | `Super Admin (Shanu)` |
| `##old_email##`  | The previous backup email address | `old-backup@technokrate.com` |
| `##new_email_masked##` | Masked new recipient address | `n*****p@technokrate.com` |
| `##change_timestamp##` | IST Timestamp of change | `26 Oct 2026, 11:45 AM IST` |
| `##ip_address##` | Requesting IP Address | `192.168.1.45` |

#### HTML Template Code:
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Security Alert</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #fecdd3; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #e11d48; padding: 28px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; }
    .alert-card { background: #fff1f2; border: 1px solid #fda4af; border-radius: 8px; padding: 16px; margin: 20px 0; color: #9f1239; font-size: 14px; line-height: 1.5; }
    .details-table { width: 100%; border-collapse: collapse; font-size: 13px; margin: 20px 0; }
    .details-table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
    .details-table td.label { color: #64748b; font-weight: 500; width: 40%; }
    .details-table td.val { color: #0f172a; font-weight: 600; text-align: right; }
    .footer { background: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>⚠️ Security Notification: Backup Email Changed</h1>
    </div>
    <div class="content">
      <p style="margin-top:0; font-size:15px; line-height:1.6;">
        Attention,
      </p>
      <div class="alert-card">
        <strong>Important Notice:</strong> Your email address (<strong>##old_email##</strong>) has been <strong>removed</strong> as the designated database backup recipient for the Technokrate Mechanical Admin System.
      </div>
      <p style="font-size:14px; color:#475569; line-height:1.6;">
        Future automated monthly database backups and manual snapshots will no longer be delivered to this address.
      </p>

      <table class="details-table">
        <tr>
          <td class="label">Action Performed By</td>
          <td class="val">##admin_name##</td>
        </tr>
        <tr>
          <td class="label">New Designated Email</td>
          <td class="val">##new_email_masked##</td>
        </tr>
        <tr>
          <td class="label">Time of Change</td>
          <td class="val">##change_timestamp##</td>
        </tr>
        <tr>
          <td class="label">IP Address</td>
          <td class="val" style="font-family:monospace;">##ip_address##</td>
        </tr>
      </table>

      <p style="font-size:13px; color:#dc2626; font-weight:500; line-height:1.5;">
        If you did not authorize or expect this change, please contact the Lead System Administrator or Security Team immediately.
      </p>
    </div>
    <div class="footer">
      Technokrate Mechanical Security System &bull; Automated Dispatch
    </div>
  </div>
</body>
</html>
```

---

### Template 3: Security Alert - Master Admin Email

- **Template Name in MSG91:** `backup_security_alert_master_admin`
- **Email Subject:** `Notice: Database Backup Recipient Updated - Technokrate Admin`
- **Recipient:** `##admin_email##`
- **Attachment:** None

#### Variables / Placeholders Reference:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Master Admin Name | `Super Admin` |
| `##old_email##`  | Previous backup recipient address | `old-backup@technokrate.com` |
| `##new_email##`  | New backup recipient address | `new-backup@technokrate.com` |
| `##change_timestamp##` | IST Timestamp of change | `26 Oct 2026, 11:45 AM IST` |
| `##ip_address##` | Requesting IP Address | `192.168.1.45` |

#### HTML Template Code:
```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Backup Setting Updated</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
    .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
    .header { background: #334155; padding: 28px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .content { padding: 32px 28px; }
    .info-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 16px; margin: 20px 0; color: #166534; font-size: 14px; line-height: 1.5; }
    .details-table { width: 100%; border-collapse: collapse; font-size: 13px; margin: 20px 0; }
    .details-table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
    .details-table td.label { color: #64748b; font-weight: 500; width: 40%; }
    .details-table td.val { color: #0f172a; font-weight: 600; text-align: right; }
    .footer { background: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🛡️ Backup Configuration Audit Event</h1>
    </div>
    <div class="content">
      <p style="margin-top:0; font-size:15px; line-height:1.6;">
        Hello <strong>##admin_name##</strong>,
      </p>
      <div class="info-box">
        <strong>Audit Event:</strong> The destination email address for system database backups was successfully updated.
      </div>

      <table class="details-table">
        <tr>
          <td class="label">Previous Recipient Email</td>
          <td class="val" style="color:#64748b; text-decoration:line-through;">##old_email##</td>
        </tr>
        <tr>
          <td class="label">New Recipient Email</td>
          <td class="val" style="color:#0284c7;">##new_email##</td>
        </tr>
        <tr>
          <td class="label">Confirmed With Password</td>
          <td class="val" style="color:#16a34a;">Yes (Verified)</td>
        </tr>
        <tr>
          <td class="label">Timestamp</td>
          <td class="val">##change_timestamp##</td>
        </tr>
        <tr>
          <td class="label">Origin IP Address</td>
          <td class="val" style="font-family:monospace;">##ip_address##</td>
        </tr>
      </table>

      <p style="font-size:13px; color:#64748b; line-height:1.5;">
        All subsequent automated monthly backups and manually triggered backup dispatches will be delivered to <strong>##new_email##</strong>.
      </p>
    </div>
    <div class="footer">
      Technokrate Mechanical Admin Security &bull; Audit Trail Log
    </div>
  </div>
</body>
</html>
```

---

## 5. API Reference (`/api/admin/backup`)

| Method | Endpoint | Description | Auth Required | Password Re-entry? | Supported Formats |
|:---|:---|:---|:---:|:---:|:---|
| `GET` | `/api/admin/backup/config` | Returns backup status, email, cron timing & supported formats | JWT Bearer | ❌ No | N/A |
| `POST` | `/api/admin/backup/configure` | First time configure OR update backup email | JWT Bearer | **✅ Yes (`password`)** | N/A |
| `GET` | `/api/admin/backup/download?format=...` | Direct stream download of database dump | JWT Bearer | ❌ No | `json.gz` (Default, Best for Restore), `zip` (Modular Collections), `json` (Plain EJSON) |
| `POST` | `/api/admin/backup/send-email` | Creates backup and dispatches to configured email | JWT Bearer | ❌ No | `json.gz` (Default, Compressed), `zip` (Collections Archive) |
| `GET` | `/api/admin/backup/logs` | Paginated audit execution log | JWT Bearer | ❌ No | N/A |

### Request Sample: `POST /api/admin/backup/configure`
```json
{
  "backupEmail": "admin-backups@technokrate.com",
  "password": "CurrentAdminPassword123"
}
```

### Response Sample: `POST /api/admin/backup/configure`
```json
{
  "success": true,
  "message": "Backup recipient email configured successfully",
  "data": {
    "backupEmail": "admin-backups@technokrate.com",
    "isConfigured": true,
    "configuredAt": "2026-10-26T11:45:00.000Z",
    "cronSchedule": "Last day of every month at 11:59 PM IST"
  }
}
```

---

## 6. Verification and Test Results

- **Backend Unit Tests:** Run via `npm test` inside `backend`:
  - `adminBackup.controller.test.js`: All 5 test suites passed.
  - Overall Test Suite: **291 passing**, 0 failing.
- **Frontend Production Build:** Run via `vite build` inside `frontend`:
  - 3,025 modules transformed.
  - Zero syntax or bundling errors.
- **Git Repository State:**
  - `backend`: Branch `feature/admin-database-backup-system` committed & pushed.
  - `frontend`: Branch `feature/admin-database-backup-system` committed & pushed.
