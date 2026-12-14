import { useState } from 'react';
import { fmt, J, JC } from '../lib/educationCharts.js';
import './educationLegend.css';

/* ==========================================================================
   Legenda Pendidikan: bagian paling atas legenda kiri (ditanam lewat portal oleh EducationOnMap).
   Urutan: A Judul + saklar | B Pilihan metrik/jenjang | C Kelas warna | D Tertinggi/terendah |
           E Lingkaran + komposisi | F Ringkasan.   Murni tampilan, tanpa state data.
   ========================================================================== */
const STORE = 'strata:edu-legend-open';
const read = () => { try { return localStorage.getItem(STORE) !== '0'; } catch { return true; } };
const write = (v) => { try { localStorage.setItem(STORE, v ? '1' : '0'); } catch { /* penyimpanan diblokir */ } };

function Segmented({ label, items, value, onChange, dots }) {
  return (
    <div className="el-seg" role="group" aria-label={label}>
      {items.map(([key, text], i) => (
        <button key={key} type="button" className={value === key ? 'on' : ''} aria-pressed={value === key} onClick={() => onChange(key)}>
          {dots && <i style={{ background: dots[i] }} />}{text}
        </button>
      ))}
    </div>
  );
}

export default function EducationLegend({
  title, hint, metrics, levels, metric, lv, onMetric, onLevel,
  classes, pinned, onHover, onPin, focusNames, extremes, onPick,
  tint, onTint, glyphs, onGlyphs, sizeKey, composition, totals, noData
}) {
  const [open, setOpen] = useState(read);
  const toggle = () => setOpen((o) => { write(!o); return !o; });
  const maxCount = Math.max(1, ...classes.map((c) => c.count));

  return (
    <section className="el" aria-label="Legenda pendidikan">
      {/* A. Judul dan saklar */}
      <header className="el-head">
        <div><strong>Pendidikan Namori</strong><span>{title}</span></div>
        <div className="el-tools">
          <button type="button" className={`el-pill${tint ? ' on' : ''}`} aria-pressed={tint} onClick={() => onTint(!tint)} title="Warnai poligon">Poligon</button>
          <button type="button" className={`el-pill${glyphs ? ' on' : ''}`} aria-pressed={glyphs} onClick={() => onGlyphs(!glyphs)} title="Tampilkan lingkaran">Lingkaran</button>
          <button type="button" className="el-fold" onClick={toggle} aria-expanded={open} aria-label={open ? 'Ciutkan' : 'Buka'}><i className={open ? 'down' : 'up'} /></button>
        </div>
      </header>

      {open && (
        <>
          {/* B. Pilihan */}
          <Segmented label="Metrik" items={metrics} value={metric} onChange={onMetric} />
          <Segmented label="Jenjang" items={levels.map((n, l) => [l, n])} value={lv} onChange={onLevel} dots={JC} />

          {/* C. Kelas warna */}
          {tint ? (
            <ul className="el-classes" onMouseLeave={() => onHover(null)}>
              {classes.map((c) => (
                <li key={c.color + c.label}>
                  <button type="button" className={pinned === c.color ? 'on' : ''} aria-pressed={pinned === c.color}
                    onMouseEnter={() => onHover(c.color)} onFocus={() => onHover(c.color)} onBlur={() => onHover(null)} onClick={() => onPin(c.color)}>
                    <i style={{ background: c.color }} />
                    <span>{c.label}</span>
                    <u><b style={{ width: `${(c.count / maxCount) * 100}%`, background: c.color }} /></u>
                    <em>{c.count}</em>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="el-cap">Warna poligon dimatikan.</p>}
          <p className="el-cap">{hint}. Angka = jumlah kecamatan; arahkan atau klik kelas untuk menyorot.</p>
          {focusNames && <p className="el-focus"><b>{focusNames.length}</b> {focusNames.join(', ')}</p>}

          {/* D. Tertinggi dan terendah */}
          {extremes.high.length > 0 && (
            <div className="el-ext">
              <h5>Tertinggi</h5>
              <div>{extremes.high.map((e) => <button key={e.id} type="button" onClick={() => onPick(e.id)}>{e.name}<b>{e.val}</b></button>)}</div>
              {extremes.low.length > 0 && <><h5>Terendah</h5><div>{extremes.low.map((e) => <button key={e.id} type="button" onClick={() => onPick(e.id)}>{e.name}<b>{e.val}</b></button>)}</div></>}
            </div>
          )}

          {/* E. Lingkaran dan komposisi */}
          <div className="el-circ">
            <h5>Lingkaran kecamatan</h5>
            <div className="el-size">
              {sizeKey.map((s) => <div key={s.label}><span style={{ width: s.size / 2.6, height: s.size / 2.6 }} /><small>{s.label}</small></div>)}
              <p>murid</p>
            </div>
            <div className="el-stack" role="img" aria-label="Komposisi murid menurut jenjang">
              {composition.map((c, j) => <span key={c.name} style={{ flexGrow: c.stu || 0.001, background: JC[j] }} title={`${c.name}: ${fmt(c.stu)} murid`} />)}
            </div>
            <ul className="el-comp">{composition.map((c, j) => <li key={c.name}><i style={{ background: JC[j] }} />{J[j]} {c.share}%</li>)}</ul>
          </div>

          {/* F. Ringkasan */}
          <dl className="el-sum">
            <div><dt>Kec.</dt><dd>{totals.kec}</dd></div>
            <div><dt>Sekolah</dt><dd>{fmt(totals.sch)}</dd></div>
            <div><dt>Guru</dt><dd>{fmt(totals.tea)}</dd></div>
            <div><dt>Murid</dt><dd>{fmt(totals.stu)}</dd></div>
          </dl>
          {noData.length > 0 && <p className="el-nodata"><span />Tanpa data: {noData.join(', ')}</p>}
        </>
      )}
    </section>
  );
}