export default function LoadingCrm() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-12 w-48 rounded-full" />
      <div className="skeleton h-44 w-full rounded-card" />
      <div className="grid gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skeleton h-16 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}
