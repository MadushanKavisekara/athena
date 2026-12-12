// The public website: static pages built by Astro, served by Cloudflare.
// www. addresses send visitors to the bare domain.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.hostname.startsWith("www.")) {
      url.hostname = url.hostname.slice(4)
      return Response.redirect(url.toString(), 308)
    }
    return env.ASSETS.fetch(request)
  },
}
