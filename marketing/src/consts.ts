/** The dashboard itself. Sign-in links go straight to its login page. */
export const APP_URL = (import.meta.env.PUBLIC_APP_URL || "https://app.athenaco.site").replace(/\/+$/, "")
/** Signing in with Google creates the account, so one page does both. */
export const SIGN_IN_URL = `${APP_URL}/login`
export const GET_STARTED_URL = SIGN_IN_URL
export const GITHUB_URL = "https://github.com/MadushanKavisekara/athena"
/** The maker's X account, linked from the footer. */
export const X_URL = "https://x.com/JustMadushan"
export const CONTACT_EMAIL = import.meta.env.PUBLIC_CONTACT_EMAIL ?? ""
export const OPERATOR_NAME = import.meta.env.PUBLIC_OPERATOR_NAME ?? "the installation operator"
