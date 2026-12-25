import React from 'react'
import i18n from '@/i18n'

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
  errorInfo: React.ErrorInfo | null
}

interface ErrorBoundaryProps {
  children: React.ReactNode
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null }
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
    this.setState({ errorInfo })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen p-6 font-mono bg-background text-foreground">
          <div className="max-w-3xl mx-auto space-y-4">
            <h1 className="text-xl font-bold text-destructive">
              {i18n.t('errorBoundary.title')}
            </h1>
            <pre className="bg-muted text-foreground p-4 rounded-lg overflow-auto max-w-full text-sm border border-border">
              {this.state.error?.toString()}
            </pre>
            {this.state.errorInfo && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                  {i18n.t('errorBoundary.componentStack')}
                </summary>
                <pre className="mt-2 bg-muted text-foreground p-4 rounded-lg overflow-auto max-w-full text-xs border border-border">
                  {this.state.errorInfo.componentStack}
                </pre>
              </details>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-sans font-medium hover:bg-primary/90 cursor-pointer"
            >
              {i18n.t('errorBoundary.reload')}
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
