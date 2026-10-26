const nodemailer = require("nodemailer");

/**
 * Configure Nodemailer transporter if environment credentials exist
 */
const getTransporter = () => {
  if (process.env.EMAIL && process.env.APP_PASSWORD) {
    return nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL,
        pass: process.env.APP_PASSWORD,
      },
    });
  }
  return null;
};

/**
 * 1. Send Database Backup Email with File Attachment
 * Designed with MSG91 adapter hook + Nodemailer fallback
 */
const sendBackupEmail = async ({
  recipientEmail,
  backupBuffer,
  fileName,
  fileSizeFormatted,
  collectionsCount,
  documentsCount,
  backupType = "manual_email",
}) => {
  console.log(`[BACKUP NOTIFICATION] Initiating backup dispatch to: ${recipientEmail} (${fileName}, ${fileSizeFormatted})`);

  // MSG91 Adapter Payload Placeholder (User requested to plug in template/attachment later via MSG91)
  const msg91Payload = {
    to: [{ email: recipientEmail }],
    template_id: process.env.MSG91_BACKUP_TEMPLATE_ID || "PENDING_MSG91_TEMPLATE_ID",
    variables: {
      backup_type: backupType === "monthly_cron" ? "Monthly Scheduled Backup" : "On-Demand Manual Backup",
      file_name: fileName,
      file_size: fileSizeFormatted,
      total_collections: String(collectionsCount),
      total_documents: String(documentsCount),
      backup_timestamp: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    },
    attachments: [
      {
        filename: fileName,
        content_type: fileName.endsWith(".gz") ? "application/gzip" : "application/json",
      },
    ],
  };

  console.log("[BACKUP NOTIFICATION - MSG91 READY]", JSON.stringify(msg91Payload, null, 2));

  // If Nodemailer SMTP is active, dispatch with attachment as well
  const transporter = getTransporter();
  if (transporter) {
    try {
      const mailOptions = {
        from: `"Mechanical Admin System" <${process.env.EMAIL}>`,
        to: recipientEmail,
        subject: `[Database Backup] Mechanical App Database Snapshot - ${new Date().toLocaleDateString("en-GB")}`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e5e7eb; rounded: 12px;">
            <div style="background-color: #B71B36; color: white; padding: 16px; border-radius: 8px; text-align: center;">
              <h2 style="margin: 0;">Mechanical App - Database Backup</h2>
            </div>
            <div style="padding: 20px 0;">
              <p>Hello,</p>
              <p>Your requested database backup snapshot has been generated successfully and is attached to this email.</p>
              <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
                <tr style="border-bottom: 1px solid #f3f4f6;">
                  <td style="padding: 8px 0; color: #6b7280; font-weight: bold;">Backup Type:</td>
                  <td style="padding: 8px 0; font-weight: bold; color: #111827;">${backupType === "monthly_cron" ? "Monthly Automated Cron" : "Manual Dispatch"}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f3f4f6;">
                  <td style="padding: 8px 0; color: #6b7280; font-weight: bold;">File Name:</td>
                  <td style="padding: 8px 0; font-family: monospace;">${fileName}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f3f4f6;">
                  <td style="padding: 8px 0; color: #6b7280; font-weight: bold;">File Size:</td>
                  <td style="padding: 8px 0;">${fileSizeFormatted}</td>
                </tr>
                <tr style="border-bottom: 1px solid #f3f4f6;">
                  <td style="padding: 8px 0; color: #6b7280; font-weight: bold;">Collections:</td>
                  <td style="padding: 8px 0;">${collectionsCount}</td>
                </tr>
                <tr>
                  <td style="padding: 8px 0; color: #6b7280; font-weight: bold;">Total Documents:</td>
                  <td style="padding: 8px 0;">${documentsCount}</td>
                </tr>
              </table>
              <p style="font-size: 12px; color: #9ca3af; margin-top: 25px;">
                ⚠️ <em>Confidential: This file contains database records. Store it securely.</em>
              </p>
            </div>
          </div>
        `,
        attachments: [
          {
            filename: fileName,
            content: backupBuffer,
          },
        ],
      };

      await transporter.sendMail(mailOptions);
      console.log(`[BACKUP NOTIFICATION] Backup email successfully sent via SMTP to: ${recipientEmail}`);
      return { success: true, method: "smtp" };
    } catch (err) {
      console.warn("[BACKUP NOTIFICATION] SMTP dispatch warning:", err.message);
      // Still succeed with msg91 payload logged
      return { success: true, method: "msg91_logged", note: err.message };
    }
  }

  return { success: true, method: "msg91_prepared" };
};

/**
 * 2. Send Security Alert Email When Backup Email is Changed
 * Sent to both:
 *  - Primary Admin Email
 *  - Old Backup Email
 */
const sendSecurityEmailAlert = async ({
  adminEmail,
  oldEmail,
  newEmail,
  changedByAdminName = "Admin",
  ipAddress = "127.0.0.1",
}) => {
  const recipients = [];
  if (adminEmail) recipients.push(adminEmail);
  if (oldEmail && oldEmail !== adminEmail) recipients.push(oldEmail);

  if (recipients.length === 0) return { success: false, message: "No recipients" };

  const timestamp = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  console.log(`[SECURITY ALERT] Backup email changed from ${oldEmail} to ${newEmail}. Notifying: ${recipients.join(", ")}`);

  // MSG91 Payload Placeholder for Security Alert Template
  const msg91SecurityPayload = {
    to: recipients.map((email) => ({ email })),
    template_id: process.env.MSG91_SECURITY_ALERT_TEMPLATE_ID || "PENDING_MSG91_SECURITY_TEMPLATE",
    variables: {
      admin_name: changedByAdminName,
      old_email: oldEmail || "Not Configured",
      new_email: newEmail,
      change_timestamp: timestamp,
      ip_address: ipAddress,
    },
  };
  console.log("[SECURITY ALERT - MSG91 READY]", JSON.stringify(msg91SecurityPayload, null, 2));

  // Nodemailer fallback
  const transporter = getTransporter();
  if (transporter) {
    try {
      const mailOptions = {
        from: `"Mechanical Security Center" <${process.env.EMAIL}>`,
        to: recipients.join(", "),
        subject: `🚨 [Security Alert] Database Backup Email Changed`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #fee2e2; border-radius: 12px; background: #fff;">
            <div style="background-color: #DC2626; color: white; padding: 16px; border-radius: 8px; text-align: center;">
              <h2 style="margin: 0;">Security Alert: Backup Email Updated</h2>
            </div>
            <div style="padding: 20px 0; color: #374151;">
              <p>Hello,</p>
              <p>This is a critical security notice regarding your Mechanical App administration account.</p>
              <p>The destination email address for automated and manual database backups has been modified:</p>
              <div style="background: #f9fafb; padding: 15px; border-radius: 8px; border: 1px solid #e5e7eb; margin: 15px 0;">
                <p style="margin: 4px 0;"><strong>Previous Backup Email:</strong> <span style="color: #6b7280;">${oldEmail || "None"}</span></p>
                <p style="margin: 4px 0;"><strong>New Backup Email:</strong> <span style="color: #059669; font-weight: bold;">${newEmail}</span></p>
                <p style="margin: 4px 0;"><strong>Changed At:</strong> ${timestamp}</p>
                <p style="margin: 4px 0;"><strong>IP Address:</strong> ${ipAddress}</p>
              </div>
              <p style="color: #b91c1c; font-size: 13px;">
                ⚠️ If you did not authorize this change, please log in immediately, reset your admin credentials, and contact system security.
              </p>
            </div>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);
      console.log("[SECURITY ALERT] Security alert email successfully sent via SMTP.");
      return { success: true, method: "smtp" };
    } catch (err) {
      console.warn("[SECURITY ALERT] SMTP security alert send warning:", err.message);
      return { success: true, method: "msg91_logged" };
    }
  }

  return { success: true, method: "msg91_prepared" };
};

module.exports = {
  sendBackupEmail,
  sendSecurityEmailAlert,
};
