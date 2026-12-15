/** Semi-transparent bar matching Lunim breadcrumb background treatment. */
export default function HeroImageAttribution() {
  return (
    <div className="absolute bottom-0 inset-x-0 z-20 border-b border-white/10 bg-black/30 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-6 py-3">
        <p className="text-sm text-white/55">
          Concept&nbsp;and&nbsp;art&nbsp;direction: Pete&nbsp;Francomb. Image&nbsp;generation:
          Midjourney&nbsp;AI.
        </p>
      </div>
    </div>
  );
}
