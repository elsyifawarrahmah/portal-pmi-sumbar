'use client'
// Anggota relawan yang mendaftar (lewat QR atau manual): monitor, verifikasi, dan ekspor.
// Operator hanya melihat/mengelola relawan PMI-nya; admin dan operator Provinsi memantau semua PMI.
// Data dimuat per halaman (50 per halaman) dengan penyaringan di server, jadi tetap ringan walau pendaftarnya ribuan.
import { waktuWib } from '@/lib/waktu'
import UbahAnggota from '@/components/UbahAnggota'
import KelompokAsal from '@/components/KelompokAsal'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase-browser'
import Sidebar from '@/components/Sidebar'
import { JENIS_RELAWAN, labelJenis, STATUS_RELAWAN } from '@/lib/relawan'

const waLink = hp => { const d = String(hp || '').replace(/[^0-9]/g, ''); return d ? 'https://wa.me/' + (d.startsWith('0') ? '62' + d.slice(1) : d) : '#' }
const umur = t => { if (!t) return ''; const l = new Date(t), n = new Date(); let a = n.getFullYear() - l.getFullYear(); if (n < new Date(n.getFullYear(), l.getMonth(), l.getDate())) a--; return a >= 0 ? a + ' th' : '' }
const UKURAN = 50
const BARU = { organisasi_id: '', jenis: 'pmr_madya', nama_lengkap: '', no_hp: '', jenis_kelamin: '', tanggal_lahir: '', asal: '', kelas: '', alamat: '', wali_nama: '', wali_hp: '', wali_setuju: false }
const umurAngka = t => { if (!t) return null; const l = new Date(t), n = new Date(); if (isNaN(l)) return null; let a = n.getFullYear() - l.getFullYear(); if (n < new Date(n.getFullYear(), l.getMonth(), l.getDate())) a--; return a }
const bersih = t => String(t || '').replace(/[%,()*\\]/g, ' ').replace(/\s+/g, ' ').trim()
const pelatihanTeks = r => (r.relawan_pelatihan || []).map(p => `${p.nama}${p.jenis ? ' (' + p.jenis + ')' : ''}${p.pelaksana ? ' - ' + p.pelaksana : ''}${p.tahun ? ' - ' + p.tahun : ''} - sertifikat: ${p.sertifikat ? 'ada' : 'tidak ada'}`).join('; ')
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export default function Anggota() {
  const supabase = createClient()
  const [rows, setRows] = useState([])
  const [tampil, setTampil] = useState('sekolah')
  const [fSekolah, setFSekolah] = useState('')
  const [namaSekolah, setNamaSekolah] = useState('')
  const [total, setTotal] = useState(0)
  const [halaman, setHalaman] = useState(0)
  const [rekapDb, setRekapDb] = useState([])
  const [cariPakai, setCariPakai] = useState('')
  const [mengekspor, setMengekspor] = useState(false)
  const permintaan = useRef(0)
  const [orgs, setOrgs] = useState([])
  const [profil, setProfil] = useState(null)
  const [uid, setUid] = useState(null)
  const [muat, setMuat] = useState(true)
  const [galatMuat, setGalatMuat] = useState('')
  const [fOrg, setFOrg] = useState('')
  const [fJenis, setFJenis] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [cari, setCari] = useState('')
  const [buka, setBuka] = useState(null)
  const [pesan, setPesan] = useState('')
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(BARU)
  const [simpan, setSimpan] = useState(false)

  const info = t => { setPesan(t); clearTimeout(info.t); info.t = setTimeout(() => setPesan(''), 4500) }

  // Bangun kueri dengan penyaringan di server
  function kueri(kolom, opsi) {
    let qy = supabase.from('relawan_anggota').select(kolom, opsi)
    if (fOrg) qy = qy.eq('organisasi_id', fOrg)
    if (fJenis) qy = qy.eq('jenis', fJenis)
    if (fStatus) qy = qy.eq('status', fStatus)
    if (fSekolah) qy = qy.eq('sekolah_id', fSekolah)
    const k = bersih(cariPakai)
    if (k) qy = qy.or(`nama_lengkap.ilike.%${k}%,asal.ilike.%${k}%,no_hp.ilike.%${k}%,kelas.ilike.%${k}%`)
    return qy.order('created_at', { ascending: false }).order('id')
  }
  const galatTabel = error => {
    const belum = error.code === '42P01' || error.code === 'PGRST205' || /relawan_anggota/.test(error.message || '')
    return belum ? 'Tabel relawan_anggota belum dibuat. Jalankan supabase-migrasi-relawan-pendaftaran.sql di Supabase (SQL Editor) satu kali.' : 'Gagal memuat: ' + error.message
  }

  async function muatAwal() {
    const { data: u } = await supabase.auth.getUser()
    setUid(u?.user?.id || null)
    if (u?.user) { const r = await supabase.from('profiles').select('role, organisasi_id').eq('id', u.user.id).maybeSingle(); setProfil(r.data) }
    const { data: o } = await supabase.from('pmi_organisasi').select('id, slug, nama, jenis, urut').order('urut')
    setOrgs(o || [])
  }
  async function muatRekap() {
    const { data, error } = await supabase.rpc('relawan_rekap')
    if (!error) setRekapDb(data || [])
    else if (error.code === '42883' || error.code === 'PGRST202') setGalatMuat('Fungsi rekap belum ada. Jalankan supabase-migrasi-relawan-penguatan.sql di Supabase (SQL Editor) satu kali.')
  }
  async function muatHalaman() {
    const no = ++permintaan.current
    setMuat(true)
    const dari = halaman * UKURAN
    const { data, error, count } = await kueri('*, pmi_organisasi(nama, slug), relawan_pelatihan(nama, pelaksana, jenis, tahun, sertifikat)', { count: 'exact' }).range(dari, dari + UKURAN - 1)
    if (no !== permintaan.current) return // ada permintaan yang lebih baru
    if (error) { setGalatMuat(galatTabel(error)); setRows([]); setTotal(0) }
    else if (!(data || []).length && halaman > 0) { setHalaman(h => Math.max(0, h - 1)); return }
    else { setGalatMuat(''); setRows(data || []); setTotal(count || 0) }
    setMuat(false)
  }
  async function segarkan() { await Promise.all([muatHalaman(), muatRekap()]) }

  useEffect(() => { muatAwal(); muatRekap() }, [])
  // Dibuka dari Peta Sekolah: /relawan/anggota?sekolah=ID menyaring ke satu sekolah
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('sekolah')
    if (id) setFSekolah(id)
  }, [])
  useEffect(() => {
    if (!fSekolah) { setNamaSekolah(''); return }
    supabase.from('relawan_sekolah').select('nama').eq('id', fSekolah).maybeSingle().then(({ data }) => setNamaSekolah(data?.nama || ''))
  }, [fSekolah])
  // Kata kunci pencarian dipakai setelah pengguna berhenti mengetik sebentar
  useEffect(() => { const t = setTimeout(() => { setCariPakai(c => c === cari ? c : cari); }, 350); return () => clearTimeout(t) }, [cari])
  useEffect(() => { setHalaman(0) }, [fOrg, fJenis, fStatus, fSekolah, cariPakai])
  useEffect(() => { muatHalaman() }, [halaman, fOrg, fJenis, fStatus, fSekolah, cariPakai])

  const role = profil?.role
  const orgSaya = orgs.find(o => o.id === profil?.organisasi_id)
  const bolehKelola = r => role === 'admin' || (role === 'operator' && r.organisasi_id === profil?.organisasi_id)
  const adaBanyakOrg = role === 'admin' || orgSaya?.jenis === 'provinsi' || rekapDb.length > 1
  const orgBisaTambah = role === 'admin' ? orgs : orgs.filter(o => o.id === profil?.organisasi_id)

  const jml = k => rekapDb.reduce((n, x) => n + Number(x[k] || 0), 0)
  const ringkas = { total: jml('total'), menunggu: jml('menunggu'), aktif: jml('aktif'), lain: jml('lain') }
  const rekap = rekapDb.map(x => ({ id: x.organisasi_id, nama: x.nama, total: Number(x.total), menunggu: Number(x.menunggu), aktif: Number(x.aktif), pmr: Number(x.pmr), ksr: Number(x.ksr), tsr: Number(x.tsr), dds: Number(x.dds) }))
  const tersaring = rows
  const jumlahHalaman = Math.max(1, Math.ceil(total / UKURAN))
  const dariNo = total === 0 ? 0 : halaman * UKURAN + 1, sampaiNo = Math.min(total, (halaman + 1) * UKURAN)

  async function ubahStatus(r, status) {
    const { error } = await supabase.from('relawan_anggota').update({ status, diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString() }).eq('id', r.id)
    if (error) { info('Gagal: ' + error.message); return }
    info(`${r.nama_lengkap}: ${STATUS_RELAWAN[status].label}`); segarkan()
  }
  async function hapus(r) {
    if (!confirm(`Hapus data ${r.nama_lengkap}? Tindakan ini tidak dapat dibatalkan.`)) return
    const { error } = await supabase.from('relawan_anggota').delete().eq('id', r.id)
    if (error) { info('Gagal menghapus: ' + error.message); return }
    info('Data dihapus.'); segarkan()
  }
  const menungguBisa = tersaring.filter(r => r.status === 'menunggu' && bolehKelola(r))
  async function setujuiSemua() {
    if (!menungguBisa.length || !confirm(`Setujui ${menungguBisa.length} pendaftar yang tampil di halaman ini?`)) return
    const ids = menungguBisa.map(r => r.id)
    const { error } = await supabase.from('relawan_anggota').update({ status: 'aktif', diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString() }).in('id', ids)
    if (error) { info('Gagal: ' + error.message); return }
    info(`${ids.length} pendaftar disetujui.`); segarkan()
  }

  async function tambah(e) {
    e.preventDefault()
    const umurM = umurAngka(form.tanggal_lahir)
    const anakM = umurM !== null ? umurM < 18 : form.jenis.startsWith('pmr')
    if (form.jenis.startsWith('pmr') && !form.tanggal_lahir) { info('Tanggal lahir wajib diisi untuk PMR.'); return }
    if (anakM) {
      if (form.wali_nama.trim().length < 3) { info('Pendaftar di bawah 18 tahun: isi nama orang tua / wali.'); return }
      if (form.wali_hp.replace(/[^0-9]/g, '').length < 9) { info('Pendaftar di bawah 18 tahun: isi nomor HP orang tua / wali yang benar.'); return }
      if (!form.wali_setuju) { info('Centang bahwa persetujuan orang tua / wali sudah diterima.'); return }
    }
    setSimpan(true)
    const org = form.organisasi_id || orgBisaTambah[0]?.id
    const { data, error } = await supabase.from('relawan_anggota').insert({
      organisasi_id: org, jenis: form.jenis, status: 'aktif', sumber: 'manual', nama_lengkap: form.nama_lengkap.trim(), no_hp: form.no_hp.replace(/[^0-9+]/g, ''),
      jenis_kelamin: form.jenis_kelamin || null, tanggal_lahir: form.tanggal_lahir || null, asal: form.asal || null, kelas: form.kelas || null, alamat: form.alamat || null,
      kontak_darurat_nama: form.wali_nama.trim() || null, kontak_darurat_hp: form.wali_hp.replace(/[^0-9+]/g, '') || null,
      persetujuan_wali: anakM && form.wali_setuju, setuju_at: new Date().toISOString(),
      diverifikasi_oleh: uid, diverifikasi_at: new Date().toISOString(),
    }).select('id').single()
    setSimpan(false)
    if (error) { info(error.code === '23505' ? 'Relawan dengan nama dan nomor HP yang sama sudah ada.' : 'Gagal menyimpan: ' + error.message); return }
    setModal(false); setForm(BARU); info('Relawan ditambahkan.'); setHalaman(0); segarkan()
  }

  async function unduhExcel() {
    setMengekspor(true)
    try {
      // Ambil semua data yang tersaring bertahap (1000 baris per permintaan)
      const semua = []
      for (let dari = 0; dari < 100000; dari += 1000) {
        const { data, error } = await kueri('*, pmi_organisasi(nama, slug), relawan_pelatihan(nama, pelaksana, jenis, tahun, sertifikat)').range(dari, dari + 999)
        if (error) { info('Gagal mengunduh: ' + error.message); setMengekspor(false); return }
        semua.push(...(data || []))
        if ((data || []).length < 1000) break
      }
      const XLSX = await import('xlsx')
      const aoa = [['PMI', 'Jenis', 'Status', 'Nama', 'Jenis kelamin', 'Tanggal lahir', 'Asal sekolah/instansi', 'Kelas', 'Alamat', 'No HP', 'Email', 'Gol. darah', 'Kontak darurat / orang tua-wali', 'HP darurat / orang tua-wali', 'Persetujuan orang tua/wali', 'Riwayat pelatihan', 'Tanggal daftar', 'Sumber'],
        ...semua.map(r => [r.pmi_organisasi?.nama, labelJenis(r.jenis), STATUS_RELAWAN[r.status]?.label, r.nama_lengkap, r.jenis_kelamin, r.tanggal_lahir, r.asal, r.kelas, r.alamat, r.no_hp, r.email, r.gol_darah, r.kontak_darurat_nama, r.kontak_darurat_hp, r.persetujuan_wali ? 'Ya' : (umurAngka(r.tanggal_lahir) !== null && umurAngka(r.tanggal_lahir) < 18 ? 'Belum tercatat' : '-'), pelatihanTeks(r), new Date(r.created_at).toLocaleString('id-ID'), r.sumber])]
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Relawan')
      if (adaBanyakOrg) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['PMI', 'Total', 'Menunggu', 'Aktif', 'PMR', 'KSR', 'TSR', 'DDS'], ...rekap.map(x => [x.nama, x.total, x.menunggu, x.aktif, x.pmr, x.ksr, x.tsr, x.dds])]), 'Rekap per PMI')
      XLSX.writeFile(wb, `relawan-terdaftar-${new Date().toISOString().slice(0, 10)}.xlsx`)
      info(`${semua.length.toLocaleString('id-ID')} data diunduh.`)
    } catch (e) { info('Gagal membuat berkas Excel: ' + (e.message || e)) }
    setMengekspor(false)
  }

  async function cetak() {
    setMengekspor(true)
    try {
      const semua = []
      for (let dari = 0; dari < 100000; dari += 1000) {
        const { data, error } = await kueri('*, pmi_organisasi(nama, slug), relawan_pelatihan(nama, pelaksana, jenis, tahun, sertifikat)').range(dari, dari + 999)
        if (error) { info('Gagal menyiapkan cetak: ' + error.message); setMengekspor(false); return }
        semua.push(...(data || []))
        if ((data || []).length < 1000) break
      }
      const keteranganSaring = [fOrg && orgs.find(o => o.id === fOrg)?.nama, fJenis && labelJenis(fJenis), fStatus && STATUS_RELAWAN[fStatus]?.label, cari && `cari "${cari}"`].filter(Boolean).join(' · ') || 'Semua PMI, semua jenis dan status'
      const judulPmi = adaBanyakOrg ? (fOrg ? orgs.find(o => o.id === fOrg)?.nama : 'Provinsi Sumatera Barat') : (orgSaya?.nama || 'PMI')
      const baris = semua.map((r, i) => `<tr>
        <td>${i + 1}</td><td>${escHtml(r.nama_lengkap)}</td><td>${escHtml(labelJenis(r.jenis))}</td><td>${escHtml(STATUS_RELAWAN[r.status]?.label || '')}</td>
        <td>${escHtml(adaBanyakOrg ? r.pmi_organisasi?.nama : '')}</td><td>${escHtml(r.asal || '-')}</td><td>${escHtml(r.kelas || '-')}</td><td>${escHtml(r.no_hp || '-')}</td>
        <td>${r.tanggal_lahir ? new Date(r.tanggal_lahir).toLocaleDateString('id-ID') : '-'}</td><td>${escHtml(r.gol_darah || '-')}</td>
        <td>${escHtml(pelatihanTeks(r) || '-')}</td><td>${new Date(r.created_at).toLocaleDateString('id-ID')}</td>
      </tr>`).join('')
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Daftar Relawan PMI</title><style>
        @page{size:A4 landscape;margin:12mm}
        body{font-family:Arial,Helvetica,sans-serif;color:#1B1715;margin:0}
        .kop{display:flex;align-items:center;gap:14px;border-bottom:3px solid #C8102E;padding-bottom:10px;margin-bottom:14px}
        .kop img{width:48px;height:48px}
        .kop h1{font-size:18px;margin:0}
        .kop p{font-size:11.5px;margin:3px 0 0;color:#444}
        table{width:100%;border-collapse:collapse;font-size:10.5px}
        th,td{border:1px solid #ccc;padding:5px 6px;text-align:left;vertical-align:top}
        th{background:#F4E7E9}
        tfoot td{border:none;padding-top:12px;font-size:10.5px;color:#666}
      </style></head><body>
        <div class="kop"><img src="${window.location.origin}/logo-pmi.png" alt="" />
          <div><h1>Daftar Relawan Palang Merah Indonesia — ${escHtml(judulPmi)}</h1>
          <p>${escHtml(keteranganSaring)} · ${semua.length.toLocaleString('id-ID')} data · dicetak ${new Date().toLocaleString('id-ID')}</p></div></div>
        <table><thead><tr><th>No</th><th>Nama</th><th>Jenis</th><th>Status</th>${adaBanyakOrg ? '<th>PMI</th>' : ''}<th>Asal</th><th>Kelas</th><th>No HP</th><th>Tgl lahir</th><th>Gol. darah</th><th>Riwayat pelatihan</th><th>Tgl daftar</th></tr></thead>
        <tbody>${baris}</tbody></table>
      </body></html>`
      const w = window.open('', '_blank')
      if (!w) { info('Pop-up diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.'); setMengekspor(false); return }
      w.document.write(html); w.document.close()
      w.onload = () => { w.focus(); w.print() }
    } catch (e) { info('Gagal menyiapkan cetak: ' + (e.message || e)) }
    setMengekspor(false)
  }

  return (
    <div className="app">
      <Sidebar />
      <div className="main">
        <div className="topbar">
          <div><h1>Anggota &amp; Verifikasi Relawan</h1>
            <p className="desc">{role === 'operator' && orgSaya?.jenis !== 'provinsi' ? `Pendaftar relawan PMI ${orgSaya?.nama || ''}.` : 'Pantau pendaftar relawan dari seluruh PMI kab/kota.'} Pendaftar baru dari kode QR menunggu persetujuan di sini.</p></div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link href="/relawan/pendaftaran" className="btn btn-ghost">Kode QR Pendaftaran</Link>
            {(role === 'admin' || role === 'operator') && <button className="btn btn-primary" onClick={() => { setForm({ ...BARU, organisasi_id: orgBisaTambah[0]?.id || '' }); setModal(true) }}>+ Tambah Manual</button>}
          </div>
        </div>

        {galatMuat && <div className="kosong">{galatMuat}</div>}
        {pesan && <div className="poster-pesan" role="status">{pesan}</div>}

        {!galatMuat && <>
          <div className="angka-grid">
            <div className="angka-kotak" style={{ '--warna': '#1F5E99' }}><div className="angka-nilai">{ringkas.total.toLocaleString('id-ID')}</div><div className="angka-judul">Total pendaftar</div><div className="angka-ket">Semua status</div></div>
            <div className="angka-kotak" style={{ '--warna': '#B7791F' }}><div className="angka-nilai">{ringkas.menunggu.toLocaleString('id-ID')}</div><div className="angka-judul">Menunggu verifikasi</div><div className="angka-ket">Perlu ditinjau pengurus</div></div>
            <div className="angka-kotak" style={{ '--warna': '#2D6A4F' }}><div className="angka-nilai">{ringkas.aktif.toLocaleString('id-ID')}</div><div className="angka-judul">Relawan aktif</div><div className="angka-ket">Sudah disetujui</div></div>
            <div className="angka-kotak" style={{ '--warna': '#6B5B5D' }}><div className="angka-nilai">{ringkas.lain.toLocaleString('id-ID')}</div><div className="angka-judul">Ditolak / nonaktif</div><div className="angka-ket">Tidak dihitung aktif</div></div>
          </div>

          {adaBanyakOrg && rekap.length > 0 && (
            <div className="panel" style={{ marginBottom: 16 }}>
              <div className="panel-head"><h3>Rekap per PMI</h3></div>
              <div className="panel-body" style={{ overflowX: 'auto' }}>
                <table className="rekap-tabel"><thead><tr><th>PMI</th><th>Total</th><th>Menunggu</th><th>Aktif</th><th>PMR</th><th>KSR</th><th>TSR</th><th>DDS</th></tr></thead>
                  <tbody>{rekap.map(x => <tr key={x.id} className={fOrg === x.id ? 'on' : ''} onClick={() => setFOrg(fOrg === x.id ? '' : x.id)} style={{ cursor: 'pointer' }}><td>{x.nama}</td><td><b>{x.total}</b></td><td>{x.menunggu || '-'}</td><td>{x.aktif || '-'}</td><td>{x.pmr || '-'}</td><td>{x.ksr || '-'}</td><td>{x.tsr || '-'}</td><td>{x.dds || '-'}</td></tr>)}</tbody></table>
                <p className="poster-bantu" style={{ margin: '8px 0 0' }}>Klik baris untuk menyaring daftar di bawah menurut PMI tersebut.</p>
              </div>
            </div>
          )}

          {fSekolah && (
            <div className="agt-bar" style={{ background: '#E8F0FE', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>
              <span>Menampilkan pendaftar sekolah: <b>{namaSekolah || '…'}</b></span>
              <span style={{ display: 'flex', gap: 8 }}>
                <a className="btn btn-ghost" href="/relawan/peta">← Kembali ke peta</a>
                <button className="btn btn-ghost" onClick={() => { setFSekolah(''); window.history.replaceState(null, '', '/relawan/anggota') }}>Tampilkan semua</button>
              </span>
            </div>
          )}
          <div className="agt-saring">
            <input className="agt-cari" placeholder="Cari nama, sekolah, atau nomor HP…" value={cari} onChange={e => setCari(e.target.value)} />
            {adaBanyakOrg && <select value={fOrg} onChange={e => setFOrg(e.target.value)}><option value="">Semua PMI</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select>}
            <select value={fJenis} onChange={e => setFJenis(e.target.value)}><option value="">Semua jenis</option>{JENIS_RELAWAN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            <select value={fStatus} onChange={e => setFStatus(e.target.value)}><option value="">Semua status</option>{Object.entries(STATUS_RELAWAN).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          </div>
          <div style={{ display: 'flex', gap: 8, margin: '4px 0 14px' }}>
            {[['sekolah', 'Per Sekolah'], ['nama', 'Daftar Nama']].map(([k, n]) => <button key={k} type="button" aria-pressed={tampil === k} className={'btn ' + (tampil === k ? 'btn-primary' : 'btn-ghost')} style={{ flex: '1 1 0', maxWidth: 220 }} onClick={() => setTampil(k)}>{n}</button>)}
          </div>
          {tampil === 'sekolah' && !fSekolah ? <KelompokAsal org={fOrg} jenis={fJenis} status={fStatus} cari={cari} versi={rows} onUbah={segarkan} bolehKelola={bolehKelola} uid={uid} namaPmi={adaBanyakOrg && !fOrg ? orgs : null} /> : <>
          <div className="agt-bar">
            <span>{total.toLocaleString('id-ID')} data{total > 0 ? ` · menampilkan ${dariNo.toLocaleString('id-ID')}–${sampaiNo.toLocaleString('id-ID')}` : ''}</span>
            <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {menungguBisa.length > 0 && <button className="btn btn-primary" onClick={setujuiSemua}>Setujui {menungguBisa.length} yang menunggu</button>}
              <button className="btn btn-ghost" onClick={unduhExcel} disabled={!total || mengekspor}>{mengekspor ? 'Menyiapkan…' : 'Unduh Excel'}</button>
              <button className="btn btn-ghost" onClick={cetak} disabled={!total || mengekspor}>{mengekspor ? 'Menyiapkan…' : 'Cetak'}</button>
            </span>
          </div>

          {muat && rows.length === 0 ? <div className="kosong">Memuat…</div> : tersaring.length === 0 ? <div className="kosong">{ringkas.total === 0 ? 'Belum ada pendaftar. Bagikan kode QR dari menu Pendaftaran QR agar calon relawan bisa mendaftar.' : 'Tidak ada data yang cocok dengan penyaringan.'}</div> : (
            <div className="agt-daftar">
              {tersaring.map(r => { const st = STATUS_RELAWAN[r.status] || STATUS_RELAWAN.menunggu, kelola = bolehKelola(r), terbuka = buka === r.id; return (
                <div key={r.id} className="agt-kartu">
                  <div className="agt-atas" onClick={() => setBuka(terbuka ? null : r.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setBuka(terbuka ? null : r.id)}>
                    <div style={{ minWidth: 0 }}>
                      <div className="agt-nama">{r.nama_lengkap}</div>
                      <div className="agt-sub">{[r.asal, r.kelas, umur(r.tanggal_lahir)].filter(Boolean).join(' · ') || '-'}{adaBanyakOrg ? ` · PMI ${r.pmi_organisasi?.nama || ''}` : ''}</div>
                      <div className="agt-sub">Mendaftar: {waktuWib(r.created_at)}</div>
                    </div>
                    <div className="agt-chips"><span className="agt-chip" style={{ background: '#FDECEE', color: '#C8102E' }}>{labelJenis(r.jenis)}</span><span className="agt-chip" style={{ background: st.bg, color: st.warna }}>{st.label}</span></div>
                  </div>
                  {terbuka && (
                    <div className="agt-rinci">
                      <div><b>HP/WA:</b> <a href={waLink(r.no_hp)} target="_blank" rel="noreferrer">{r.no_hp}</a></div>
                      {r.email && <div><b>Email:</b> {r.email}</div>}
                      {r.alamat && <div><b>Alamat:</b> {r.alamat}</div>}
                      <div><b>Jenis kelamin:</b> {r.jenis_kelamin === 'L' ? 'Laki-laki' : r.jenis_kelamin === 'P' ? 'Perempuan' : '-'} · <b>Gol. darah:</b> {r.gol_darah || '-'}</div>
                      {(r.kontak_darurat_nama || r.kontak_darurat_hp) && <div><b>{umur(r.tanggal_lahir) && umurAngka(r.tanggal_lahir) < 18 ? 'Orang tua / wali' : 'Kontak darurat'}:</b> {r.kontak_darurat_nama} {r.kontak_darurat_hp}</div>}
                      {umurAngka(r.tanggal_lahir) !== null && umurAngka(r.tanggal_lahir) < 18 && <div><b>Persetujuan orang tua / wali:</b> {r.persetujuan_wali ? <span style={{ color: '#2D6A4F' }}>Sudah dinyatakan{r.setuju_at ? ' (' + new Date(r.setuju_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) + ')' : ''}</span> : <span style={{ color: '#B3261E' }}>Belum tercatat, hubungi wali sebelum menyetujui</span>}</div>}
                      {(r.relawan_pelatihan || []).length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          <b>Riwayat pelatihan:</b>
                          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                            {r.relawan_pelatihan.map((p, i) => (
                              <li key={i}>{p.nama}{p.jenis ? ` (${p.jenis})` : ''}{p.pelaksana ? ` · ${p.pelaksana}` : ''}{p.tahun ? ` · ${p.tahun}` : ''} · {p.sertifikat ? <span style={{ color: '#2D6A4F' }}>ada sertifikat</span> : <span style={{ color: 'var(--ink-soft)' }}>tanpa sertifikat</span>}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="agt-sub">Daftar {new Date(r.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {r.sumber === 'qr' ? 'lewat QR' : 'input manual'}</div>
                      {kelola ? (
                        <div className="agt-aksi">
                          {r.status !== 'aktif' && <button className="btn btn-primary" onClick={() => ubahStatus(r, 'aktif')}>Setujui</button>}
                          {r.status === 'menunggu' && <button className="btn btn-ghost" onClick={() => ubahStatus(r, 'ditolak')}>Tolak</button>}
                          {r.status === 'aktif' && <button className="btn btn-ghost" onClick={() => ubahStatus(r, 'nonaktif')}>Nonaktifkan</button>}
                          <button className="btn btn-ghost" style={{ color: '#B3261E' }} onClick={() => hapus(r)}>Hapus</button>
                          <UbahAnggota r={r} onSelesai={segarkan} />
                        </div>
                      ) : <div className="agt-sub">Hanya dapat dilihat (data milik PMI lain).</div>}
                    </div>
                  )}
                </div>) })}
            </div>
          )}

          {total > UKURAN && (
            <div className="agt-bar" style={{ marginTop: 12 }}>
              <span>Halaman {(halaman + 1).toLocaleString('id-ID')} dari {jumlahHalaman.toLocaleString('id-ID')}</span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => { setHalaman(h => Math.max(0, h - 1)); window.scrollTo?.(0, 0) }} disabled={halaman === 0 || muat}>← Sebelumnya</button>
                <button className="btn btn-ghost" onClick={() => { setHalaman(h => Math.min(jumlahHalaman - 1, h + 1)); window.scrollTo?.(0, 0) }} disabled={halaman >= jumlahHalaman - 1 || muat}>Berikutnya →</button>
              </span>
            </div>
          )}
          </>}
        </>}
      </div>

      {modal && (
        <div className="modal-ov" onClick={e => { if (e.target === e.currentTarget) setModal(false) }}>
          <form className="modal-kotak" onSubmit={tambah} style={{ maxWidth: 540 }}>
            <div className="modal-kepala"><h3 style={{ margin: 0 }}>Tambah Relawan Manual</h3><button type="button" onClick={() => setModal(false)} className="modal-x" aria-label="Tutup">&times;</button></div>
            <div className="modal-isi">
              <div className="pf-grid">
                {orgBisaTambah.length > 1 && <label className="pf-lebar">PMI<select value={form.organisasi_id} onChange={e => setForm({ ...form, organisasi_id: e.target.value })}>{orgBisaTambah.map(o => <option key={o.id} value={o.id}>{o.nama}</option>)}</select></label>}
                <label>Jenis<select value={form.jenis} onChange={e => setForm({ ...form, jenis: e.target.value })}>{JENIS_RELAWAN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
                <label>Jenis kelamin<select value={form.jenis_kelamin} onChange={e => setForm({ ...form, jenis_kelamin: e.target.value })}><option value="">-</option><option value="L">Laki-laki</option><option value="P">Perempuan</option></select></label>
                <label className="pf-lebar">Nama lengkap *<input required minLength={3} value={form.nama_lengkap} onChange={e => setForm({ ...form, nama_lengkap: e.target.value })} /></label>
                <label>No. HP/WA *<input required type="tel" value={form.no_hp} onChange={e => setForm({ ...form, no_hp: e.target.value })} /></label>
                <label>Tanggal lahir {form.jenis.startsWith('pmr') ? '*' : ''}<input type="date" value={form.tanggal_lahir} onChange={e => setForm({ ...form, tanggal_lahir: e.target.value })} /></label>
                <label>Asal sekolah/instansi<input required value={form.asal} onChange={e => setForm({ ...form, asal: e.target.value })} /></label>
                <label>Kelas<input value={form.kelas} onChange={e => setForm({ ...form, kelas: e.target.value })} /></label>
                <label className="pf-lebar">Alamat<input value={form.alamat} onChange={e => setForm({ ...form, alamat: e.target.value })} /></label>
                <label>Nama orang tua / wali <em>(wajib bila di bawah 18 th)</em><input value={form.wali_nama} onChange={e => setForm({ ...form, wali_nama: e.target.value })} /></label>
                <label>HP orang tua / wali<input type="tel" value={form.wali_hp} onChange={e => setForm({ ...form, wali_hp: e.target.value })} /></label>
                <label className="pf-lebar" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}><input type="checkbox" checked={form.wali_setuju} onChange={e => setForm({ ...form, wali_setuju: e.target.checked })} style={{ width: 'auto', marginTop: 3 }} /><span>Persetujuan orang tua / wali sudah diterima (wajib bila di bawah 18 tahun)</span></label>
              </div>
            </div>
            <div className="modal-kaki"><button type="button" className="btn btn-ghost" onClick={() => setModal(false)}>Batal</button><button type="submit" className="btn btn-primary" disabled={simpan}>{simpan ? 'Menyimpan…' : 'Simpan'}</button></div>
          </form>
        </div>
      )}
    </div>
  )
}
