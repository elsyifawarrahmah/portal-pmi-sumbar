'use client'
// Halaman pendaftaran relawan (PMR, KSR, TSR, DDS) yang dibuka lewat kode QR. Tanpa login.
import { Suspense, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import { JENIS_RELAWAN, labelJenis } from '@/lib/relawan'

const KOSONG = { nama: '', jk: '', tgl: '', asal: '', kelas: '', alamat: '', hp: '', email: '', gol: '', dNama: '', dHp: '', setuju: false, website: '' }

function Formulir() {
  const { slug } = useParams()
  const q = useSearchParams()
  const supabase = createClient()
  const [org, setOrg] = useState(undefined) // undefined = memuat, null = tidak dikenal
  const [jenis, setJenis] = useState('')
  const [f, setF] = useState(KOSONG)
  const [kirim, setKirim] = useState(false)
  const [galat, setGalat] = useState('')
  const [selesai, setSelesai] = useState(false)

  useEffect(() => {
    const j = q.get('jenis'); if (j && JENIS_RELAWAN.some(x => x[0] === j)) setJenis(j)
    const a = q.get('asal'); if (a) setF(p => ({ ...p, asal: a.slice(0, 150) }))
    supabase.rpc('info_pendaftaran', { p_slug: slug }).then(({ data }) => setOrg(data || null))
  }, [slug])

  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const pmr = jenis.startsWith('pmr')

  async function submit(e) {
    e.preventDefault(); setGalat('')
    // Periksa isian di layar lebih dulu supaya pendaftar langsung tahu apa yang kurang (server tetap memeriksa ulang)
    if (!jenis) { setGalat('Pilih jenis keanggotaan terlebih dahulu.'); return }
    if (f.nama.trim().length < 3) { setGalat('Isi nama lengkap (minimal 3 huruf).'); return }
    if (f.hp.replace(/[^0-9]/g, '').length < 9) { setGalat('Isi nomor HP / WhatsApp yang benar.'); return }
    if (!f.setuju) { setGalat('Centang kotak persetujuan di bagian bawah terlebih dahulu.'); return }
    setKirim(true)
    const { data, error } = await supabase.rpc('daftar_relawan', {
      p_slug: slug, p_jenis: jenis, p_nama: f.nama, p_jk: f.jk || null, p_tgl: f.tgl || null, p_asal: f.asal, p_kelas: f.kelas,
      p_alamat: f.alamat, p_hp: f.hp, p_email: f.email, p_gol: f.gol || null, p_darurat_nama: f.dNama, p_darurat_hp: f.dHp,
      p_setuju: f.setuju, p_website: f.website,
    })
    setKirim(false)
    if (error) { setGalat('Tidak dapat terhubung. Periksa sinyal internet lalu coba lagi.'); return }
    if (!data?.ok) { setGalat(data?.pesan || 'Pendaftaran gagal. Silakan coba lagi.'); return }
    setSelesai(true)
    window.scrollTo?.(0, 0)
  }

  const kepala = (
    <div className="dft-kepala">
      <img src="/logo-pmi.png?v=3" alt="Lambang Palang Merah Indonesia" />
      <div><div className="dft-kecil">Palang Merah Indonesia</div><div className="dft-org">{org ? 'PMI ' + org.nama : 'Pendaftaran Relawan'}</div></div>
    </div>
  )

  if (org === undefined) return <div className="dft"><div className="dft-kartu"><p>Memuat…</p></div></div>
  if (org === null) return <div className="dft"><div className="dft-kartu">{kepala}<h1>Alamat tidak dikenal</h1><p>Kode QR atau tautan ini tidak cocok dengan PMI mana pun. Minta kode QR yang benar kepada pengurus PMI.</p></div></div>

  if (selesai) return (
    <div className="dft"><div className="dft-kartu">
      {kepala}
      <div className="dft-ok" aria-hidden="true">✓</div>
      <h1>Pendaftaran terkirim</h1>
      <p>Terima kasih, <b>{f.nama.split(' ')[0]}</b>. Data Anda sudah diterima PMI {org.nama} sebagai <b>{labelJenis(jenis)}</b>. Pengurus akan memeriksa dan menghubungi Anda lewat nomor yang didaftarkan.</p>
      <button type="button" className="dft-btn dft-btn-abu" onClick={() => { setF({ ...KOSONG, asal: f.asal }); setSelesai(false) }}>Daftarkan orang lain</button>
    </div></div>
  )

  return (
    <div className="dft">
      <form className="dft-kartu" onSubmit={submit} noValidate>
        {kepala}
        <h1>Daftar Relawan PMI</h1>
        <p className="dft-sub">Isi data dengan benar. Tanda <span className="dft-wajib">*</span> wajib diisi.</p>

        <div className="dft-grup">
          <label className="dft-label">Daftar sebagai <span className="dft-wajib">*</span></label>
          <div className="dft-pilih">
            {JENIS_RELAWAN.map(([k, nama, ket]) => (
              <button type="button" key={k} className={'dft-chip' + (jenis === k ? ' on' : '')} onClick={() => setJenis(k)} aria-pressed={jenis === k}>
                <b>{nama}</b><span>{ket}</span>
              </button>
            ))}
          </div>
        </div>

        <label className="dft-grup"><span className="dft-label">Nama lengkap <span className="dft-wajib">*</span></span>
          <input value={f.nama} onChange={e => set('nama', e.target.value)} autoComplete="name" maxLength={100} placeholder="Sesuai kartu pelajar / KTP" required /></label>

        <div className="dft-grup"><span className="dft-label">Jenis kelamin</span>
          <div className="dft-radio">
            {[['L', 'Laki-laki'], ['P', 'Perempuan']].map(([v, t]) => <label key={v} className={f.jk === v ? 'on' : ''}><input type="radio" name="jk" checked={f.jk === v} onChange={() => set('jk', v)} />{t}</label>)}
          </div></div>

        <label className="dft-grup"><span className="dft-label">Tanggal lahir</span>
          <input type="date" value={f.tgl} onChange={e => set('tgl', e.target.value)} max={new Date().toISOString().slice(0, 10)} /></label>

        <label className="dft-grup"><span className="dft-label">{pmr ? 'Asal sekolah' : 'Asal sekolah / kampus / instansi'}</span>
          <input value={f.asal} onChange={e => set('asal', e.target.value)} maxLength={150} placeholder={pmr ? 'Contoh: SMPN 1 Padang' : 'Contoh: Universitas Andalas'} /></label>

        {(pmr || jenis === 'ksr') && <label className="dft-grup"><span className="dft-label">Kelas / semester</span>
          <input value={f.kelas} onChange={e => set('kelas', e.target.value)} maxLength={40} placeholder="Contoh: 8B" /></label>}

        <label className="dft-grup"><span className="dft-label">Alamat</span>
          <textarea rows={2} value={f.alamat} onChange={e => set('alamat', e.target.value)} maxLength={300} placeholder="Jalan, kelurahan, kecamatan" /></label>

        <label className="dft-grup"><span className="dft-label">Nomor HP / WhatsApp <span className="dft-wajib">*</span></span>
          <input type="tel" inputMode="tel" value={f.hp} onChange={e => set('hp', e.target.value)} autoComplete="tel" placeholder="08xxxxxxxxxx" required /></label>

        <label className="dft-grup"><span className="dft-label">Email</span>
          <input type="email" value={f.email} onChange={e => set('email', e.target.value)} autoComplete="email" maxLength={120} placeholder="Boleh dikosongkan" /></label>

        <div className="dft-grup"><span className="dft-label">Golongan darah</span>
          <div className="dft-radio">{['A', 'B', 'AB', 'O'].map(g => <label key={g} className={f.gol === g ? 'on' : ''}><input type="radio" name="gol" checked={f.gol === g} onChange={() => set('gol', f.gol === g ? '' : g)} />{g}</label>)}</div></div>

        <div className="dft-blok">
          <div className="dft-label">Kontak darurat {pmr ? '(orang tua / wali)' : ''}</div>
          <input value={f.dNama} onChange={e => set('dNama', e.target.value)} maxLength={100} placeholder="Nama" aria-label="Nama kontak darurat" />
          <input type="tel" inputMode="tel" value={f.dHp} onChange={e => set('dHp', e.target.value)} placeholder="Nomor HP" aria-label="Nomor HP kontak darurat" />
        </div>

        {/* jebakan untuk robot: manusia tidak melihat kolom ini */}
        <div className="dft-jebakan" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e => set('website', e.target.value)} /></label></div>

        <label className="dft-setuju"><input type="checkbox" checked={f.setuju} onChange={e => set('setuju', e.target.checked)} />
          <span>Saya menyatakan data ini benar dan <b>setuju datanya dipakai PMI {org.nama}</b> untuk keperluan keanggotaan dan kegiatan kepalangmerahan. Untuk peserta di bawah 18 tahun, pendaftaran diketahui orang tua / wali.</span></label>

        {galat && <div className="dft-galat" role="alert">{galat}</div>}
        <button type="submit" className="dft-btn" disabled={kirim}>{kirim ? 'Mengirim…' : 'Kirim Pendaftaran'}</button>
        <p className="dft-kaki">Data Anda hanya dapat dilihat pengurus PMI yang berwenang.</p>
      </form>
    </div>
  )
}

export default function Daftar() {
  return <Suspense fallback={<div className="dft"><div className="dft-kartu"><p>Memuat…</p></div></div>}><Formulir /></Suspense>
}
