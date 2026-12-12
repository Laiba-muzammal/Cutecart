import { Link } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState } from './StateViews';

/** Shows the page only to the given roles. This is for a clear UI; the API enforces the real permission. */
export function RequireRole({ roles, children }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingState label="Checking your account…" />;
  if (!user) {
    return (
      <EmptyState
        title="Please sign in"
        message="You need to be signed in to see this page."
        action={
          <Button asChild>
            <Link to="/login">Sign in</Link>
          </Button>
        }
      />
    );
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <EmptyState title="Not available" message="Your account does not have access to this page." />
    );
  }
  return children;
}
