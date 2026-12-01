/** Instant route feedback; no animation on frequent navigation. */
export default function Loading() {
  return <div className="route-loading" role="status"><p className="muted">Opening page…</p><div aria-hidden="true" className="loading-placeholder" /><div aria-hidden="true" className="loading-placeholder short" /></div>;
}
