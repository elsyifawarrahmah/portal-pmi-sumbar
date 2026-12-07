'use client'
// Pembuat kode QR pendaftaran relawan (PMR, KSR, TSR, DDS) + poster A4 siap cetak.
// Setiap kode QR disimpan di database sehingga bisa dimatikan, diberi masa berlaku, dan dibatasi kuotanya.
// Admin dan operator Provinsi membuat kode untuk PMI mana pun; operator kab/kota hanya untuk PMI-nya.
import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { JENIS_RELAWAN, labelJenis, urlDaftar, statusQr } from '@/lib/relawan'

const PW = 794, PH = 1123 // A4 pada 96 dpi

export default function PendaftaranQR() {
  const supabase = createClient()
  const [orgs, setOrgs] = useState([])
  const [profil, setProfil] = useState(null)
  const [muat, setMuat] = useState(true)
  const [slug, setSlug] = useState('')
  const [jenis, setJenis] = useState('')
  const [asal, setAsal] = useState('')
  const [sekolahList, setSekolahList] = useState([])
  const [sekolahId, setSekolahId] = useState('')
  const [qr, setQr] = useState('')
  const [berlaku, setBerlaku] = useState('')
  const [kuota, setKuota] = useState('')
  const [daftarQr, setDaftarQr] = useState([])
  const [pilihId, setPilihId] = useState('')
  const [galatQr, setGalatQr] = useState('')
  const [simpan, setSimpan] = useState(false)
  const [origin, setOrigin] = useState('')
  const [pesan, setPesan] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [lebar, setLebar] = useState(520)
  const wadah = useRef(null)
  const poster = useRef(null)

  useEffect(() => {
    setOrigin(window.location.origin)
    ;(async () => {
      const { data: u } = await supabase.auth.getUser()
      let p = null
      if (u?.user) { const r = await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).maybeSingle(); p = r.data }
      const { data: o } = await supabase.from('pmi_organisasi').select('id, slug, nama, jenis, urut').order('urut')
      setProfil(p); setOrgs(o || [])
      const milik = (o || []).find(x => x.id === p?.organisasi_id)
      // Admin: mulai dari PMI kab/kota pertama (bukan Provinsi), operator: otomatis PMI-nya sendiri
      const awal = (o || []).find(x => x.jenis !== 'provinsi') || (o || [])[0]
      setSlug(milik ? milik.slug : awal?.slug || '')
      await muatQr()
      // Sekolah yang sudah ditandai di Peta Sekolah (diabaikan bila fitur peta belum diaktifkan)
      const sk = await supabase.from('relawan_sekolah').select('id, organisasi_id, nama').order('nama')
      const daftarSk = sk.error ? [] : sk.data || []
      setSekolahList(daftarSk)
      const dariPeta = new URLSearchParams(window.location.search).get('sekolah')
      const s0 = daftarSk.find(x => x.id === dariPeta)
      if (s0) { const o0 = (o || []).find(x => x.id === s0.organisasi_id); if (o0) setSlug(o0.slug); setSekolahId(s0.id); setAsal(s0.nama) }
      setMuat(false)
    })()
  }, [])

  async function muatQr(pilih) {
    const { data, error } = await supabase.rpc('relawan_qr_daftar')
    if (error) {
      const belum = error.code === '42883' || error.code === 'PGRST202' || /relawan_qr/.test(error.message || '')
      setGalatQr(belum ? 'Fitur kode QR yang bisa dimatikan belum aktif. Jalankan supabase-migrasi-relawan-penguatan.sql di Supabase (SQL Editor) satu kali.' : 'Gagal memuat kode QR: ' + error.message)
      setDaftarQr([]); return
    }
    setGalatQr(''); setDaftarQr(data || [])
    if (pilih) setPilihId(pilih)
  }

  useEffect(() => {
    if (!wadah.current) return
    const ro = new ResizeObserver(([e]) => setLebar(e.contentRect.width))
    ro.observe(wadah.current); return () => ro.disconnect()
  }, [])

  const orgMilik = orgs.find(o => o.id === profil?.organisasi_id)
  // Operator PMI kab/kota hanya boleh membuat QR untuk PMI-nya sendiri
  const terkunci = profil?.role === 'operator' && orgMilik && orgMilik.jenis !== 'provinsi'
  const org = orgs.find(o => o.slug === slug)
  const sekolahOrg = sekolahList.filter(x => x.organisasi_id === org?.id)
  const qrOrg = daftarQr.filter(x => x.organisasi_id === org?.id)
  // Poster menampilkan kode QR yang dipilih di daftar; bila belum ada yang dipilih, kode terbaru PMI ini
  const aktifQr = qrOrg.find(x => x.id === pilihId) || qrOrg[0] || null
  const tautan = org && origin && aktifQr ? urlDaftar(origin, org.slug, aktifQr.kode) : ''

  useEffect(() => {
    let batal = false
    if (!tautan) { setQr(''); return }
    QRCode.toDataURL(tautan, { margin: 1, width: 720, errorCorrectionLevel: 'M', color: { dark: '#1B1715', light: '#FFFFFF' } }).then(u => { if (!batal) setQr(u) })
    return () => { batal = true }
  }, [tautan])

  const skala = Math.min(1, lebar / PW) || 0.5
  const judulJenis = aktifQr?.jenis ? labelJenis(aktifQr.jenis) : 'PMR  ·  KSR  ·  TSR  ·  DDS'
  const asalPoster = aktifQr?.asal || ''
  const info = t => { setPesan(t); clearTimeout(info.t); info.t = setTimeout(() => setPesan(''), 4500) }
  const nama = org && aktifQr ? `${slug}-${aktifQr.jenis || 'semua'}-${aktifQr.kode.slice(0, 4)}` : 'qr'

  async function unduh() {
    setSibuk(true)
    try {
      const { toPng } = await import('html-to-image')
      const url = await toPng(poster.current, { pixelRatio: 3, cacheBust: true, backgroundColor: '#ffffff' })
      const a = document.createElement('a'); a.href = url; a.download = `qr-daftar-relawan-${nama}.png`; a.click()
      info('Poster QR berhasil diunduh.')
    } catch (e) { info('Gagal membuat gambar: ' + (e.message || e)) }
    setSibuk(false)
  }
  async function salin() { try { await navigator.clipboard.writeText(tautan); info('Tautan disalin.') } catch { info('Gagal menyalin. Salin tautan di kotak secara manual.') } }
  const teksWa = org && tautan ? `Pendaftaran relawan ${judulJenis} PMI ${org.nama}${asalPoster ? ' (' + asalPoster + ')' : ''}. Daftar lewat tautan ini: ${tautan}` : ''

  async function buat() {
    if (!org) return
    const k = kuota.trim() === '' ? null : Number(kuota)
    if (k !== null && (!Number.isInteger(k) || k < 1)) { info('Kuota harus berupa angka bulat minimal 1, atau dikosongkan.'); return }
    setSimpan(true)
    const { data, error } = await supabase.from('relawan_qr').insert({ organisasi_id: org.id, jenis: jenis || null, asal: asal.trim() || null, berlaku_sampai: berlaku || null, kuota: k, ...(sekolahId ? { sekolah_id: sekolahId } : {}) }).select('id').single()
    setSimpan(false)
    if (error) { info(error.code === '42P01' || error.code === 'PGRST205' ? 'Tabel relawan_qr belum ada. Jalankan supabase-migrasi-relawan-penguatan.sql.' : 'Gagal membuat kode QR: ' + error.message); return }
    await muatQr(data.id); info('Kode QR dibuat. Poster di sebelah kanan sudah memakai kode ini.')
  }
  async function ubahAktif(x, aktif) {
    const { error } = await supabase.from('relawan_qr').update({ aktif, dimatikan_at: aktif ? null : new Date().toISOString() }).eq('id', x.id)
    if (error) { info('Gagal: ' + error.message); return }
    await muatQr(); info(aktif ? 'Kode QR diaktifkan kembali.' : 'Kode QR ditutup. Pemindai tidak bisa mendaftar lagi.')
  }
  async function hapusQr(x) {
    if (!confirm('Hapus kode QR ini? QR yang sudah dicetak tidak akan bisa dipakai lagi. Data pendaftar yang sudah masuk tetap tersimpan.')) return
    const { error } = await supabase.from('relawan_qr').delete().eq('id', x.id)
    if (error) { info('Gagal menghapus: ' + error.message); return }
    if (pilihId === x.id) setPilihId('')
    await muatQr(); info('Kode QR dihapus.')
  }

  const cssCetak = `@page{size:A4 portrait;margin:0}
  @media print{html,body{background:#fff !important;margin:0 !important}
    body *{visibility:hidden !important}
    .qr-cetak,.qr-cetak *{visibility:visible !important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .qr-cetak{position:fixed !important;left:0;top:0;width:210mm !important;height:297mm !important;overflow:hidden;box-shadow:none !important;border-radius:0 !important}
    .qr-skala{transform:scale(${(210 / 25.4 * 96) / PW}) !important;transform-origin:top left !important}}`

  return (
    <div className="app">
      <style>{cssCetak}</style>
      <Sidebar />
      <div className="main">
        <div className="topbar qr-tutup"><div><h1>Pendaftaran Relawan lewat QR</h1>
          <p className="desc">Cetak atau bagikan kode QR. Siswa atau calon relawan cukup memindai dengan kamera HP, mengisi formulir, lalu datanya masuk ke menu Anggota &amp; Verifikasi.</p></div></div>

        {muat ? <div className="kosong qr-tutup">Memuat…</div> : orgs.length === 0 ? <div className="kosong qr-tutup">Data organisasi PMI belum ada. Jalankan supabase-migrasi-organisasi.sql dan supabase-migrasi-relawan-pendaftaran.sql di Supabase.</div> : (
          <div className="qr-grid">
            <div className="qr-kontrol qr-tutup">
              <label>PMI
                <select value={slug} onChange={e => { setSlug(e.target.value); setSekolahId('') }} disabled={terkunci}>
                  {orgs.map(o => <option key={o.slug} value={o.slug}>PMI {o.nama}</option>)}
                </select>
                {terkunci && <small>Akun operator hanya dapat membuat kode QR untuk PMI sendiri.</small>}
              </label>
              <div className="qr-label">Untuk siapa kode ini?</div>
              <div className="qr-chips">
                <button type="button" className={!jenis ? 'on' : ''} onClick={() => setJenis('')}>Semua (pendaftar memilih)</button>
                {JENIS_RELAWAN.map(([k, n]) => <button type="button" key={k} className={jenis === k ? 'on' : ''} onClick={() => setJenis(k)}>{n}</button>)}
              </div>
              {sekolahOrg.length > 0 && (
                <label>Sekolah dari Peta Sekolah <em>(opsional)</em>
                  <select value={sekolahId} onChange={e => { const v = e.target.value; setSekolahId(v); const sk = sekolahOrg.find(x => x.id === v); setAsal(sk ? sk.nama : '') }}>
                    <option value="">Tidak dikaitkan ke sekolah di peta</option>
                    {sekolahOrg.map(x => <option key={x.id} value={x.id}>{x.nama}</option>)}
                  </select>
                </label>
              )}
              <label>Nama sekolah / instansi <em>(opsional, otomatis terisi di formulir)</em>
                <input value={asal} onChange={e => setAsal(e.target.value)} maxLength={150} disabled={!!sekolahId} placeholder="Contoh: SMAN 1 Padang" />
              </label>
              {sekolahId && <p className="poster-bantu" style={{ margin: 0 }}>Pendaftar lewat kode ini otomatis tercatat di sekolah tersebut dan muncul di Peta Sekolah.</p>}
              {!sekolahId && !asal.trim() && sekolahOrg.length > 0 && <p className="poster-bantu" style={{ margin: 0 }}><b>Kode umum:</b> siswa memilih sendiri sekolahnya dari daftar sekolah PMI ini di formulir, jadi satu poster bisa dipakai untuk semua sekolah. Pilih sekolah di atas bila ingin kode khusus satu sekolah.</p>}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label>Berlaku sampai <em>(opsional)</em>
                  <input type="date" value={berlaku} min={new Date().toISOString().slice(0, 10)} onChange={e => setBerlaku(e.target.value)} />
                </label>
                <label>Kuota pendaftar <em>(opsional)</em>
                  <input type="number" min={1} step={1} inputMode="numeric" value={kuota} onChange={e => setKuota(e.target.value)} placeholder="Tanpa batas" />
                </label>
              </div>
              <div className="qr-aksi">
                <button className="btn btn-primary" onClick={buat} disabled={simpan || !org || !!galatQr}>{simpan ? 'Membuat…' : '+ Buat Kode QR Baru'}</button>
              </div>
              {galatQr && <div className="poster-pesan" role="alert">{galatQr}</div>}

              <div className="qr-label">Kode QR {org ? 'PMI ' + org.nama : ''}</div>
              {qrOrg.length === 0 ? <p className="poster-bantu" style={{ margin: 0 }}>Belum ada kode QR. Atur pilihan di atas lalu tekan <b>Buat Kode QR Baru</b>.</p> : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {qrOrg.map(x => { const st = statusQr(x), dipilih = aktifQr?.id === x.id; return (
                    <div key={x.id} className="agt-kartu" style={{ padding: '10px 12px', border: dipilih ? '2px solid #C8102E' : undefined }}>
                      <div className="agt-atas" onClick={() => setPilihId(x.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setPilihId(x.id)}>
                        <div style={{ minWidth: 0 }}>
                          <div className="agt-nama">{x.jenis ? labelJenis(x.jenis) : 'Semua jenis'}{x.asal ? ' · ' + x.asal : ''}</div>
                          <div className="agt-sub">{x.jumlah} pendaftar{x.kuota ? ' dari kuota ' + x.kuota : ''}{x.berlaku_sampai ? ' · sampai ' + new Date(x.berlaku_sampai + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</div>
                        </div>
                        <div className="agt-chips"><span className="agt-chip" style={{ background: st.bg, color: st.warna }}>{st.label}</span></div>
                      </div>
                      <div className="agt-aksi" style={{ marginTop: 8 }}>
                        {!dipilih && <button className="btn btn-ghost" onClick={() => setPilihId(x.id)}>Tampilkan poster</button>}
                        {x.aktif ? <button className="btn btn-ghost" onClick={() => ubahAktif(x, false)}>Tutup pendaftaran</button> : <button className="btn btn-primary" onClick={() => ubahAktif(x, true)}>Aktifkan lagi</button>}
                        <button className="btn btn-ghost" style={{ color: '#B3261E' }} onClick={() => hapusQr(x)}>Hapus</button>
                      </div>
                    </div>) })}
                </div>
              )}

              <label>Tautan pendaftaran
                <textarea readOnly rows={3} value={tautan} onFocus={e => e.target.select()} placeholder="Buat atau pilih kode QR terlebih dahulu" />
              </label>
              <div className="qr-aksi">
                <button className="btn btn-primary" onClick={unduh} disabled={sibuk || !qr}>{sibuk ? 'Membuat gambar…' : 'Unduh Poster QR (PNG)'}</button>
                <button className="btn btn-ghost" onClick={() => window.print()} disabled={!qr}>Cetak Poster (A4)</button>
                <button className="btn btn-ghost" onClick={salin} disabled={!tautan}>Salin Tautan</button>
                {tautan && <a className="btn btn-ghost" href={'https://wa.me/?text=' + encodeURIComponent(teksWa)} target="_blank" rel="noreferrer">Kirim lewat WhatsApp</a>}
                {tautan && <a className="btn btn-ghost" href={tautan} target="_blank" rel="noreferrer">Coba Formulir</a>}
              </div>
              {pesan && <div className="poster-pesan" role="status">{pesan}</div>}
              <p className="poster-bantu">Tips: buat satu kode per sekolah (isi nama sekolahnya) supaya data pendaftar langsung terkelompok per sekolah. Kode yang bocor atau sudah tidak dipakai bisa langsung ditutup dari daftar di atas; kode yang ditutup, kedaluwarsa, atau kuotanya penuh tidak bisa dipakai mendaftar. Untuk mencetak, atur margin ke <b>Tidak ada</b> dan centang <b>Grafik latar belakang</b>.</p>
            </div>

            <div ref={wadah} className="qr-pratinjau">
              <div className="qr-cetak" style={{ width: PW * skala, height: PH * skala }}>
                <div className="qr-skala" style={{ width: PW, height: PH, transform: `scale(${skala})`, transformOrigin: 'top left' }}>
                  <div ref={poster} style={{ width: PW, height: PH, background: '#fff', position: 'relative', overflow: 'hidden', fontFamily: "'Space Grotesk','Inter','Segoe UI',Arial,sans-serif", color: '#1B1715', boxSizing: 'border-box' }}>
                    <div style={{ background: 'linear-gradient(135deg,#C8102E,#9E0C24)', color: '#fff', height: 250, padding: '40px 56px', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 28 }}>
                      <img src="/logo-pmi.png?v=3" alt="" style={{ width: 118, height: 118, objectFit: 'contain' }} />
                      <div><div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '.12em', opacity: .9 }}>PALANG MERAH INDONESIA</div>
                        <div style={{ fontSize: 50, fontWeight: 800, lineHeight: 1.05, marginTop: 6 }}>PMI {org?.nama || ''}</div></div>
                    </div>
                    <div style={{ textAlign: 'center', marginTop: 44 }}>
                      <div style={{ fontSize: 66, fontWeight: 800, color: '#8C0F24', lineHeight: 1 }}>DAFTAR RELAWAN</div>
                      <div style={{ display: 'inline-block', marginTop: 16, background: '#FDECEE', color: '#C8102E', fontSize: 30, fontWeight: 800, padding: '8px 28px', borderRadius: 99 }}>{judulJenis}</div>
                      {asalPoster ? <div style={{ marginTop: 12, fontSize: 26, fontWeight: 700, color: '#4A403C' }}>{asalPoster}</div> : null}
                    </div>
                    <div style={{ margin: '34px auto 0', width: 500, height: 500, border: '10px solid #C8102E', borderRadius: 34, padding: 14, boxSizing: 'border-box', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {qr ? <img src={qr} alt="Kode QR pendaftaran" style={{ width: 460, height: 460, display: 'block' }} /> : <div style={{ fontSize: 26, fontWeight: 700, color: '#8C0F24', textAlign: 'center', padding: 30 }}>Buat kode QR terlebih dahulu</div>}
                    </div>
                    <div style={{ textAlign: 'center', marginTop: 22, fontSize: 28, fontWeight: 800 }}>Scan dengan kamera HP</div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: 22, marginTop: 24, padding: '0 40px' }}>
                      {['Buka kamera HP', 'Arahkan ke kode QR', 'Isi formulir lalu kirim'].map((t, i) => (
                        <div key={t} style={{ flex: 1, textAlign: 'center' }}>
                          <div style={{ width: 52, height: 52, borderRadius: '50%', background: '#C8102E', color: '#fff', fontSize: 28, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px' }}>{i + 1}</div>
                          <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2 }}>{t}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: '#8C0F24', color: '#fff', textAlign: 'center', padding: '16px 24px', fontSize: 18, fontWeight: 600, letterSpacing: '.02em' }}>Data pendaftar hanya dapat dilihat pengurus PMI yang berwenang</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
