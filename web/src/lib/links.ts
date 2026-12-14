// The citizen app and the admin app are two separate sites (ports 5173 and 3001 in
// development). Set VITE_CLIENT_URL and VITE_ADMIN_URL when deploying them.
const trim = (u: string | undefined) => u?.trim().replace(/\/+$/, '') || undefined

export const CLIENT_URL = trim(import.meta.env.VITE_CLIENT_URL) ?? 'http://localhost:5173'
export const ADMIN_URL = trim(import.meta.env.VITE_ADMIN_URL) ?? 'http://localhost:3001'

/** A report's public page in the citizen app. */
export const clientReportUrl = (id: string) => `${CLIENT_URL}/#/reports/${id}`
