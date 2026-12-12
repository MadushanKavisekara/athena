import { useRouter } from "@tanstack/react-router"

export function ErrorPage() {
  const router = useRouter()
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-6 py-12">
      <h1 className="text-lg font-semibold">This page could not be loaded</h1>
      <p className="text-sm text-(--fg-3)">Try again. If it continues, ask your installation owner to check the server configuration.</p>
      <button type="button" onClick={() => router.invalidate({ sync: true })} className="w-fit rounded-lg border border-(--line-strong) bg-(--raised) px-3 py-2 text-sm hover:bg-(--raised)">Try again</button>
    </div>
  )
}
