export default function LoadingProducao() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-12 w-56 rounded-full" />
      <div className="flex flex-wrap gap-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-10 w-24 rounded-full" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-48 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}
