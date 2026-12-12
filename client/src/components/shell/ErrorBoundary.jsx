import { Component } from 'react';
import { ErrorState } from './StateViews';

/**
 * Catches a crash in any page so the whole site does not go blank (T7.5).
 * Shows a friendly message and lets the user try again. Details go to the console only.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('[ui:error-boundary]', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    // Navigating to another page clears the error.
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey)
      this.setState({ hasError: false });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main id="main-content" className="container mx-auto px-4">
        <ErrorState
          title="This page hit a problem"
          message="Sorry about that. You can try again, or go back to the shop."
          onRetry={() => this.setState({ hasError: false })}
        />
        <p className="pb-16 text-center">
          <a href="/shop" className="underline underline-offset-4">
            Back to shop
          </a>
        </p>
      </main>
    );
  }
}

export default ErrorBoundary;
