import type { Metadata } from "next";

import CheckEmailPanel from "./CheckEmailPanel";

export const metadata: Metadata = {
  title: "Password reset sent",
  robots: { index: false },
};

export default function CheckEmailPage() {
  return (
    <section className="py-12 md:py-16 font-sans">
      <div className="max-w-md mx-auto px-6">
        <CheckEmailPanel />
      </div>
    </section>
  );
}
