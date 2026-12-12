import { Link } from "@tanstack/react-router"

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-6 py-12">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="text-sm text-(--fg-3)">This page doesn&apos;t exist, or it has moved.</p>
      <Link to="/" className="w-fit rounded-lg border border-(--line-strong) bg-(--raised) px-3 py-2 text-sm hover:bg-(--raised)">Go to the Overview</Link>
    </div>
  )
}
