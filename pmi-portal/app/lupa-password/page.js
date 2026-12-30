'use client'
import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'

export default function LupaPassword() {
  const [email, setEmail] = useState('')
  const [pesan, setPesan] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function kirim(e) {
    e.preventDefault()
    setError(''); setPesan(''); setLoading(true)
    // Alur "implicit" dipakai supaya tautan di email bisa dibuka di HP/browser mana pun
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { flowType: 'implicit', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` })
    setLoading(false)
    if (error) return setError(error.status === 429 ? 'Terlalu sering meminta. Coba lagi beberapa saat.' : 'Email gagal dikirim. Coba lagi atau hubungi admin.')
    setPesan('Jika email itu terdaftar, tautan ganti password sudah dikirim. Periksa Kotak Masuk dan folder Spam.')
  }

  return (
    <div className="login-wrap"><div className="login-card">
      <h1 style={{ fontSize: 19, margin: '0 0 4px' }}>Lupa password</h1>
      <p style={{ fontSize: 13, color: 'var(--ink-soft)', margin: '0 0 18px' }}>Masukkan email akun Anda. Kami kirim tautan untuk membuat password baru.</p>
      {error && <div className="error-box" role="alert">{error}</div>}
      {pesan && <p role="status" style={{ fontSize: 13.5, fontWeight: 600 }}>{pesan}</p>}
      <form onSubmit={kirim}>
        <div className="field"><label>Email</label><input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nama@gmail.com" /></div>
        <button className="btn btn-primary" style={{ width: '100%', marginTop: 6 }} disabled={loading}>{loading ? 'Mengirim...' : 'Kirim tautan'}</button>
      </form>
      <div style={{ textAlign: 'center', marginTop: 14, fontSize: 14 }}><a href="/login" style={{ color: 'var(--pmi-red)', fontWeight: 700 }}>Kembali ke halaman masuk</a></div>
    </div></div>
  )
}
