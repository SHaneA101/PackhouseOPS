import { productivity } from '../JavaScript/productivity-metrics.js'
export { productivity }

export async function handleProductivity(request, response, json, performance, permitted) {
  const authorization=request.headers.authorization
  if (!/^Bearer \S+$/i.test(authorization || '')) return json(response,401,{error:'Sign in to view productivity.'})
  try {
    if (!await permitted(authorization)) return json(response,403,{error:'Dashboard access required.'})
  } catch {
    return json(response,503,{error:'Could not check dashboard access. Try again.'})
  }
  try {
    return json(response,200,productivity(await performance()))
  } catch {
    return json(response,503,{error:'Production data unavailable. Check the Paltrack connection and retry.'})
  }
}
