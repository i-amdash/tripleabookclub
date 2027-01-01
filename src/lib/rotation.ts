import type { Suggestion } from '@/types/database.types'

export const themes2027 = [
  'Contemporary Fiction', 'Romance', 'Historical Fiction', 'Psychological Thrillers',
  'Coming-of-Age Fiction', 'Magical Realism', 'Translated Fiction', 'Satire & Humour',
  'Science Fiction', 'Gothic Horror', 'Short Stories & Novellas', 'African Literature',
]

export type HostPlan = {
  period: string
  names: string[]
  isHost: boolean
  channel: 'website' | 'whatsapp' | null
  venue: string | null
  nominations: boolean
  voting: boolean
}

export type ClubMonth = HostPlan & {
  suggestions: Suggestion[]
  userVotes: string[]
}

export function periodParts(period: string) {
  const [year, month] = period.split('-').map(Number)
  return { month, year }
}
