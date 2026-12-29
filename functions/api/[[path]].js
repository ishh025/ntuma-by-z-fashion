// Forward only API routes, preserving the Pages origin and session cookies.
export function onRequest({request, env}) {
  if (!env.STORE_API) {
    return Response.json({error: 'Store service is not connected yet.'}, {
      status: 503, headers: {'Cache-Control': 'no-store'}
    })
  }
  return env.STORE_API.fetch(request)
}
