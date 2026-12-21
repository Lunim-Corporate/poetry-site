import { Resend } from "resend";
import nodemailer from "nodemailer";

export interface EmailEntry {
  name: string;
  email: string;
  quantity: number;
  priceGBP: number;
  paymentId: string;
  reference: string;
  /** Book titles in order; used for admin email listing. */
  bookTitles?: string[];
  shipping: {
    name: string;
    street: string;
    town: string;
    postcode: string;
    country: string;
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("Missing RESEND_API_KEY environment variable.");
  return new Resend(apiKey);
}

interface EmailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}

function hasMailtrapCredentials(): boolean {
  const user =
    process.env.MAILTRAP_USER?.trim() ||
    process.env.MAILTRAP_USERNAME?.trim();
  const pass = process.env.MAILTRAP_PASSWORD?.trim();
  return Boolean(user && pass);
}

async function sendViaMailtrap(message: EmailMessage): Promise<void> {
  const host =
    process.env.MAILTRAP_HOST?.trim() || "sandbox.smtp.mailtrap.io";
  const port = Number(process.env.MAILTRAP_PORT || "2525");
  const user =
    process.env.MAILTRAP_USER?.trim() ||
    process.env.MAILTRAP_USERNAME?.trim();
  const pass = process.env.MAILTRAP_PASSWORD?.trim();

  if (
    host !== "sandbox.smtp.mailtrap.io" ||
    port !== 2525 ||
    !user ||
    !pass
  ) {
    throw new Error(
      "Missing or invalid Mailtrap sandbox configuration."
    );
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: false,
    requireTLS: true,
    auth: {
      user,
      pass,
    },
  });

  await transporter.sendMail(message);
  console.info("[email] Message sent to Mailtrap sandbox.");
}

async function sendViaMailhog(message: EmailMessage): Promise<void> {
  const host = process.env.MAILHOG_HOST?.trim() || "localhost";
  const port = Number(process.env.MAILHOG_PORT || "1025");

  if (!Number.isFinite(port) || port <= 0) {
    throw new Error("Invalid MAILHOG_PORT configuration.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: false,
  });

  await transporter.sendMail(message);
  console.info(
    "[email] Message sent to MailHog (http://localhost:8025)."
  );
}

async function sendEmail(message: EmailMessage): Promise<void> {
  const transport = process.env.EMAIL_TRANSPORT
    ?.trim()
    .toLowerCase();

  // Local/dev: Mailtrap when credentials are set, otherwise MailHog.
  if (process.env.NODE_ENV !== "production") {
    if (hasMailtrapCredentials() || transport === "mailtrap") {
      await sendViaMailtrap(message);
      return;
    }

    await sendViaMailhog(message);
    return;
  }

  // Reject unsupported transport configurations in production.
  if (transport && transport !== "resend") {
    throw new Error("Unsupported email transport.");
  }

  // Preserve the existing production Resend integration.
  const resend = getResend();

  const { error } = await resend.emails.send(message);

  if (error) {
    throw new Error(`Resend email delivery failed: ${error.message}`);
  }
}

const RESEND_BATCH_LIMIT = 100;

/**
 * Sends many messages: in production via Resend's batch API (100 per call);
 * locally one at a time. Failures are logged rather than thrown, so one bad
 * address doesn't stop the rest.
 */
async function sendEmails(messages: EmailMessage[]): Promise<void> {
  if (messages.length === 0) return;

  const transport = process.env.EMAIL_TRANSPORT?.trim().toLowerCase();
  if (
    process.env.NODE_ENV === "production" &&
    (!transport || transport === "resend")
  ) {
    const resend = getResend();
    for (let i = 0; i < messages.length; i += RESEND_BATCH_LIMIT) {
      const chunk = messages.slice(i, i + RESEND_BATCH_LIMIT);
      try {
        const { error } = await resend.batch.send(chunk);
        if (error) {
          console.error(
            `[email] Resend batch of ${chunk.length} failed: ${error.message}`
          );
        }
      } catch (error) {
        console.error(`[email] Resend batch of ${chunk.length} failed`, error);
      }
    }
    return;
  }

  for (const message of messages) {
    try {
      await sendEmail(message);
    } catch (error) {
      console.error(`[email] Failed to send "${message.subject}"`, error);
    }
  }
}

const BRAND = "Maya Poetry Book Awards";

/** Branded layout shared by the judging notifications (same look as signup confirmation). */
function renderBrandedEmail(input: {
  title: string;
  name: string;
  /** Trusted HTML blocks; escape any user data before passing it in. */
  bodyHtml: string[];
}): string {
  const year = new Date().getFullYear();
  const paragraphStyle =
    "margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;";
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(input.title)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: Georgia, 'Times New Roman', serif; background-color: #f4f4f4;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f4; padding: 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
          <tr>
            <td style="background-color: #1e3a5f; padding: 24px 40px;">
              <p style="margin: 0; color: #ffffff; font-size: 20px; font-weight: bold; letter-spacing: 0.02em;">
                ${escapeHtml(BRAND)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px; font-family: Arial, sans-serif;">
              <p style="${paragraphStyle}">
                Hi ${escapeHtml(input.name.trim() || "there")},
              </p>
              ${input.bodyHtml.map((html) => `<div style="${paragraphStyle}">${html}</div>`).join("\n              ")}
              <p style="margin: 30px 0 0 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Best wishes,
              </p>
              <p style="margin: 0; color: #333333; font-size: 16px; line-height: 1.5;">
                <strong>Team Maya</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #e0e0e0;">
              <p style="margin: 0; color: #999999; font-size: 12px; line-height: 1.5; font-family: Arial, sans-serif;">
                © ${year} ${escapeHtml(BRAND)}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

function bookList(items: string[]): string {
  return `<ul style="margin: 0; padding-left: 20px;">${items
    .map((item) => `<li style="margin: 0 0 6px 0;">${item}</li>`)
    .join("")}</ul>`;
}

function titleList(titles: string[]): string {
  return bookList(titles.map((title) => `<strong>${escapeHtml(title)}</strong>`));
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

function judgingMessage(input: {
  to: string;
  subject: string;
  title: string;
  name: string;
  bodyHtml: string[];
}): EmailMessage {
  return {
    from: process.env.EMAIL_FROM!,
    to: input.to,
    subject: `[${BRAND}] ${input.subject}`,
    html: renderBrandedEmail(input),
  };
}

/** 1) A filter judge has marked every book in the entrant's submission as received. */
export async function sendBooksReceivedEmail(input: {
  to: string;
  name: string;
  competitionName: string;
  reference: string;
  bookTitles: string[];
}): Promise<void> {
  const count = input.bookTitles.length;
  await sendEmails([
    judgingMessage({
      to: input.to,
      name: input.name,
      subject: plural(count, "Your book has arrived", "Your books have arrived"),
      title: "Books received",
      bodyHtml: [
        `Good news — ${plural(count, "your book has", `all ${count} of your books have`)} arrived safely with our judges for <strong>${escapeHtml(input.competitionName)}</strong> (entry reference <strong>${escapeHtml(input.reference)}</strong>):`,
        titleList(input.bookTitles),
        `Judging is now under way. We'll be in touch once the longlist has been decided.`,
      ],
    }),
  ]);
}

/** 2) The head judge has marked every book in a filter judge's selection as received. */
export async function sendSelectionForwardedEmail(input: {
  to: string;
  name: string;
  competitionName: string;
  selectionReference: string;
  bookCount: number;
}): Promise<void> {
  await sendEmails([
    judgingMessage({
      to: input.to,
      name: input.name,
      subject: "Your selection has been received",
      title: "Selection received",
      bodyHtml: [
        `The head judge has received all ${input.bookCount} ${plural(input.bookCount, "book", "books")} from your selection for <strong>${escapeHtml(input.competitionName)}</strong> (reference <strong>${escapeHtml(input.selectionReference)}</strong>), so your selection has been successfully forwarded.`,
        `Thank you for all your careful reading and judging — it's greatly appreciated.`,
      ],
    }),
  ]);
}

export type StageResultRecipient = {
  to: string;
  name: string;
  /** Titles of this entrant's books the email is about. */
  bookTitles: string[];
};

export type PrizewinnerRecipient = {
  to: string;
  name: string;
  books: { title: string; prizeName: string }[];
};

/** 3a) Longlisted entrants. */
export function longlistedMessages(
  competitionName: string,
  recipients: StageResultRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.bookTitles.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: "You've been longlisted!",
      title: "Longlisted",
      bodyHtml: [
        `We're delighted to let you know that ${plural(count, "your book has", "your books have")} been longlisted for <strong>${escapeHtml(competitionName)}</strong>:`,
        titleList(r.bookTitles),
        `Congratulations! The judges will now choose the shortlist, and we'll let you know the outcome as soon as it's decided.`,
      ],
    });
  });
}

/** 3b) Entrants with no longlisted books. */
export function notLonglistedMessages(
  competitionName: string,
  recipients: StageResultRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.bookTitles.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: `Thank you for entering ${competitionName}`,
      title: "Longlist decided",
      bodyHtml: [
        `Thank you for entering <strong>${escapeHtml(competitionName)}</strong> with:`,
        titleList(r.bookTitles),
        `The judges have now chosen the longlist, and unfortunately ${plural(count, "your book hasn't", "your books haven't")} been longlisted on this occasion. We received many wonderful entries, and the decisions were not easy.`,
        `We're very grateful that you shared your work with us, and we hope you'll enter again.`,
      ],
    });
  });
}

/** 4a) Shortlisted entrants. */
export function shortlistedMessages(
  competitionName: string,
  recipients: StageResultRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.bookTitles.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: "You've been shortlisted!",
      title: "Shortlisted",
      bodyHtml: [
        `We're thrilled to let you know that ${plural(count, "your book has", "your books have")} been shortlisted for <strong>${escapeHtml(competitionName)}</strong>:`,
        titleList(r.bookTitles),
        `Congratulations! The judges will now decide the prizewinners, and we'll be in touch as soon as they have.`,
      ],
    });
  });
}

/** 4b) Longlisted entrants with no shortlisted books. */
export function notShortlistedMessages(
  competitionName: string,
  recipients: StageResultRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.bookTitles.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: `${competitionName}: shortlist update`,
      title: "Shortlist decided",
      bodyHtml: [
        `Thank you again for entering <strong>${escapeHtml(competitionName)}</strong>. Being longlisted with`,
        titleList(r.bookTitles),
        `is a real achievement. The judges have now chosen the shortlist, and unfortunately ${plural(count, "your book hasn't", "your books haven't")} been shortlisted on this occasion.`,
        `Congratulations on your longlisting, and we hope you'll enter again.`,
      ],
    });
  });
}

/** 5a) Prizewinning entrants. */
export function prizewinnerMessages(
  competitionName: string,
  recipients: PrizewinnerRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.books.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: "Congratulations — you've won a prize!",
      title: "Prizewinner",
      bodyHtml: [
        `We're overjoyed to tell you that ${plural(count, "your book has", "your books have")} won in <strong>${escapeHtml(competitionName)}</strong>:`,
        bookList(
          r.books.map(
            (book) =>
              `<strong>${escapeHtml(book.title)}</strong> — ${escapeHtml(book.prizeName)}`
          )
        ),
        `Huge congratulations! We'll be in touch shortly with more details about what happens next.`,
      ],
    });
  });
}

/** 5b) Shortlisted entrants with no prizewinning books. */
export function notPrizewinnerMessages(
  competitionName: string,
  recipients: StageResultRecipient[]
): EmailMessage[] {
  return recipients.map((r) => {
    const count = r.bookTitles.length;
    return judgingMessage({
      to: r.to,
      name: r.name,
      subject: `${competitionName}: prizewinners decided`,
      title: "Prizewinners decided",
      bodyHtml: [
        `Thank you again for entering <strong>${escapeHtml(competitionName)}</strong>. Reaching the shortlist with`,
        titleList(r.bookTitles),
        `is a wonderful achievement. The judges have now chosen the prizewinners, and unfortunately ${plural(count, "your book hasn't", "your books haven't")} won a prize on this occasion.`,
        `Congratulations on being shortlisted, and we hope you'll enter again.`,
      ],
    });
  });
}

export { sendEmails, type EmailMessage };

function formatShipping(shipping: EmailEntry["shipping"]): string {
  return [
    shipping.name,
    ...shipping.street.split("\n"),
    shipping.town,
    shipping.postcode,
    shipping.country,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Signup confirmation — modelled on community-frontend / tech-suite confirmation mail. */
export async function sendAccountConfirmationEmail(input: {
  to: string;
  name: string;
  confirmUrl: string;
}): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const brand = "Maya Poetry Book Awards";
  const friendlyName = escapeHtml(input.name.trim() || "there");
  const confirmUrl = escapeHtml(input.confirmUrl);
  const year = new Date().getFullYear();

  await sendEmail({
    from: fromEmail,
    to: input.to,
    subject: `[${brand}] Confirm your email`,
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirm Your Email</title>
</head>
<body style="margin: 0; padding: 0; font-family: Georgia, 'Times New Roman', serif; background-color: #f4f4f4;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f4; padding: 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
          <tr>
            <td style="background-color: #1e3a5f; padding: 24px 40px;">
              <p style="margin: 0; color: #ffffff; font-size: 20px; font-weight: bold; letter-spacing: 0.02em;">
                ${escapeHtml(brand)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px; font-family: Arial, sans-serif;">
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Hi ${friendlyName},
              </p>
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Your ${escapeHtml(brand)} account has been created — you just need to confirm this email address.
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                <tr>
                  <td align="center">
                    <a href="${confirmUrl}" style="display: inline-block; padding: 15px 40px; background-color: #1e3a5f; color: #ffffff; text-decoration: none; border-radius: 4px; font-size: 16px; font-weight: bold;">
                      Confirm My Email
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 20px 0 0 0; color: #666666; font-size: 14px; line-height: 1.5;">
                Or copy and paste this URL into your browser:
              </p>
              <p style="margin: 10px 0 20px 0; color: #1e3a5f; font-size: 14px; word-break: break-all;">
                ${confirmUrl}
              </p>
              <p style="margin: 30px 0 0 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Best wishes,
              </p>
              <p style="margin: 0; color: #333333; font-size: 16px; line-height: 1.5;">
                <strong>Team Maya</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #e0e0e0;">
              <p style="margin: 0; color: #999999; font-size: 12px; line-height: 1.5; font-family: Arial, sans-serif;">
                © ${year} ${escapeHtml(brand)}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim(),
  });
}

/** Password reset link — same layout as the signup confirmation email. */
export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const brand = "Maya Poetry Book Awards";
  const friendlyName = escapeHtml(input.name.trim() || "there");
  const resetUrl = escapeHtml(input.resetUrl);
  const year = new Date().getFullYear();

  await sendEmail({
    from: fromEmail,
    to: input.to,
    subject: `[${brand}] Reset your password`,
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Password</title>
</head>
<body style="margin: 0; padding: 0; font-family: Georgia, 'Times New Roman', serif; background-color: #f4f4f4;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f4; padding: 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
          <tr>
            <td style="background-color: #1e3a5f; padding: 24px 40px;">
              <p style="margin: 0; color: #ffffff; font-size: 20px; font-weight: bold; letter-spacing: 0.02em;">
                ${escapeHtml(brand)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px; font-family: Arial, sans-serif;">
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Hi ${friendlyName},
              </p>
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                We received a request to reset the password for your ${escapeHtml(brand)} account. Click the button below to choose a new one. This link expires in 2 hours and can only be used once.
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                <tr>
                  <td align="center">
                    <a href="${resetUrl}" style="display: inline-block; padding: 15px 40px; background-color: #1e3a5f; color: #ffffff; text-decoration: none; border-radius: 4px; font-size: 16px; font-weight: bold;">
                      Reset My Password
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 20px 0 0 0; color: #666666; font-size: 14px; line-height: 1.5;">
                Or copy and paste this URL into your browser:
              </p>
              <p style="margin: 10px 0 20px 0; color: #1e3a5f; font-size: 14px; word-break: break-all;">
                ${resetUrl}
              </p>
              <p style="margin: 20px 0 0 0; color: #666666; font-size: 14px; line-height: 1.5;">
                If you didn't ask to reset your password, you can ignore this email — your password won't change.
              </p>
              <p style="margin: 30px 0 0 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Best wishes,
              </p>
              <p style="margin: 0; color: #333333; font-size: 16px; line-height: 1.5;">
                <strong>Team Maya</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #e0e0e0;">
              <p style="margin: 0; color: #999999; font-size: 12px; line-height: 1.5; font-family: Arial, sans-serif;">
                © ${year} ${escapeHtml(brand)}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim(),
  });
}

export async function sendEntrantConfirmation(entry: EmailEntry): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const bookWord = entry.quantity === 1 ? "book" : "books";
  const shippingFormatted = escapeHtml(formatShipping(entry.shipping));

  await sendEmail({
    from: fromEmail,
    to: entry.email,
    subject: "Your Maya Poetry Book Awards entry is confirmed",
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
        <h1 style="font-size: 22px; margin-bottom: 4px;">Entry Confirmed</h1>
        <p style="color: #64748b; margin-top: 0;">Maya Poetry Book Awards</p>

        <p>Dear ${escapeHtml(entry.name)},</p>
        <p>
          Thank you for entering the Maya Poetry Book Awards. We have received your
          payment of <strong>£${entry.priceGBP}</strong> for
          <strong>${entry.quantity} ${bookWord}</strong>.
        </p>

        <h2 style="font-size: 16px; margin-bottom: 8px;">Next Step: Send Your ${entry.quantity === 1 ? "Book" : "Books"}</h2>
        <p>Please post your ${bookWord} to the address below:</p>
        <pre style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; font-family: inherit; font-size: 16px; white-space: pre-wrap;">${shippingFormatted}</pre>

        <p style="font-size: 13px; color: #64748b;">
          Reference: <strong>${escapeHtml(entry.reference)}</strong><br/>
          Payment ID: ${escapeHtml(entry.paymentId)}
        </p>

        <p style="font-size: 13px; color: #94a3b8;">
          If you have any questions, please reply to this email or use the contact form on our website.
        </p>
      </div>
    `,
  });
}

export async function sendAdminNotification(entry: EmailEntry): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const adminEmail = process.env.ADMIN_EMAIL!;

  if (!adminEmail) throw new Error("Missing ADMIN_EMAIL environment variable.");

  const bookWord = entry.quantity === 1 ? "book" : "books";
  const timestamp = new Date().toISOString();
  const titles = entry.bookTitles?.filter(Boolean) ?? [];
  const booksCell =
    titles.length > 0
      ? `<ol style="margin: 0; padding-left: 20px;">${titles.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ol>`
      : `${entry.quantity} ${bookWord}`;

  await sendEmail({
    from: fromEmail,
    to: adminEmail,
    subject: `New entry: ${entry.name} — ${entry.reference}`,
    html: `
      <div style="font-family: monospace; max-width: 600px; margin: 0 auto; color: #1e293b;">
        <h2 style="font-family: Georgia, serif; font-size: 18px;">New Entry Received</h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 16px;">
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b; vertical-align: top;">Name</td><td>${escapeHtml(entry.name)}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b; vertical-align: top;">Email</td><td>${escapeHtml(entry.email)}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b; vertical-align: top;">Books</td><td>${booksCell}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Amount</td><td>£${entry.priceGBP}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Reference</td><td>${escapeHtml(entry.reference)}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Payment ID</td><td>${escapeHtml(entry.paymentId)}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Timestamp</td><td>${timestamp}</td></tr>
        </table>
      </div>
    `,
  });
}

export interface ContactFormPayload {
  name: string;
  email: string;
  message: string;
  newsletterOptIn: boolean;
}

/** Sends the site contact form message to `ADMIN_EMAIL` (same inbox as entry notifications). */
export async function sendContactFormNotification(payload: ContactFormPayload): Promise<void> {

  const fromEmail = process.env.EMAIL_FROM!;
  const adminEmail = process.env.ADMIN_EMAIL;

  if (!adminEmail) throw new Error("Missing ADMIN_EMAIL environment variable.");

  const { name, email, message, newsletterOptIn } = payload;
  const timestamp = new Date().toISOString();

  await sendEmail({
    from: fromEmail,
    to: adminEmail,
    replyTo: email,
    subject: `Contact form: ${name}`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
        <h2 style="font-size: 18px; margin-bottom: 12px;">Website contact message</h2>
        <table style="width: 100%; border-collapse: collapse; font-size: 16px;">
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b; vertical-align: top;">Name</td><td>${escapeHtml(name)}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b; vertical-align: top;">Email</td><td><a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Newsletter</td><td>${newsletterOptIn ? "Yes (requested)" : "No"}</td></tr>
          <tr><td style="padding: 6px 12px 6px 0; color: #64748b;">Sent</td><td>${timestamp}</td></tr>
        </table>
        <h3 style="font-size: 15px; margin: 20px 0 8px;">Message</h3>
        <pre style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; font-family: inherit; font-size: 16px; white-space: pre-wrap; margin: 0;">${escapeHtml(message)}</pre>
      </div>
    `,
  });
}
