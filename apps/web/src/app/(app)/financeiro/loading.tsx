export default function LoadingFinanceiro() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-12 w-48 rounded-full" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div key={i} className="skeleton h-24 w-full rounded-card" />
        ))}
      </div>
      <div className="skeleton h-32 w-full rounded-card" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div key={i} className="skeleton h-40 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}
