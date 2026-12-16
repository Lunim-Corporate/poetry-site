import Link from "next/link";

export default function NotFound() {
  return (
    <section className="py-16 md:py-24 font-sans">
      <div className="max-w-lg mx-auto px-6 text-center">
        <p className="text-[8rem] md:text-[12rem] leading-none font-semibold tracking-tight text-slate-600 mb-2 select-none">
          404
        </p>
        <h1 className="text-3xl font-semibold text-slate-900 mb-3">
          Page not found
        </h1>
        <p className="text-base text-slate-600 mb-8">
          That address doesn&apos;t match any page on this site.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-md bg-[#1e3a5f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#152a47]"
        >
          Back to home
        </Link>
      </div>
    </section>
  );
}
