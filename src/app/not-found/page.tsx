import NotFound from "../not-found";

/**
 * Explicit /not-found route so proxy can rewrite unknown paths here with
 * status 404 while still rendering the shared not-found UI.
 */
export default function NotFoundPage() {
  return <NotFound />;
}
