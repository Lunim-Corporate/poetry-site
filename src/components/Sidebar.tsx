"use client";

import { useId, useState, FormEvent } from "react";

export default function Sidebar({
  competitionClosed,
}: {
  competitionClosed: boolean;
}) {
  const instanceId = useId();
  const newsletterEmailId = `${instanceId}-newsletter-email`;
  const contactNameId = `${instanceId}-contact-name`;
  const contactEmailId = `${instanceId}-contact-email`;
  const contactMessageId = `${instanceId}-contact-message`;
  const contactNewsletterId = `${instanceId}-contact-newsletter`;

  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterSuccess, setNewsletterSuccess] = useState(false);
  const [newsletterSubmitting, setNewsletterSubmitting] = useState(false);
  const [newsletterError, setNewsletterError] = useState("");

  const [contactData, setContactData] = useState({
    name: "",
    email: "",
    message: "",
    newsletter: false,
  });
  const [contactSuccess, setContactSuccess] = useState(false);
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactErrors, setContactErrors] = useState<Record<string, string>>({});

  const validateEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const handleNewsletterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !validateEmail(newsletterEmail)) {
      setNewsletterError("Please enter a valid email address.");
      return;
    }
    setNewsletterSubmitting(true);
    setNewsletterError("");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (res.ok) {
        setNewsletterSuccess(true);
      } else {
        setNewsletterError(
          data.error ?? "Something went wrong. Please try again."
        );
      }
    } catch {
      setNewsletterError("Something went wrong. Please try again.");
    } finally {
      setNewsletterSubmitting(false);
    }
  };

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!contactData.name.trim()) errors.name = "Please enter your name.";
    if (!contactData.email.trim() || !validateEmail(contactData.email))
      errors.email = "Please enter a valid email address.";
    if (!contactData.message.trim()) errors.message = "Please enter a message.";
    if (Object.keys(errors).length > 0) {
      setContactErrors(errors);
      return;
    }
    setContactSubmitting(true);
    setContactErrors({});
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactData.name.trim(),
          email: contactData.email.trim(),
          message: contactData.message.trim(),
          newsletter: contactData.newsletter,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setContactErrors({
          _form: data.error ?? "Something went wrong. Please try again.",
        });
        return;
      }
      setContactSuccess(true);
    } catch {
      setContactErrors({
        _form: "Something went wrong. Please try again.",
      });
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Newsletter Card */}
      <aside
        id="newsletter"
        className="bg-[#F9F5EF] border border-[#B7A08F] rounded-xl p-6"
        aria-label="Newsletter sign-up"
      >
        <h3 className="text-xl font-bold text-slate-900 mb-4">Newsletter</h3>
        <p className="text-base text-[#333333] mb-5">
          {competitionClosed
            ? "Enter your email address and we'll remind you when the competition opens."
            : "Want to be kept informed? No spam - just relevant updates."}
        </p>
        {newsletterSuccess ? (
          <p className="text-base text-[#333333]">
            <strong>Thank you!</strong> You&apos;ve been added to our mailing
            list.
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={handleNewsletterSubmit}
            noValidate
          >
            <div className="mb-8">
              <label
                className="block text-md font-bold text-[#333333] mb-3"
                htmlFor={newsletterEmailId}
              >
                Your Email Address
              </label>
              <input
                id={newsletterEmailId}
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                placeholder="me@example.com"
                required
                value={newsletterEmail}
                onChange={(e) => {
                  setNewsletterEmail(e.target.value);
                  if (newsletterError) setNewsletterError("");
                }}
                className="w-full px-4 py-2.5 text-base border-2 border-[#999999] rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white placeholder:font-sans"
              />
              {newsletterError && (
                <p className="text-sm text-red-600 mt-1" role="alert">
                  {newsletterError}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={newsletterSubmitting}
              className="w-full border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:bg-slate-400 text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-all duration-300 flex items-center justify-center gap-2"
            >
              {newsletterSubmitting && (
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              {newsletterSubmitting ? "Signing up..." : "Sign up"}
            </button>
            <p className="text-base text-[#333333]">
              By signing up, you agree to receive emails. You can unsubscribe at
              any time.
            </p>
          </form>
        )}
      </aside>

      {/* Email Card */}
      <aside
        id="email"
        className="bg-[#F9F5EF] border border-[#B7A08F] rounded-xl p-6"
        aria-label="Contact email address"
      >
        <h3 className="text-xl font-bold text-slate-900 mb-4">Our Email Address</h3>
        <a
          href="mailto:hello@poetrybookawards.co.uk"
          className="text-base font-bold text-[#7a3520] hover:text-accent transition-colors"
        >
          hello@poetrybookawards.co.uk
        </a>
      </aside>

      {/* Contact Card */}
      <aside
        id="contact-form"
        className="bg-[#F9F5EF] border border-[#B7A08F] rounded-xl p-6 scroll-mt-[72px] max-[1059px]:scroll-mt-16"
        aria-label="Contact form"
      >
        <h3 className="text-xl font-bold text-slate-900 mb-4">
          Contact Form
        </h3>
        <p className="text-base text-[#333333] mb-5">
          Send us a message and we&apos;ll get back to you.
        </p>
        {contactSuccess ? (
          <p className="text-base text-[#333333]">
            <strong>
              Thank you{contactData.name ? `, ${contactData.name}` : ""}!
            </strong>{" "}
            We&apos;ll be in touch soon.
          </p>
        ) : (
          <form className="space-y-3" onSubmit={handleContactSubmit} noValidate>
            <div className="mb-8">
              <label
                className="block text-md font-bold text-[#333333] mb-3"
                htmlFor={contactNameId}
              >
                Name
              </label>
              <input
                id={contactNameId}
                type="text"
                name="name"
                autoComplete="name"
                required
                value={contactData.name}
                onChange={(e) => {
                  setContactData({ ...contactData, name: e.target.value });
                  if (contactErrors.name)
                    setContactErrors({ ...contactErrors, name: "" });
                }}
                className="w-full px-4 py-2.5 text-base border-2 border-[#999999] rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white placeholder:font-sans"
              />
              {contactErrors.name && (
                <p className="text-sm text-red-600 mt-1" role="alert">
                  {contactErrors.name}
                </p>
              )}
            </div>
            <div className="mb-8">
              <label
                className="block text-md font-bold text-[#333333] mb-3"
                htmlFor={contactEmailId}
              >
                Email
              </label>
              <input
                id={contactEmailId}
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                required
                value={contactData.email}
                onChange={(e) => {
                  setContactData({ ...contactData, email: e.target.value });
                  if (contactErrors.email)
                    setContactErrors({ ...contactErrors, email: "" });
                }}
                className="w-full px-4 py-2.5 text-base border-2 border-[#999999] rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white placeholder:font-sans"
              />
              {contactErrors.email && (
                <p className="text-sm text-red-600 mt-1" role="alert">
                  {contactErrors.email}
                </p>
              )}
            </div>
            <div className="mb-8">
              <label
                className="block text-md font-bold text-[#333333] mb-3"
                htmlFor={contactMessageId}
              >
                Message
              </label>
              <textarea
                id={contactMessageId}
                name="message"
                rows={5}
                required
                value={contactData.message}
                onChange={(e) => {
                  setContactData({ ...contactData, message: e.target.value });
                  if (contactErrors.message)
                    setContactErrors({ ...contactErrors, message: "" });
                }}
                className="w-full px-4 py-2.5 text-base border-2 border-[#999999] rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-y bg-white"
              />
              {contactErrors.message && (
                <p className="text-sm text-red-600 mt-1" role="alert">
                  {contactErrors.message}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 mb-6">
              <input
                id={contactNewsletterId}
                type="checkbox"
                name="newsletter"
                checked={contactData.newsletter}
                onChange={(e) =>
                  setContactData({
                    ...contactData,
                    newsletter: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-primary rounded"
              />
              <label
                htmlFor={contactNewsletterId}
                className="text-base font-bold text-[#333333]"
              >
                Sign me up to your newsletter
              </label>
            </div>
            {contactErrors._form && (
              <p className="text-sm text-red-600 mb-2" role="alert">
                {contactErrors._form}
              </p>
            )}
            <button
              type="submit"
              disabled={contactSubmitting}
              className="w-full border-2 border-[#23100A] bg-[#FFE169] hover:bg-[#23100A] hover:text-[#FFE169] disabled:bg-slate-400 text-[#23100A] font-bold py-2.5 px-4 rounded-lg text-base transition-all duration-300 flex items-center justify-center gap-2"
            >
              {contactSubmitting && (
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              {contactSubmitting ? "Sending..." : "Send message"}
            </button>
          </form>
        )}
      </aside>
    </div>
  );
}
