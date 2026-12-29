// The website's stand-in for the app's save calls (src/lib/rpc/client.ts).
// Nothing is sent anywhere: the product window shows a note that this is
// sample data, and the button or form carries on as if it had worked.

export const DEMO_ACTION_EVENT = "athena-demo-action"

export function serverAction<F extends (...args: never[]) => Promise<unknown>>(name: string): F {
  const call = async () => {
    window.dispatchEvent(new CustomEvent(DEMO_ACTION_EVENT, { detail: name }))
    // Most saves answer { ok: true } or { error }: say it worked.
    return { ok: true }
  }
  return call as unknown as F
}

/** Nothing is ever saved here, so there is nothing to follow up on. */
export const onSaved = () => () => {}
export const justReloaded = () => false
export async function runQuietly() {
  return { value: undefined, changed: false }
}
