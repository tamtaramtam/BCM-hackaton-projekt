export type ServiceStatus = {
  configured: boolean
  ready: boolean
  message: string
}

export type HealthResponse = {
  status: string
  environment: string
  services: {
    supabase: ServiceStatus
    groq: ServiceStatus
    elevenlabs: ServiceStatus
  }
}

export type GeocodeResponse = {
  latitude: number
  longitude: number
}

export type ScraperInfo = {
  id: string
  name: string
  description: string
}

export type ScraperItem = {
  title?: string | null
  source_url?: string | null
  raw_excerpt?: string | null
  data: Record<string, unknown>
}

export type ScraperRunResult = {
  scraper_id: string
  scraper_name: string
  ok: boolean
  started_at: string
  finished_at: string
  item_count: number
  items: ScraperItem[]
  logs: string[]
  error?: string | null
  meta?: Record<string, unknown>
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, init)
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`${path} → ${response.status} ${detail}`)
  }
  return response.json() as Promise<T>
}

export async function fetchHealth(): Promise<HealthResponse> {
  return apiJson<HealthResponse>('/api/health')
}

export async function geocodeLocation(
  district: string,
  street: string | null,
): Promise<GeocodeResponse> {
  return apiJson<GeocodeResponse>('/api/profile/geocode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ district, street }),
  })
}

export async function fetchLabScrapers(): Promise<{ scrapers: ScraperInfo[] }> {
  return apiJson<{ scrapers: ScraperInfo[] }>('/api/lab/scrapers')
}

export async function runLabScraper(
  scraperId: string,
  params: Record<string, unknown> = {},
): Promise<ScraperRunResult> {
  return apiJson<ScraperRunResult>(`/api/lab/scrapers/${scraperId}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ params }),
  })
}

export async function fetchLabRuns(): Promise<{ count: number; runs: ScraperRunResult[] }> {
  return apiJson<{ count: number; runs: ScraperRunResult[] }>('/api/lab/runs')
}

export async function clearLabRuns(): Promise<void> {
  await apiJson<{ status: string }>('/api/lab/runs', { method: 'DELETE' })
}
