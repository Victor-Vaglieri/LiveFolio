export default function Loading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="max-w-5xl mx-auto py-8 space-y-10"
    >
      <span className="sr-only">Loading content...</span>

      <div className="space-y-3 border-b border-vscode-border pb-6">
        <div className="h-3.5 w-48 rounded skeleton-shimmer" />
        <div className="h-8 w-72 rounded-md skeleton-shimmer" />
        <div className="h-4 w-96 max-w-full rounded skeleton-shimmer" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((item) => (
          <div
            key={item}
            className="p-5 border border-vscode-border rounded-lg bg-vscode-sidebar/60 space-y-3"
          >
            <div className="h-4 w-40 rounded skeleton-shimmer" />
            <div className="h-3.5 w-full rounded skeleton-shimmer" />
            <div className="h-3.5 w-4/5 rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
    </div>
  );
}
