import { closeDb, dbReady } from "../src/db"
import { bootstrapInstance } from "../src/db/bootstrap"
import { appOrigin } from "../src/lib/appOrigin"

async function main() {
  // DATABASE=remote for the live D1 database (after `wrangler login`); local otherwise.
  const email = process.argv[2]
  if (!email) throw new Error("Usage: pnpm db:bootstrap your-google-email@example.com")
  appOrigin()
  if (Buffer.from(process.env.OAUTH_TOKEN_ENCRYPTION_KEY ?? "", "base64").length !== 32 ||
      Buffer.byteLength(process.env.SESSION_SECRET ?? "") < 32) {
    throw new Error("Generate your own encryption key and session secret before bootstrapping.")
  }
  await dbReady
  const result = await bootstrapInstance(email)
  console.log(result.created ? "Owner created. Sign in and create your first workspace." : "Owner already configured.")
  await closeDb()
}

main().then(() => process.exit(0)).catch(() => {
  console.error("Setup failed. Check your database (run its migrations first), keys, and owner email. Bootstrap never replaces an existing owner.")
  process.exit(1)
})
