/* Tentang data dan metode: katalog metadata semua dataset, metode analisis,
   keterbatasan, atribusi peta dasar. Kolom yang tidak diketahui ditulis
   "Belum dicantumkan" (isi di src/config/layerMeta.js), tidak dikarang. */
import { useEffect, useState } from "react";
import {
  CATEGORIES,
  categoryOf,
  crsLabel,
  metaOf,
} from "../lib/layerCatalog.js";
import { formatBytes, GEOMETRY_LABEL } from "../lib/spatialData.js";
import { CORE_META } from "../config/layerMeta.js";
import { APP_TITLE, BASEMAPS } from "../config/appConfig.js";
import "./quicklook.css";

const nf = (n) => n.toLocaleString("id-ID");
const Missing = ({ v }) =>
  v ? <>{v}</> : <span className="missing">Belum dicantumkan</span>;

export default function AboutData({ spatial, onClose }) {
  const [tab, setTab] = useState("data");
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Tentang data dan metode"
    >
      <div className="modal qk-modal ab-modal">
        <div className="modal-head">
          <div>
            <h3>Tentang {APP_TITLE}: data dan metode</h3>
            <div className="qk-sub">
              Apa yang ditampilkan, dari mana asalnya, bagaimana angka dihitung,
              dan batas tafsirnya.
            </div>
          </div>
          <button type="button" onClick={onClose}>
            Tutup
          </button>
        </div>
        <div className="ix-tabs ab-tabs" role="tablist">
          {[
            ["data", "Katalog data"],
            ["metode", "Metode analisis"],
            ["pakai", "Cara memakai"],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={tab === k ? "on" : ""}
              onClick={() => setTab(k)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="qk-body ab-body">
          {tab === "data" && (
            <>
              <section className="qk-section">
                <h4>Data inti</h4>
                <div className="ab-table-wrap">
                  <table className="ab-table">
                    <thead>
                      <tr>
                        <th scope="col">Dataset</th>
                        <th scope="col">Berkas</th>
                        <th scope="col">Keterbatasan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(CORE_META).map(([k, m]) => (
                        <tr key={k}>
                          <td>{m.label}</td>
                          <td>
                            <code>{m.file}</code>
                          </td>
                          <td>
                            <Missing v={m.limitations} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {CATEGORIES.map((c) => {
                const layers = spatial.layers.filter(
                  (l) => categoryOf(l) === c.key,
                );
                if (!layers.length) return null;
                return (
                  <section key={c.key} className="qk-section">
                    <h4>{c.label}</h4>
                    <div className="ab-table-wrap">
                      <table className="ab-table">
                        <thead>
                          <tr>
                            <th scope="col">Dataset</th>
                            <th scope="col">Geometri</th>
                            <th scope="col">CRS</th>
                            <th scope="col">Objek</th>
                            <th scope="col">Ukuran</th>
                            <th scope="col">Sumber</th>
                            <th scope="col">Tahun</th>
                            <th scope="col">Keterbatasan</th>
                          </tr>
                        </thead>
                        <tbody>
                          {layers.map((l) => {
                            const st = spatial.states[l.id];
                            const m = metaOf(l);
                            return (
                              <tr key={l.id}>
                                <td>
                                  {l.label}
                                  <small>
                                    {l.name}
                                    {l.kind === "shapefile" ? ".shp" : ""}
                                  </small>
                                </td>
                                <td>{GEOMETRY_LABEL[l.geometry] ?? "-"}</td>
                                <td>{crsLabel(l, st?.data)}</td>
                                <td>
                                  {st?.status === "ready" ? (
                                    nf(st.data.count)
                                  ) : (
                                    <span className="missing">
                                      belum dimuat
                                    </span>
                                  )}
                                </td>
                                <td>{formatBytes(l.size)}</td>
                                <td>
                                  <Missing v={m.source} />
                                </td>
                                <td>
                                  <Missing v={m.year} />
                                </td>
                                <td>
                                  <Missing v={m.limitations} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
              <p className="qk-note">
                Sumber, tahun, dan keterbatasan diisi di{" "}
                <code>src/config/layerMeta.js</code> (atau kolom yang sama di
                manifest). Jumlah objek terisi setelah layer dimuat.
              </p>
            </>
          )}

          {tab === "metode" && (
            <section className="qk-section ab-prose">
              <h4>Sistem koordinat</h4>
              <p>
                Semua layer direproyeksi ke WGS 84 (EPSG:4326) di Web Worker
                sebelum ditampilkan. Layer dengan berkas .prj UTM (mis. zona
                51S) dikonversi memakai proj4; layer tanpa .prj yang
                koordinatnya jelas bukan derajat diasumsikan UTM 51S dan
                ditandai di metadata. Peta ditampilkan dalam Web Mercator,
                tetapi semua jarak dan luas dihitung pada bola, bukan pada
                bidang Mercator.
              </p>
              <h4>Jarak</h4>
              <p>
                Jarak antar titik memakai rumus haversine (R = 6.371.008,8 m).
                Jarak dari titik ke garis/poligon memakai proyeksi lokal
                equirectangular yang berpusat di titik asal (galat di bawah 0,5
                % hingga ~200 km). Jarak antar dua geometri adalah jarak minimum
                simpul ke ruas; geometri di atas 400 simpul ditipiskan dan
                hasilnya ditandai perkiraan.
              </p>
              <h4>Luas</h4>
              <p>
                Luas poligon memakai rumus luas cincin pada bola (Chamberlain
                dan Duquette, 2007), lubang dikurangkan, MultiPolygon
                dijumlahkan. Luas irisan dua poligon diperkirakan dengan
                sampling grid hingga 140 x 140 di area irisan (lebih kasar,
                minimal 40 x 40, untuk geometri yang sangat rumit agar peramban
                tidak membeku).
              </p>
              <h4>Wilayah administrasi objek</h4>
              <p>
                Ditentukan dari kolom atribut (WADMKD, WADMKC, WADMKK) bila ada.
                Bila tidak, titik representatif objek (titik interior untuk
                poligon, titik tengah untuk garis) diuji point-in-polygon
                terhadap batas wilayah yang sedang dimuat.
              </p>
              <h4>Wawasan otomatis</h4>
              <p>
                Setiap kalimat wawasan berasal dari hitungan frekuensi, jumlah,
                nilai ekstrem, atau irisan geometri pada data yang dimuat dan
                filter yang aktif. Kategori disebut dominan bila mencakup
                minimal 40 % objek. Bila objek kurang dari 3, aplikasi
                menyatakan bukti tidak cukup.
              </p>
              <h4>Analisis pendidikan</h4>
              <p>
                Dialog Analisis pendidikan memakai indeks Simple Additive
                Weighting (beban rasio murid per guru, skala jumlah murid,
                ketiadaan SLTA), Moran's I dengan bobot jarak terbalik dan 999
                permutasi, serta koefisien Gini. Bobot indeks bisa diubah di
                dialog tersebut.
              </p>
              <h4>Yang tidak dilakukan aplikasi</h4>
              <p>
                Aplikasi tidak memperkirakan cadangan atau potensi migas, risiko
                lingkungan, dampak sosial, konflik perikanan, aksesibilitas
                pendidikan, atau dominasi bahasa. Kedekatan dan irisan spasial
                hanya menunjukkan hubungan ruang, bukan sebab-akibat.
              </p>
            </section>
          )}

          {tab === "pakai" && (
            <section className="qk-section ab-prose">
              <h4>Tiga tingkat</h4>
              <p>
                <b>Ringkasan.</b> Tombol Ringkasan di header memberi angka
                kunci, peta ringkas, dan pengamatan penting dalam beberapa
                detik.
              </p>
              <p>
                <b>Jelajahi.</b> Nyalakan layer per tema di tab Layer. Klik
                objek untuk popup ringkas, lalu "Lihat detail" untuk panel
                lengkap. Klik batang grafik kategori untuk menyaring peta; tabel
                atribut ikut tersaring.
              </p>
              <p>
                <b>Analisis.</b> Tab Analisis berisi buffer, objek terdekat,
                hitung per wilayah, tumpang-tindih, serta ukur jarak dan luas.
                Hasil dijelaskan sebagai Observasi, Perhitungan, dan
                Interpretasi.
              </p>
              <h4>Berbagi dan presentasi</h4>
              <p>
                Tombol Bagikan menyalin tautan yang menyimpan posisi peta, peta
                dasar, layer yang tampil, dan objek terpilih. Mode presentasi
                menyembunyikan panel dan menambahkan judul, panah utara,
                legenda, skala, serta sumber; tombol Cetak mencetak tampilan
                itu.
              </p>
              <h4>Peta dasar</h4>
              <ul className="ab-list">
                {Object.values(BASEMAPS).map((b) => (
                  <li key={b.label}>
                    <b>{b.label}.</b> {b.hint}. Atribusi:{" "}
                    {b.attribution.replace(/&copy;/g, "©")}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
