// Where the React app lives (CLIENT_URL), without a trailing slash: "https://x.app/" is not a valid Origin.
export const clientUrl = () => (process.env.CLIENT_URL ?? '').trim().replace(/\/+$/, '')
