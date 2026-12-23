import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const session = { user: { id: 'u1' }, access_token: 't' }
const calls: string[] = []
vi.mock('./supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session } }),
      // supabase-js fires INITIAL_SESSION right away, while getSession() is resolving too
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => { cb('INITIAL_SESSION', session); return { data: { subscription: { unsubscribe() {} } } } },
    },
    from: (t: string) => ({ select: () => ({ eq: () => ({ single: async () => { calls.push(t); return { data: { id: 'u1', full_name: 'Ana' } } } }) }) }),
    rpc: async (f: string) => { calls.push(f); return { data: f === 'is_owner' } },
  },
}))

import { AuthProvider, useAuth } from './auth'

function Probe() {
  const { loading, isCeo, profile } = useAuth()
  return <p>{loading ? 'cargando' : `${profile?.full_name} ${isCeo ? 'ceo' : 'no'}`}</p>
}

describe('AuthProvider', () => {
  it('opening the app looks the profile and roles up once, not once per auth event', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('Ana ceo')
    await new Promise((r) => setTimeout(r, 20))
    await waitFor(() => expect(calls.filter((c) => c === 'is_ceo')).toHaveLength(1))
    expect(calls.filter((c) => c === 'profiles')).toHaveLength(1)
    expect(calls.filter((c) => c === 'platform_whoami')).toHaveLength(1)
  })
})
