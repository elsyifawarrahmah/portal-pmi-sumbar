'use client'
// Dibuka dari tautan di email "lupa password"
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

export default function ResetPassword() {
  const [status, setStatus] = useState('cek') // 'cek' | 'siap' | 'gagal'
  const [sandi, setSandi] = useState('')
  const [ulang, setUlang] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const sudahDicek = useRef(false)

  useEffect(() => {
    if (sudahDicek.current) return
    sudahDicek.current = true
    ;(async () => {
      const h = new URLSearchParams(window.location.hash.slice(1))
      // Hapus token dari address bar
      window.history.replaceState(null, '', window.location.pathname)
      const access_token = h.get('access_token'), refresh_token = h.get('refresh_token')
      if (h.get('type') !== 'recovery' || !access_token || !refresh_token) return setStatus('gagal')
      const { error } = await createClient().auth.setSession({ access_token, refresh_token })
      setStatus(error ? 'gagal' : 'siap')
    })()
  }, [])

  async function simpan(e) {
    e.preventDefault()
    if (sandi !== ulang) return setError('Ulangan password tidak sama.')
    setError(''); setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password: sandi })
    if (error) {
      setLoading(false)
      return setError(/different from the old/i.test(error.message) ? 'Password baru harus berbeda dari yang lama.' : 'Password gagal diganti. Minta tautan baru lalu coba lagi.')
    }
    await supabase.auth.signOut()
    window.location.href = '/login?reset=ok'
  }

  return (
    <div className="login-wrap"><div className="login-card">
      <h1 style={{ fontSize: 19, margin: '0 0 14px' }}>Buat password baru</h1>
      {status === 'cek' && <p>Memeriksa tautan...</p>}
      {status === 'gagal' && <>
        <div className="error-box" role="alert">Tautan tidak berlaku atau sudah kedaluwarsa.</div>
        <a href="/lupa-password" style={{ color: 'var(--pmi-red)', fontWeight: 700 }}>Minta tautan baru</a>
      </>}
      {status === 'siap' && <form onSubmit={simpan}>
        {error && <div className="error-box" role="alert">{error}</div>}
        <div className="field"><label>Password baru (minimal 8 karakter)</label><input type="password" required minLength={8} value={sandi} onChange={e => setSandi(e.target.value)} /></div>
        <div className="field"><label>Ulangi password baru</label><input type="password" required minLength={8} value={ulang} onChange={e => setUlang(e.target.value)} /></div>
        <button className="btn btn-primary" style={{ width: '100%', marginTop: 6 }} disabled={loading}>{loading ? 'Menyimpan...' : 'Simpan password'}</button>
      </form>}
    </div></div>
  )
}
