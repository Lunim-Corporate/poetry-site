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
const EMAIL_HEADER_BG = "#451E10";
const EMAIL_HEADER_BG_GRADIENT =
  "linear-gradient(to right, #451E10 0%, #7a3520 50%, #451E10 100%)";
const EMAIL_HEADER_FONT = "'Work Sans', Arial, Helvetica, sans-serif";
const EMAIL_HEADER_TEXT = "#FFE169";

/** Public origin used for absolute image and font URLs in emails. */
function getEmailOrigin(): string {
  const fromEnv =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.URL?.trim();

  if (fromEnv) {
    return fromEnv.replace(/\/$/, "");
  }

  return process.env.NODE_ENV === "production"
    ? "https://poetrybookawards.co.uk"
    : "http://localhost:3000";
}

function renderEmailHeader(): string {
  const origin = getEmailOrigin();
  const logoUrl = escapeHtml(`${origin}/logo.png`);

  return `
          <tr>
            <td style="background-color: ${EMAIL_HEADER_BG}; background-image: ${EMAIL_HEADER_BG_GRADIENT}; padding: 20px 40px;">
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="padding: 0 12px 0 0; vertical-align: middle;">
                    <img src="${logoUrl}" alt="" width="32" height="32" style="display: block; width: 32px; height: 32px; border: 0;" />
                  </td>
                  <td style="vertical-align: middle;">
                    <p style="margin: 0; color: ${EMAIL_HEADER_TEXT}; font-family: ${EMAIL_HEADER_FONT}; font-size: 20px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.2;">
                      ${escapeHtml(BRAND)}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;
}

/** Shared chrome for every outbound email: site header, white body, footer. */
function renderEmailLayout(input: { title: string; innerHtml: string }): string {
  const year = new Date().getFullYear();
  const origin = getEmailOrigin();
  const fontUrl = escapeHtml(`${origin}/fonts/WorkSans-VariableFont_wght.ttf`);

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(input.title)}</title>
  <style>
    @font-face {
      font-family: "Work Sans";
      src: url("${fontUrl}") format("truetype");
      font-weight: 100 900;
      font-style: normal;
    }
  </style>
</head>
<body style="margin: 0; padding: 0; font-family: Georgia, 'Times New Roman', serif; background-color: #f4f4f4;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f4; padding: 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
${renderEmailHeader()}
          <tr>
            <td style="padding: 40px; font-family: Arial, sans-serif;">
              ${input.innerHtml}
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

/** Branded layout shared by the judging notifications (same look as signup confirmation). */
function renderBrandedEmail(input: {
  title: string;
  name: string;
  /** Trusted HTML blocks; escape any user data before passing it in. */
  bodyHtml: string[];
}): string {
  const paragraphStyle =
    "margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;";
  const innerHtml = `
              <p style="${paragraphStyle}">
                Hi ${escapeHtml(input.name.trim() || "there")},
              </p>
              ${input.bodyHtml.map((html) => `<div style="${paragraphStyle}">${html}</div>`).join("\n              ")}
              <p style="margin: 30px 0 0 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Best wishes,
              </p>
              <p style="margin: 0; color: #333333; font-size: 16px; line-height: 1.5;">
                <strong>Team Maya</strong>
              </p>`;

  return renderEmailLayout({ title: input.title, innerHtml });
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
        `Good news - ${plural(count, "your book has", `all ${count} of your books have`)} arrived safely with our judges for <strong>${escapeHtml(input.competitionName)}</strong> (entry reference <strong>${escapeHtml(input.reference)}</strong>):`,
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

function formatShippingHtml(shipping: EmailEntry["shipping"]): string {
  return escapeHtml(formatShipping(shipping)).replace(/\n/g, "<br/>");
}

function shippingBlock(shipping: EmailEntry["shipping"]): string {
  return `<div style="background-color: #f8f8f8; border: 1px solid #e0e0e0; border-radius: 4px; padding: 16px; color: #333333;">${formatShippingHtml(shipping)}</div>`;
}

function detailTable(
  rows: { label: string; valueHtml: string }[]
): string {
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; font-size: 16px; line-height: 1.5;">${rows
    .map(
      (row) =>
        `<tr><td style="padding: 6px 12px 6px 0; color: #666666; vertical-align: top; white-space: nowrap;">${escapeHtml(row.label)}</td><td style="padding: 6px 0; color: #333333; vertical-align: top;">${row.valueHtml}</td></tr>`
    )
    .join("")}</table>`;
}

/** Signup confirmation — modelled on community-frontend / tech-suite confirmation mail. */
export async function sendAccountConfirmationEmail(input: {
  to: string;
  name: string;
  confirmUrl: string;
}): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const friendlyName = escapeHtml(input.name.trim() || "there");
  const confirmUrl = escapeHtml(input.confirmUrl);

  await sendEmail({
    from: fromEmail,
    to: input.to,
    subject: `[${BRAND}] Confirm your email`,
    html: renderEmailLayout({
      title: "Confirm Your Email",
      innerHtml: `
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Hi ${friendlyName},
              </p>
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Your ${escapeHtml(BRAND)} account has been created — you just need to confirm this email address.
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
              </p>`,
    }),
  });
}

/** Password reset link — same layout as the signup confirmation email. */
export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<void> {
  const fromEmail = process.env.EMAIL_FROM!;
  const friendlyName = escapeHtml(input.name.trim() || "there");
  const resetUrl = escapeHtml(input.resetUrl);

  await sendEmail({
    from: fromEmail,
    to: input.to,
    subject: `[${BRAND}] Reset your password`,
    html: renderEmailLayout({
      title: "Reset Your Password",
      innerHtml: `
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                Hi ${friendlyName},
              </p>
              <p style="margin: 0 0 20px 0; color: #333333; font-size: 16px; line-height: 1.5;">
                We received a request to reset the password for your ${escapeHtml(BRAND)} account. Click the button below to choose a new one. This link expires in 2 hours and can only be used once.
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
              </p>`,
    }),
  });
}

export async function sendEntrantConfirmation(entry: EmailEntry): Promise<void> {
  const bookWord = plural(entry.quantity, "book", "books");
  const titles = entry.bookTitles?.filter(Boolean) ?? [];
  const bodyHtml = [
    `Thank you for entering <strong>${escapeHtml(BRAND)}</strong>. We have received your payment of <strong>£${escapeHtml(String(entry.priceGBP))}</strong> for <strong>${entry.quantity} ${bookWord}</strong>.`,
  ];

  if (titles.length > 0) {
    bodyHtml.push(titleList(titles));
  }

  bodyHtml.push(
    `Please post your ${bookWord} to the address below:`,
    shippingBlock(entry.shipping),
    `Reference: <strong>${escapeHtml(entry.reference)}</strong><br/>Payment ID: ${escapeHtml(entry.paymentId)}`,
    `If you have any questions, please reply to this email or use the contact form on our website.`
  );

  await sendEmail({
    from: process.env.EMAIL_FROM!,
    to: entry.email,
    subject: `[${BRAND}] Your entry is confirmed`,
    html: renderBrandedEmail({
      title: "Entry confirmed",
      name: entry.name,
      bodyHtml,
    }),
  });
}

export async function sendAdminNotification(entry: EmailEntry): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL!;

  if (!adminEmail) throw new Error("Missing ADMIN_EMAIL environment variable.");

  const bookWord = plural(entry.quantity, "book", "books");
  const timestamp = new Date().toISOString();
  const titles = entry.bookTitles?.filter(Boolean) ?? [];
  const booksHtml =
    titles.length > 0 ? titleList(titles) : `${entry.quantity} ${bookWord}`;

  await sendEmail({
    from: process.env.EMAIL_FROM!,
    to: adminEmail,
    subject: `[${BRAND}] New entry: ${entry.name} — ${entry.reference}`,
    html: renderBrandedEmail({
      title: "New entry received",
      name: "there",
      bodyHtml: [
        `A new competition entry has been paid and registered.`,
        detailTable([
          { label: "Name", valueHtml: escapeHtml(entry.name) },
          {
            label: "Email",
            valueHtml: `<a href="mailto:${escapeHtml(entry.email)}" style="color: #1e3a5f;">${escapeHtml(entry.email)}</a>`,
          },
          { label: "Books", valueHtml: booksHtml },
          {
            label: "Amount",
            valueHtml: `£${escapeHtml(String(entry.priceGBP))}`,
          },
          { label: "Reference", valueHtml: escapeHtml(entry.reference) },
          { label: "Payment ID", valueHtml: escapeHtml(entry.paymentId) },
          { label: "Post to", valueHtml: formatShippingHtml(entry.shipping) },
          { label: "Timestamp", valueHtml: escapeHtml(timestamp) },
        ]),
      ],
    }),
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
    subject: `[${BRAND}] Contact form: ${name}`,
    html: renderBrandedEmail({
      title: "Website contact message",
      name: "there",
      bodyHtml: [
        `A new message was sent from the website contact form.`,
        detailTable([
          { label: "Name", valueHtml: escapeHtml(name) },
          {
            label: "Email",
            valueHtml: `<a href="mailto:${escapeHtml(email)}" style="color: #1e3a5f;">${escapeHtml(email)}</a>`,
          },
          {
            label: "Newsletter",
            valueHtml: newsletterOptIn ? "Yes (requested)" : "No",
          },
          { label: "Sent", valueHtml: escapeHtml(timestamp) },
        ]),
        `<div style="background-color: #f8f8f8; border: 1px solid #e0e0e0; border-radius: 4px; padding: 16px; color: #333333; white-space: pre-wrap;">${escapeHtml(message)}</div>`,
      ],
    }),
  });
}
