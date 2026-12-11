import { useEffect, useState } from 'react'

/** A temporary URL for a Blob (a photo chosen but not saved yet); revoked when it changes or unmounts. */
export function useObjectUrl(b: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!b) { setUrl(null); return }
    const u = URL.createObjectURL(b)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [b])
  return url
}
