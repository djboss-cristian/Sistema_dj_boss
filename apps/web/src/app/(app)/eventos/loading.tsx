export default function LoadingEventos() {
  return (
    <div className="space-y-4">
      <div className="skeleton h-12 w-56 rounded-full" />
      <div className="skeleton h-14 w-full rounded-full" />
      <div className="grid gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="skeleton h-20 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}
