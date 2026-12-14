// Who is responsible for fixing a pothole? Derived from the road's highway number
// (OpenStreetMap) and the ward map. It's an inference, and the app says so: some
// highway stretches inside the city are handed to the corporation by gazette notification.
import { corporationName, type AreaInfo } from './area.ts'
import type { RoadInfo } from './address.ts'

export interface Contact {
  label: string
  value: string
  href: string
}

export interface Authority {
  name: string
  role: string // why this body
  basis: string // what the inference is based on
  contacts: Contact[]
}

const GBA_HELPLINE: Contact = { label: 'GBA civic helpline (toll-free)', value: '1533', href: 'tel:1533' }
const GBA_SITE: Contact = {
  label: 'Greater Bengaluru Authority',
  value: 'gba.karnataka.gov.in',
  href: 'https://gba.karnataka.gov.in',
}

export function findAuthority(road: RoadInfo | null, area: AreaInfo | null): Authority {
  const ref = road?.ref?.toUpperCase().replace(/\s+/g, '') ?? ''

  if (/(^|;)NH\d+/.test(ref)) {
    return {
      name: 'National Highways Authority of India (NHAI)',
      role: `National highway ${ref.match(/NH\d+\w*/)?.[0]}`,
      basis: 'This road is tagged as a national highway in OpenStreetMap. National highways are maintained by NHAI unless a stretch has been handed over to the city.',
      contacts: [
        { label: 'NHAI highway helpline (toll-free)', value: '1033', href: 'tel:1033' },
        GBA_HELPLINE,
      ],
    }
  }

  if (/(^|;)SH\d+/.test(ref)) {
    return {
      name: 'Karnataka Public Works Department (PWD)',
      role: `State highway ${ref.match(/SH\d+\w*/)?.[0]}`,
      basis: 'This road is tagged as a state highway in OpenStreetMap. State highways are maintained by the PWD unless a stretch has been handed over to the city.',
      contacts: [
        { label: 'Karnataka PWD', value: 'kpwd.karnataka.gov.in', href: 'https://kpwd.karnataka.gov.in' },
        GBA_HELPLINE,
      ],
    }
  }

  if (area) {
    return {
      name: corporationName(area.corporation),
      role: `Ward ${area.ward} · ${area.wardName}`,
      basis: 'City roads are maintained by the city corporation for the ward they run through (Greater Bengaluru Authority ward map, Nov 2025).',
      contacts: [GBA_HELPLINE, GBA_SITE],
    }
  }

  return {
    name: 'Outside Greater Bengaluru',
    role: 'No ward found for this location',
    basis: 'The location is outside the 369 GBA wards, so a panchayat, town municipality or PWD is likely responsible.',
    contacts: [],
  }
}
