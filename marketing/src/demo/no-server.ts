// Stands in for server-only code in the website build. The product window
// only shows pages; if anything it imports needs the server, this says which.
throw new Error(
  "The website's product window imported server code. Keep database and sign-in code inside server functions in the app.",
)
