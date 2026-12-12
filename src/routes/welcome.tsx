import { NewWorkspaceButton } from "@/components/app/NewWorkspaceButton"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { pageTitle } from "@/lib/pageTitle"

const loadWelcome = createServerFn().handler(async () => {
  await requireUser()
  return null
})

export const Route = createFileRoute("/welcome")({
  loader: () => loadWelcome(),
  head: () => pageTitle("Set up"),
  component: WelcomePage,
})

const STEPS = [
  { title: "Add your website", body: "Give it a name and its address." },
  { title: "Connect Google", body: "Sign in to Google and pick your site. Athena only reads your data." },
  { title: "See your numbers", body: "Up to 16 months of search history arrives, usually within the hour, then updates every morning." },
]

function WelcomePage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6 py-12">
      <h1 className="text-xl font-semibold text-(--fg) dark:text-(--fg)">
        Welcome to Athena
      </h1>
      <p className="mt-2 text-sm text-(--fg-3) dark:text-(--fg-3)">
        Your search traffic, rankings and SEO work in one place. Setup takes about two minutes.
      </p>
      <ol className="mt-6 space-y-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-(--raised) text-xs font-medium text-(--fg-2) dark:bg-(--raised) dark:text-(--fg-2)">
              {index + 1}
            </span>
            <span>
              <span className="block text-sm font-medium text-(--fg) dark:text-(--fg)">{step.title}</span>
              <span className="mt-0.5 block text-sm text-(--fg-3) dark:text-(--fg-3)">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-8">
        <NewWorkspaceButton label="Add your website" variant="primary" />
      </div>
      <form action="/api/auth/logout" method="post" className="mt-10">
        <button type="submit" className="text-xs text-(--muted-2) underline hover:text-(--fg-2) dark:text-(--muted-2) dark:hover:text-(--fg-2)">
          Sign out
        </button>
      </form>
    </div>
  )
}
