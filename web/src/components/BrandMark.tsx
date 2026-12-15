// The app's logo: a pothole seen from above, on a rounded square.
// Citizen app = blue (the brand accent); repair desk = black, so the two sites are easy to tell apart.
export default function BrandMark({ tone = 'blue' }: { tone?: 'blue' | 'dark' }) {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill={tone === 'blue' ? '#2563eb' : '#0a0a0a'} />
      <path d="M7 18.5c0-3.3 4-5.5 9-5.5s9 2.2 9 5.5-4 5.5-9 5.5-9-2.2-9-5.5Z" fill="#fff" />
      <path d="M10.5 18.3c0-1.9 2.5-3.1 5.5-3.1s5.5 1.2 5.5 3.1-2.5 3.2-5.5 3.2-5.5-1.3-5.5-3.2Z" fill={tone === 'blue' ? '#1e3a8a' : '#404040'} />
      <path d="M16 6.5v4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
