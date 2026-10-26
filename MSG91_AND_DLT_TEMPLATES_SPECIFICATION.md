# Technokrate Mechanical - Complete DLT SMS & MSG91 Email Templates Specification

**Document Purpose:** Master guide for DLT Registration & MSG91 Template Configuration.  
**Target Audience:** DLT Operator / MSG91 Integration Engineer.  
**Project:** Technokrate Mechanical Management System (Admin Web Portal + Sales Executive Mobile App).  

---

## 📋 Master Overview Table

| # | Feature / Purpose | Channel | API Endpoint | Source Code File Path | DLT / MSG91 Template Name |
|:---:|:---|:---:|:---|:---|:---|
| **1** | **Customer Mobile Verification OTP** | **SMS (DLT)** | `POST /api/sales/customers/send-otp` | `backend/controllers/sales/salesCustomer.controller.js` | `customer_registration_otp` |
| **2** | **Sales Executive Password Reset OTP (SMS)** | **SMS (DLT)** | `POST /api/sales/auth/forgot-password` | `backend/controllers/sales/salesAuth.controller.js` | `executive_forgot_password_sms` |
| **3** | **Sales Executive Password Reset OTP (Email)** | **Email (MSG91)** | `POST /api/sales/auth/forgot-password` | `backend/controllers/sales/salesAuth.controller.js` | `executive_forgot_password_email` |
| **4** | **Admin Portal Password Reset OTP** | **Email (MSG91)** | `POST /api/admin/send-otp` | `backend/controllers/admin/admin.controller.js` | `admin_forgot_password_email` |
| **5** | **Database Backup Snapshot (with Attachment)** | **Email (MSG91)** | `POST /api/admin/backup/send-email` & Monthly Cron | `backend/utils/backupNotificationService.js` | `admin_database_backup_dispatch` |
| **6** | **Backup Security Alert (Old Recipient Email)** | **Email (MSG91)** | `POST /api/admin/backup/configure` | `backend/utils/backupNotificationService.js` | `backup_security_alert_old_email` |
| **7** | **Backup Security Alert (Master Admin Email)** | **Email (MSG91)** | `POST /api/admin/backup/configure` | `backend/utils/backupNotificationService.js` | `backup_security_alert_master_admin` |

---

# SECTION 1: DLT SMS TEMPLATES (TRAI / Indian Operators)

> [!IMPORTANT]
> **DLT Configuration Guidelines:**
> - **Category:** Service Implicit / Transactional (OTP).
> - **Sender Header / ID:** `MOREAP` or `TECKNO` (6-character uppercase header registered on DLT portal).
> - **Variable Format:** `{#var#}` for DLT portal registration; will be populated with numeric OTP and company name.

---

### Template 1: Customer Onboarding Mobile Verification OTP

- **Use Case / Reason:** When Sales Executive inputs a new customer's mobile number in the Sales App and taps **"Verify"**, this 4-digit OTP is sent to the customer's phone to authenticate the number before onboarding.
- **Route / API Path:** `POST /api/sales/customers/send-otp`
- **Controller File:** `backend/controllers/sales/salesCustomer.controller.js` (Lines 40–95)
- **DLT Message Type:** Service Implicit (OTP)
- **Target Recipient:** Customer's 10-digit mobile number (`phone`)
- **DLT Variables:**
  - `{#var#}` 1: Company / Brand Name (`MORE`)
  - `{#var#}` 2: 4-digit Numeric OTP (e.g. `4829`)
  - `{#var#}` 3: Validity in minutes (`10`)
  - `{#var#}` 4: Entity Brand Signature (`Technokrate MORE`)

#### DLT Template Content to Register:
```text
Your verification OTP for customer onboarding on {#var#} is {#var#}. Valid for {#var#} minutes. Do not share this OTP with anyone. - {#var#}
```

#### Sample Rendered SMS:
> *Your verification OTP for customer onboarding on MORE is 4829. Valid for 10 minutes. Do not share this OTP with anyone. - Technokrate MORE*

---

### Template 2: Sales Executive Password Reset OTP (SMS)

- **Use Case / Reason:** When a Sales Executive forgets their app password and requests a reset OTP to their registered mobile number on the login screen.
- **Route / API Path:** `POST /api/sales/auth/forgot-password`
- **Controller File:** `backend/controllers/sales/salesAuth.controller.js` (Lines 163–260)
- **DLT Message Type:** Service Implicit (OTP)
- **Target Recipient:** Sales Executive's mobile number (`mobileNumber`)
- **DLT Variables:**
  - `{#var#}` 1: Brand / App Name (`MORE Sales App`)
  - `{#var#}` 2: 4-digit Numeric OTP (e.g. `7193`)
  - `{#var#}` 3: Validity in minutes (`10`)
  - `{#var#}` 4: Entity Brand Signature (`Technokrate MORE`)

#### DLT Template Content to Register:
```text
Your OTP to reset your password on {#var#} is {#var#}. Valid for {#var#} minutes. Please do not disclose it to anyone. - {#var#}
```

#### Sample Rendered SMS:
> *Your OTP to reset your password on MORE Sales App is 7193. Valid for 10 minutes. Please do not disclose it to anyone. - Technokrate MORE*

---

# SECTION 2: MSG91 EMAIL TEMPLATES

> [!NOTE]
> All email templates should be created in the **MSG91 Email Template Builder**.  
> Variables in MSG91 use the syntax `##variable_name##`.

---

### Template 3: Sales Executive Password Reset OTP (Email)

- **Use Case / Reason:** Sent to the Sales Executive's registered email address when they trigger **Forgot Password** on the Sales Executive App.
- **Route / API Path:** `POST /api/sales/auth/forgot-password`
- **Controller File:** `backend/controllers/sales/salesAuth.controller.js` (Lines 211–248)
- **Suggested MSG91 Template Slug:** `executive_forgot_password_email`
- **Email Subject:** `##company## Sales App - Password Reset Verification Code`
- **Target Recipient:** `##email##` (Sales Executive Email)

#### Dynamic Variables Table:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##name##` | Sales Executive Full Name | `Rohan Sharma` |
| `##otp##` | 4-Digit Numeric OTP | `5821` |
| `##company##` | Company Name | `MORE Mechanical` |
| `##validity##` | Expiry duration | `10 minutes` |

#### Ready-to-Use HTML Template (Copy & Paste into MSG91):
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Password Reset OTP</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background: #9b111e; padding: 28px 24px; text-align: center; color: #ffffff;">
      <h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em;">##company## Sales App</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Password Reset Request</p>
    </div>
    <div style="padding: 32px 28px;">
      <p style="margin-top: 0; font-size: 15px; line-height: 1.6;">Hello <strong>##name##</strong>,</p>
      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        We received a request to reset your password for the Sales Executive Mobile App. Please use the following 4-digit verification code:
      </p>
      <div style="text-align: center; margin: 28px 0;">
        <div style="display: inline-block; background: #fef2f2; border: 2px dashed #9b111e; border-radius: 12px; padding: 14px 36px;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #9b111e; font-family: monospace;">##otp##</span>
        </div>
      </div>
      <p style="font-size: 13px; color: #64748b; text-align: center; margin: 0 0 20px;">
        ⏱️ This OTP is valid for <strong>##validity##</strong>. Do not share this code with anyone.
      </p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 12px; color: #64748b; line-height: 1.5;">
        If you did not request this password reset, please ignore this email or contact your administrator immediately.
      </div>
    </div>
    <div style="background: #f8fafc; padding: 16px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
      &copy; ##company## Management System &bull; Automated Security Service
    </div>
  </div>
</body>
</html>
```

---

### Template 4: Admin Portal Password Reset OTP (Email)

- **Use Case / Reason:** When the System Administrator clicks **"Forgot Password"** on the Admin Web Portal login page (`/forget-password`), this OTP is sent to verify admin identity before allowing a password reset.
- **Route / API Path:** `POST /api/admin/send-otp`
- **Controller File:** `backend/controllers/admin/admin.controller.js` (Lines 139–177)
- **Frontend Page:** `frontend/src/pages/auth/forgetpassword/OtpGenaretPage.jsx` & `VerifyOtpPage.jsx`
- **Suggested MSG91 Template Slug:** `admin_forgot_password_email`
- **Email Subject:** `Technokrate Admin Portal - Password Reset OTP Code`
- **Target Recipient:** `##email##` (Admin Email)

#### Dynamic Variables Table:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Admin Username | `Super Admin` |
| `##otp##` | 4-Digit Numeric OTP | `8420` |
| `##validity##` | Expiry duration | `10 minutes` |

#### Ready-to-Use HTML Template (Copy & Paste into MSG91):
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Admin Password Reset OTP</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background: #B71B36; padding: 28px 24px; text-align: center; color: #ffffff;">
      <h2 style="margin: 0; font-size: 20px; font-weight: 700;">Technokrate Admin Portal</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Administrator Account Security</p>
    </div>
    <div style="padding: 32px 28px;">
      <p style="margin-top: 0; font-size: 15px; line-height: 1.6;">Hello <strong>##admin_name##</strong>,</p>
      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        You have requested a one-time password to reset your Admin Portal credentials. Please use the OTP below:
      </p>
      <div style="text-align: center; margin: 26px 0;">
        <div style="display: inline-block; background: #fff1f2; border: 2px dashed #B71B36; border-radius: 12px; padding: 14px 36px;">
          <span style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #B71B36; font-family: monospace;">##otp##</span>
        </div>
      </div>
      <p style="font-size: 13px; color: #64748b; text-align: center; margin: 0 0 20px;">
        ⏳ Valid for <strong>##validity##</strong>. Never disclose this OTP to anyone.
      </p>
      <div style="background: #fffbeb; border: 1px solid #fef3c7; border-radius: 8px; padding: 12px; font-size: 12px; color: #92400e; line-height: 1.5;">
        🔒 <strong>Security Warning:</strong> Administrator accounts have complete control over company data. If you did not initiate this request, change your credentials immediately.
      </div>
    </div>
    <div style="background: #f8fafc; padding: 16px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
      Technokrate Mechanical Admin Security &bull; Confidential
    </div>
  </div>
</body>
</html>
```

---

### Template 5: Database Backup Snapshot (With Attachment)

- **Use Case / Reason:** 
  1. Triggered on the **last day of every month at 11:59 PM IST** by the automated node-cron scheduler.
  2. Triggered on-demand when the Admin clicks **"Send Backup to Email"** from the Admin Backup Dashboard.
- **Attachment Type:** GZIP Compressed Canonical JSON (`.json.gz`) or Collections ZIP (`.zip`).
- **Route / API Path:** `POST /api/admin/backup/send-email` & `backend/cron/monthlyBackup.cron.js`
- **File Location:** `backend/utils/backupNotificationService.js` (Lines 23–125)
- **Suggested MSG91 Template Slug:** `admin_database_backup_dispatch`
- **Email Subject:** `[Technokrate Backup] Database Snapshot - ##backup_date## (##backup_type##)`
- **Target Recipient:** Configured backup email (`##backup_email##`)

#### Dynamic Variables Table:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Admin user / recipient name | `Super Admin` |
| `##backup_type##` | Execution trigger source | `Automated Monthly Cron` / `Manual On-Demand` |
| `##backup_date##` | Short date (IST) | `31 Oct 2026` |
| `##backup_timestamp##` | Full timestamp (IST) | `31 Oct 2026, 11:59 PM IST` |
| `##file_name##` | Name of backup attachment | `mechanical_db_backup_2026-10-31_235900.json.gz` |
| `##file_size##` | Formatted attachment size | `1.85 MB` |
| `##total_collections##` | Number of collections dumped | `25` |
| `##total_documents##` | Total database documents | `18,450` |
| `##database_name##` | MongoDB Database Name | `mechanical-db` |
| `##next_scheduled##` | Next automated backup timing | `30 Nov 2026, 11:59 PM IST` |

#### Ready-to-Use HTML Template (Copy & Paste into MSG91):
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Database Backup Snapshot</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f6f9; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%); padding: 32px 24px; text-align: center; color: #ffffff;">
      <h1 style="margin: 0 0 6px 0; font-size: 22px; font-weight: 700; letter-spacing: -0.02em;">Database Backup Snapshot</h1>
      <p style="margin: 0; font-size: 13px; opacity: 0.9;">Technokrate Mechanical Management System</p>
      <div style="margin-top: 10px;">
        <span style="display: inline-block; padding: 4px 12px; background: rgba(255,255,255,0.2); border-radius: 9999px; font-size: 11px; font-weight: 600; text-transform: uppercase;">##backup_type##</span>
      </div>
    </div>
    <div style="padding: 32px 28px;">
      <p style="margin-top: 0; font-size: 15px; line-height: 1.6;">Hello <strong>##admin_name##</strong>,</p>
      <p style="font-size: 14px; color: #475569; line-height: 1.6;">
        A complete MongoDB database snapshot has been generated and is attached to this email. Please review the execution metrics below:
      </p>

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        <tr>
          <td style="width: 50%; padding: 8px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase;">Database</div>
              <div style="font-size: 15px; font-weight: 700; color: #0f172a; font-family: monospace;">##database_name##</div>
            </div>
          </td>
          <td style="width: 50%; padding: 8px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase;">File Size</div>
              <div style="font-size: 15px; font-weight: 700; color: #0f172a;">##file_size##</div>
            </div>
          </td>
        </tr>
        <tr>
          <td style="width: 50%; padding: 8px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase;">Collections Dumped</div>
              <div style="font-size: 15px; font-weight: 700; color: #0f172a;">##total_collections##</div>
            </div>
          </td>
          <td style="width: 50%; padding: 8px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px;">
              <div style="font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase;">Total Documents</div>
              <div style="font-size: 15px; font-weight: 700; color: #0f172a;">##total_documents##</div>
            </div>
          </td>
        </tr>
      </table>

      <div style="background: #eff6ff; border: 1px dashed #3b82f6; border-radius: 8px; padding: 14px; margin: 20px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #1e40af;">📦 File Attachment:</div>
        <div style="font-family: monospace; font-size: 13px; color: #1d4ed8; font-weight: 600; margin-top: 4px;">##file_name##</div>
        <div style="font-size: 11px; color: #60a5fa; margin-top: 2px;">Format: Canonical Extended BSON JSON (Compressed)</div>
      </div>

      <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin: 15px 0;">
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Timestamp:</td>
          <td style="padding: 6px 0; font-weight: 600; text-align: right;">##backup_timestamp##</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #64748b;">Next Scheduled Cron:</td>
          <td style="padding: 6px 0; font-weight: 600; text-align: right; color: #0284c7;">##next_scheduled##</td>
        </tr>
      </table>

      <div style="background: #fffbeb; border: 1px solid #fef3c7; border-radius: 6px; padding: 12px; font-size: 12px; color: #92400e; line-height: 1.5; margin-top: 20px;">
        🔒 <strong>Confidentiality Notice:</strong> This archive contains full business and customer data records. Store this file securely and do not forward to unauthorized recipients.
      </div>
    </div>
    <div style="background: #f8fafc; padding: 16px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
      Technokrate Mechanical Admin System &bull; Automated Backup Engine
    </div>
  </div>
</body>
</html>
```

---

### Template 6: Security Alert - Old Recipient Email (Backup Email Changed)

- **Use Case / Reason:** When the Admin changes the designated backup recipient email, this security warning is dispatched to the **OLD email address** informing them that their address has been removed as the backup destination.
- **Route / API Path:** `POST /api/admin/backup/configure`
- **File Location:** `backend/utils/backupNotificationService.js` (Lines 130–200)
- **Suggested MSG91 Template Slug:** `backup_security_alert_old_email`
- **Email Subject:** `SECURITY ALERT: Backup Recipient Email Removed - Technokrate Admin`
- **Target Recipient:** Previous backup email (`##old_email##`)

#### Dynamic Variables Table:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Admin user who made the change | `Super Admin (Shanu)` |
| `##old_email##` | Previous backup email address | `old-backup@technokrate.com` |
| `##new_email_masked##` | Masked new recipient address | `n*****p@technokrate.com` |
| `##change_timestamp##` | IST Timestamp of change | `26 Oct 2026, 12:45 PM IST` |
| `##ip_address##` | Origin IP Address of request | `192.168.1.45` |

#### Ready-to-Use HTML Template (Copy & Paste into MSG91):
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Security Alert</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #fecdd3; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background: #e11d48; padding: 26px 24px; text-align: center; color: #ffffff;">
      <h2 style="margin: 0; font-size: 20px; font-weight: 700;">⚠️ Security Notification</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Backup Email Destination Changed</p>
    </div>
    <div style="padding: 30px 26px;">
      <div style="background: #fff1f2; border: 1px solid #fda4af; border-radius: 8px; padding: 14px; margin-bottom: 20px; color: #9f1239; font-size: 13px; line-height: 1.5;">
        <strong>Notice:</strong> Your email address (<strong>##old_email##</strong>) has been <strong>removed</strong> as the designated database backup recipient for Technokrate Mechanical. Future backups will no longer be delivered to this address.
      </div>

      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 20px 0;">
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">Modified By:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right;">##admin_name##</td>
        </tr>
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">New Destination:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; font-family: monospace;">##new_email_masked##</td>
        </tr>
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">Time of Change:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right;">##change_timestamp##</td>
        </tr>
        <tr>
          <td style="padding: 9px 0; color: #64748b;">Origin IP Address:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; font-family: monospace;">##ip_address##</td>
        </tr>
      </table>

      <p style="font-size: 12px; color: #dc2626; line-height: 1.5; margin-top: 20px;">
        If you did not authorize this change or suspect unauthorized admin account access, please report this to your IT Security Lead immediately.
      </p>
    </div>
    <div style="background: #f8fafc; padding: 16px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
      Technokrate Mechanical Admin Security &bull; Automated Dispatch
    </div>
  </div>
</body>
</html>
```

---

### Template 7: Security Notification - Master Admin Email (Backup Email Changed)

- **Use Case / Reason:** When any administrator updates the backup recipient email with password confirmation, this audit confirmation is dispatched to the **Master Admin primary email** for administrative oversight.
- **Route / API Path:** `POST /api/admin/backup/configure`
- **File Location:** `backend/utils/backupNotificationService.js` (Lines 130–200)
- **Suggested MSG91 Template Slug:** `backup_security_alert_master_admin`
- **Email Subject:** `Audit Notice: Database Backup Recipient Updated - Technokrate Admin`
- **Target Recipient:** Master Admin Email (`##admin_email##`)

#### Dynamic Variables Table:
| Variable Name | Description | Example Value |
|:---|:---|:---|
| `##admin_name##` | Master Admin Name | `Super Admin` |
| `##old_email##` | Previous backup recipient | `old-backup@technokrate.com` |
| `##new_email##` | New backup recipient | `new-backup@technokrate.com` |
| `##change_timestamp##` | IST Timestamp of change | `26 Oct 2026, 12:45 PM IST` |
| `##ip_address##` | Origin IP Address of request | `192.168.1.45` |

#### Ready-to-Use HTML Template (Copy & Paste into MSG91):
```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Backup Setting Updated</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
  <div style="max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background: #334155; padding: 26px 24px; text-align: center; color: #ffffff;">
      <h2 style="margin: 0; font-size: 20px; font-weight: 700;">🛡️ Audit Event: Backup Email Updated</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">Technokrate System Administration</p>
    </div>
    <div style="padding: 30px 26px;">
      <p style="margin-top: 0; font-size: 14px; line-height: 1.6;">Hello <strong>##admin_name##</strong>,</p>
      <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px; margin: 18px 0; color: #166534; font-size: 13px; line-height: 1.5;">
        <strong>Audit Log:</strong> The destination email address for system database backups was successfully updated after current admin password verification.
      </div>

      <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 20px 0;">
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">Previous Recipient:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; color: #64748b; text-decoration: line-through;">##old_email##</td>
        </tr>
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">New Recipient:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; color: #0284c7;">##new_email##</td>
        </tr>
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">Password Verified:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; color: #16a34a;">Yes (Confirmed)</td>
        </tr>
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 9px 0; color: #64748b;">Timestamp:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right;">##change_timestamp##</td>
        </tr>
        <tr>
          <td style="padding: 9px 0; color: #64748b;">Origin IP Address:</td>
          <td style="padding: 9px 0; font-weight: 600; text-align: right; font-family: monospace;">##ip_address##</td>
        </tr>
      </table>

      <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin-top: 18px;">
        All subsequent automated monthly backups and manually triggered backup dispatches will be delivered to <strong>##new_email##</strong>.
      </p>
    </div>
    <div style="background: #f8fafc; padding: 16px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9;">
      Technokrate Mechanical Admin Security &bull; Audit Trail Log
    </div>
  </div>
</body>
</html>
```

---

# SECTION 3: MSG91 API PAYLOAD FORMAT REFERENCE (FOR DEVELOPERS)

Once the DLT SMS and MSG91 Email templates are created and template IDs are obtained, configure the `.env` variables in `backend/.env`:

```env
# MSG91 Credentials
MSG91_AUTH_KEY=your_msg91_auth_key_here
MSG91_DOMAIN=your_verified_domain.com
MSG91_FROM_EMAIL=no-reply@your_verified_domain.com
MSG91_FROM_NAME="Technokrate Admin System"

# MSG91 DLT SMS Flow / Template IDs
MSG91_SMS_CUSTOMER_OTP_TEMPLATE_ID=your_dlt_customer_otp_template_id
MSG91_SMS_EXECUTIVE_OTP_TEMPLATE_ID=your_dlt_executive_otp_template_id

# MSG91 Email Template Slugs / IDs
MSG91_EMAIL_EXECUTIVE_OTP_TEMPLATE_ID=executive_forgot_password_email
MSG91_EMAIL_ADMIN_OTP_TEMPLATE_ID=admin_forgot_password_email
MSG91_BACKUP_TEMPLATE_ID=admin_database_backup_dispatch
MSG91_SECURITY_ALERT_OLD_EMAIL_TEMPLATE_ID=backup_security_alert_old_email
MSG91_SECURITY_ALERT_ADMIN_TEMPLATE_ID=backup_security_alert_master_admin
```

### MSG91 Email API v5 Payload Structure:
```json
{
  "to": [
    {
      "name": "Super Admin",
      "email": "recipient@technokrate.com"
    }
  ],
  "from": {
    "name": "Technokrate Admin System",
    "email": "no-reply@yourdomain.com"
  },
  "domain": "yourdomain.com",
  "template_id": "admin_database_backup_dispatch",
  "variables": {
    "admin_name": "Super Admin",
    "backup_type": "Automated Monthly Cron",
    "backup_date": "31 Oct 2026",
    "backup_timestamp": "31 Oct 2026, 11:59 PM IST",
    "file_name": "mechanical_db_backup_2026-10-31_235900.json.gz",
    "file_size": "1.85 MB",
    "total_collections": "25",
    "total_documents": "18,450",
    "database_name": "mechanical-db",
    "next_scheduled": "30 Nov 2026, 11:59 PM IST"
  },
  "attachments": [
    {
      "filePath": "https://your-domain.com/path/to/backup.json.gz",
      "fileName": "mechanical_db_backup_2026-10-31_235900.json.gz"
    }
  ]
}
```
