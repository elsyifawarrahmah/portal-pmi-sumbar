'use client'
// Halaman pendaftaran relawan (PMR, KSR, TSR, DDS) yang dibuka lewat kode QR. Tanpa login.
// Tautan wajib membawa kode QR (?k=...). Kode itu bisa dimatikan pengurus, punya masa berlaku, dan bisa dibatasi kuotanya.
// Bila kode QR bersifat umum, pendaftar memilih sekolahnya dari daftar sekolah PMI itu (bisa dicari), sehingga datanya
// langsung terhubung ke titik sekolah di Peta Sekolah. Sekolah yang tidak ada di daftar tetap bisa diketik sendiri.
// Pendaftar di bawah 18 tahun (dan semua pendaftar PMR) wajib mengisi tanggal lahir, data orang tua/wali, dan persetujuan wali.
import { daftarPilihan } from '@/lib/sekolahResmi'
import { Suspense, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'
import { JENIS_RELAWAN, labelJenis } from '@/lib/relawan'

const KOSONG = { nama: '', jk: '', tgl: '', asal: '', kelas: '', alamat: '', hp: '', email: '', gol: '', dNama: '', dHp: '', setuju: false, waliSetuju: false, website: '' }
const PELATIHAN_KOSONG = { nama: '', pelaksana: '', jenis: '', tahun: '', sertifikat: null }
// Pencarian sekolah: setiap kata yang diketik harus ada pada nama sekolah (abaikan huruf besar/kecil dan tanda baca)
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const digit = t => String(t || '').replace(/[^0-9]/g, '')
const umurDari = t => { if (!t) return null; const l = new Date(t), n = new Date(); if (isNaN(l)) return null; let a = n.getFullYear() - l.getFullYear(); if (n < new Date(n.getFullYear(), l.getMonth(), l.getDate())) a--; return a }

function Formulir() {
  const { slug } = useParams()
  const q = useSearchParams()
  const kode = q.get('k') || ''
  const supabase = createClient()
  const [info, setInfo] = useState(undefined) // undefined = memuat, {ok:false,pesan} = ditutup/tidak berlaku, {ok:true,...} = siap
  const [jenis, setJenis] = useState('')
  const [f, setF] = useState(KOSONG)
  const [kirim, setKirim] = useState(false)
  const [galat, setGalat] = useState('')
  const [selesai, setSelesai] = useState(false)
  const [sekolahId, setSekolahId] = useState('')   // sekolah dipilih dari daftar
  const [cariSek, setCariSek] = useState('')
  const [lainnya, setLainnya] = useState(false)    // sekolah tidak ada di daftar, ketik sendiri
  const [pelatihan, setPelatihan] = useState([])   // riwayat pelatihan yang pernah diikuti (boleh lebih dari satu, boleh kosong)

  useEffect(() => {
    supabase.rpc('info_pendaftaran', { p_slug: slug, p_kode: kode }).then(({ data, error }) => {
      if (error || !data) { setInfo({ ok: false, pesan: 'Tidak dapat memuat halaman pendaftaran. Periksa sinyal internet lalu muat ulang.' }); return }
      setInfo(data)
      if (data.ok) {
        if (data.jenis) setJenis(data.jenis)
        if (data.asal) setF(p => ({ ...p, asal: String(data.asal).slice(0, 150) }))
      }
    })
  }, [slug, kode])

  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const tambahPelatihan = () => setPelatihan(p => [...p, { ...PELATIHAN_KOSONG }])
  const hapusPelatihan = i => setPelatihan(p => p.filter((_, x) => x !== i))
  const setPel = (i, k, v) => setPelatihan(p => p.map((row, x) => x === i ? { ...row, [k]: v } : row))
  const pmr = jenis.startsWith('pmr')
  const umur = umurDari(f.tgl)
  // Di bawah 18 tahun, atau PMR yang belum mengisi tanggal lahir: data wali wajib
  const anak = umur !== null ? umur < 18 : pmr
  const jenisTerkunci = !!info?.jenis
  const asalTerkunci = !!info?.asal
  const daftarSek = daftarPilihan(info?.nama, Array.isArray(info?.daftar_sekolah) ? info.daftar_sekolah : [])
  const pakaiDaftar = !asalTerkunci && daftarSek.length > 0
  const org = info && info.nama ? { nama: info.nama } : null

  async function submit(e) {
    e.preventDefault(); setGalat('')
    // Periksa isian di layar lebih dulu supaya pendaftar langsung tahu apa yang kurang (server tetap memeriksa ulang)
    if (!jenis) { setGalat('Pilih jenis keanggotaan terlebih dahulu.'); return }
    if (f.nama.trim().length < 3) { setGalat('Isi nama lengkap (minimal 3 huruf).'); return }
    if (digit(f.hp).length < 9) { setGalat('Isi nomor HP / WhatsApp yang benar.'); return }
    if (pmr && !f.tgl) { setGalat('Tanggal lahir wajib diisi untuk pendaftar PMR.'); return }
    if (anak) {
      if (f.dNama.trim().length < 3) { setGalat('Isi nama orang tua / wali.'); return }
      if (digit(f.dHp).length < 9) { setGalat('Isi nomor HP orang tua / wali yang benar.'); return }
      if (digit(f.dHp) === digit(f.hp)) { setGalat('Nomor HP orang tua / wali harus berbeda dari nomor HP pendaftar.'); return }
      if (!f.waliSetuju) { setGalat('Centang pernyataan bahwa orang tua / wali sudah mengetahui dan menyetujui.'); return }
    }
    if (pakaiDaftar && !sekolahId && !(lainnya && f.asal.trim().length >= 3)) { setGalat('Pilih sekolah Anda dari daftar, atau pilih "Sekolah saya tidak ada di daftar" lalu ketik namanya.'); return }
    if (!asalTerkunci && f.asal.trim().length < 3) { setGalat('Asal sekolah / instansi wajib diisi.'); return }
    if (!f.setuju) { setGalat('Centang kotak persetujuan di bagian bawah terlebih dahulu.'); return }
    for (let i = 0; i < pelatihan.length; i++) {
      if (pelatihan[i].nama.trim().length < 2) { setGalat(`Isi nama pelatihan pada baris ke-${i + 1}, atau hapus baris itu.`); return }
    }
    setKirim(true)
    const { data, error } = await supabase.rpc('daftar_relawan', {
      p_slug: slug, p_kode: kode, p_jenis: jenis, p_nama: f.nama, p_jk: f.jk || null, p_tgl: f.tgl || null, p_asal: f.asal, p_kelas: f.kelas,
      p_alamat: f.alamat, p_hp: f.hp, p_email: f.email, p_gol: f.gol || null, p_darurat_nama: f.dNama, p_darurat_hp: f.dHp,
      p_setuju: f.setuju, p_wali_setuju: anak ? f.waliSetuju : false, p_website: f.website,
      // hanya dikirim bila sekolah dipilih dari daftar (fungsi lama tanpa parameter ini tetap bisa dipakai)
      ...(pakaiDaftar && sekolahId && !lainnya && !String(sekolahId).startsWith('resmi:') ? { p_sekolah_id: sekolahId } : {}),
      p_pelatihan: pelatihan.filter(p => p.nama.trim().length >= 2).map(p => ({
        nama: p.nama.trim(), pelaksana: p.pelaksana.trim(), jenis: p.jenis.trim(),
        tahun: p.tahun ? String(p.tahun) : '', sertifikat: p.sertifikat === true,
      })),
    })
    if (error?.message?.startsWith('PMI: ')) { setKirim(false); setGalat(error.message.slice(5)); return }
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

  if (info === undefined) return <div className="dft"><div className="dft-kartu"><p>Memuat…</p></div></div>
  if (!info.ok) return <div className="dft"><div className="dft-kartu">{kepala}<h1>Pendaftaran tidak tersedia</h1><p>{info.pesan}</p></div></div>

  if (selesai) return (
    <div className="dft"><div className="dft-kartu">
      {kepala}
      <div className="dft-ok" aria-hidden="true">✓</div>
      <h1>Pendaftaran terkirim</h1>
      <p>Terima kasih, <b>{f.nama.split(' ')[0]}</b>. Data Anda sudah diterima PMI {org.nama} sebagai <b>{labelJenis(jenis)}</b>. Pengurus akan memeriksa dan menghubungi {anak ? 'orang tua / wali' : 'Anda'} lewat nomor yang didaftarkan.</p>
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
          {jenisTerkunci ? (
            <div className="dft-pilih"><button type="button" className="dft-chip on" aria-pressed="true" disabled><b>{labelJenis(jenis)}</b><span>Sudah ditentukan oleh kode QR ini</span></button></div>
          ) : (
            <div className="dft-pilih">
              {JENIS_RELAWAN.map(([k, nama, ket]) => (
                <button type="button" key={k} className={'dft-chip' + (jenis === k ? ' on' : '')} onClick={() => setJenis(k)} aria-pressed={jenis === k}>
                  <b>{nama}</b><span>{ket}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="dft-grup"><span className="dft-label">Nama lengkap <span className="dft-wajib">*</span></span>
          <input value={f.nama} onChange={e => set('nama', e.target.value)} autoComplete="name" maxLength={100} placeholder="Sesuai kartu pelajar / KTP" required /></label>

        <div className="dft-grup"><span className="dft-label">Jenis kelamin</span>
          <div className="dft-radio">
            {[['L', 'Laki-laki'], ['P', 'Perempuan']].map(([v, t]) => <label key={v} className={f.jk === v ? 'on' : ''}><input type="radio" name="jk" checked={f.jk === v} onChange={() => set('jk', v)} />{t}</label>)}
          </div></div>

        <label className="dft-grup"><span className="dft-label">Tanggal lahir {pmr && <span className="dft-wajib">*</span>}</span>
          <input type="date" value={f.tgl} onChange={e => set('tgl', e.target.value)} max={new Date().toISOString().slice(0, 10)} required={pmr} /></label>

        {pakaiDaftar ? (
          <div className="dft-grup">
            <span className="dft-label">{pmr ? 'Asal sekolah' : 'Asal sekolah / kampus'} <span className="dft-wajib">*</span></span>
            <select aria-label="Pilih sekolah" value={lainnya ? 'lainnya' : sekolahId} onChange={e => {
              const v = e.target.value
              setLainnya(v === 'lainnya')
              setSekolahId(v === 'lainnya' ? '' : v)
              set('asal', daftarSek.find(x => x.id === v)?.nama || '')
            }}>
              <option value="">— Pilih sekolah —</option>
              {daftarSek.map(x => <option key={x.id} value={x.id}>{x.nama}</option>)}
              <option value="lainnya">Sekolah / kampus saya tidak ada di daftar</option>
            </select>
            {lainnya && <input value={f.asal} onChange={e => set('asal', e.target.value)} maxLength={150} placeholder="Ketik nama sekolah / kampus / instansi" style={{ marginTop: 8 }} />}
          </div>
        ) : (
          <label className="dft-grup"><span className="dft-label">{pmr ? 'Asal sekolah' : 'Asal sekolah / kampus / instansi'}</span>
          <input value={f.asal} onChange={e => set('asal', e.target.value)} maxLength={150} readOnly={asalTerkunci} placeholder={pmr ? 'Contoh: SMPN 1 Padang' : 'Contoh: Universitas Andalas'} /></label>
        )}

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
          <div className="dft-label">{anak ? <>Data orang tua / wali <span className="dft-wajib">*</span></> : 'Kontak darurat (opsional)'}</div>
          {anak && <p className="dft-sub" style={{ margin: '0 0 8px' }}>Pendaftar di bawah 18 tahun wajib mengisi data orang tua / wali. Nomor HP-nya harus berbeda dari nomor HP pendaftar.</p>}
          <input value={f.dNama} onChange={e => set('dNama', e.target.value)} maxLength={100} placeholder={anak ? 'Nama orang tua / wali' : 'Nama'} aria-label="Nama orang tua atau wali" required={anak} />
          <input type="tel" inputMode="tel" value={f.dHp} onChange={e => set('dHp', e.target.value)} placeholder="Nomor HP / WhatsApp" aria-label="Nomor HP orang tua atau wali" required={anak} />
        </div>

        <div className="dft-blok">
          <div className="dft-label">Riwayat pelatihan <span style={{ fontWeight: 400, color: 'var(--ink-soft, #7A736E)' }}>(opsional, boleh lebih dari satu)</span></div>
          {pelatihan.length === 0 && <p className="dft-sub" style={{ margin: '0 0 8px' }}>Pernah ikut pelatihan kepalangmerahan? Tambahkan di sini kalau ada.</p>}
          {pelatihan.map((p, i) => (
            <div key={i} style={{ border: '1px solid #E7DED9', borderRadius: 10, padding: 12, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5 }}>Pelatihan {i + 1}</b>
                <button type="button" onClick={() => hapusPelatihan(i)} style={{ background: 'none', border: 0, color: '#B3261E', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Hapus</button>
              </div>
              <input value={p.nama} onChange={e => setPel(i, 'nama', e.target.value)} maxLength={150} placeholder="Nama pelatihan (cth: Pelatihan Pertolongan Pertama)" style={{ marginBottom: 8 }} />
              <input value={p.pelaksana} onChange={e => setPel(i, 'pelaksana', e.target.value)} maxLength={150} placeholder="Pelaksana (siapa yang mengadakan)" style={{ marginBottom: 8 }} />
              <input value={p.jenis} onChange={e => setPel(i, 'jenis', e.target.value)} maxLength={100} placeholder="Jenis pelatihan (cth: Dasar, Lanjutan)" style={{ marginBottom: 8 }} />
              <input type="number" inputMode="numeric" value={p.tahun} onChange={e => setPel(i, 'tahun', e.target.value)} min={1980} max={new Date().getFullYear()} placeholder="Tahun" style={{ marginBottom: 8 }} />
              <div style={{ display: 'flex', gap: 14, fontSize: 13.5, alignItems: 'center' }}>
                <span>Ada sertifikat?</span>
                <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="radio" name={`sert${i}`} checked={p.sertifikat === true} onChange={() => setPel(i, 'sertifikat', true)} />Ada</label>
                <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="radio" name={`sert${i}`} checked={p.sertifikat === false} onChange={() => setPel(i, 'sertifikat', false)} />Tidak ada</label>
              </div>
            </div>
          ))}
          <button type="button" className="dft-btn dft-btn-abu" onClick={tambahPelatihan} style={{ padding: '10px 15px', fontSize: 14 }}>+ Tambah riwayat pelatihan</button>
        </div>

        {/* jebakan untuk robot: manusia tidak melihat kolom ini */}
        <div className="dft-jebakan" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e => set('website', e.target.value)} /></label></div>

        {anak && <label className="dft-setuju"><input type="checkbox" checked={f.waliSetuju} onChange={e => set('waliSetuju', e.target.checked)} />
          <span><b>Orang tua / wali sudah mengetahui dan menyetujui</b> pendaftaran ini serta penggunaan data anak untuk keperluan keanggotaan dan kegiatan kepalangmerahan PMI {org.nama}.</span></label>}

        <label className="dft-setuju"><input type="checkbox" checked={f.setuju} onChange={e => set('setuju', e.target.checked)} />
          <span>Saya menyatakan data ini benar dan <b>setuju datanya dipakai PMI {org.nama}</b> untuk keperluan keanggotaan dan kegiatan kepalangmerahan.</span></label>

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
