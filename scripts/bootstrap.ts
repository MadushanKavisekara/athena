import { dbReady } from "../src/db"
import { bootstrapInstance } from "../src/db/bootstrap"
import { appOrigin } from "../src/lib/appOrigin"

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to your own database first.")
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
}

main().then(() => process.exit(0)).catch(() => {
  console.error("Setup failed. Check your own database, keys, and owner email. Bootstrap never replaces an existing owner.")
  process.exit(1)
})
