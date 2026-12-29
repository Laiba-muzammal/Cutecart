import { useLocation } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';

/** Error boundary that resets when the user goes to another page. Use inside <BrowserRouter>. */
export function RouteErrorBoundary({ children }) {
  const location = useLocation();
  return <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>;
}
