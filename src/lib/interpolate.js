// Menghitung jarak permukaan antara dua sumur //
export function surfaceDistance(a, b) {
  const dLat = (a.lat - b.lat) * 111320;
  const dLng = (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLng * dLng);
}

// Menyusun daftar nama formasi gabungan dari dua sumur, terurut sesuai kemunculan pertama //
export function unionFormations(wellA, wellB) {
  const seen = new Set();
  const order = [];
  [...wellA.tops, ...wellB.tops].forEach(([name]) => {
    if (!seen.has(name)) {
      seen.add(name);
      order.push(name);
    }
  });
  return order;
}

// Interpolasi linear sederhana: mengembalikan kedalaman top formasi padatitik fraksi t (0 = well A, 1 = well B) di sepanjang garis potong //
export function interpolateTops(wellA, wellB, formationNames) {
  const topsA = Object.fromEntries(wellA.tops);
  const topsB = Object.fromEntries(wellB.tops);
  return formationNames.map((name) => ({
    name,
    depthA: topsA[name] ?? null,
    depthB: topsB[name] ?? null,
  }));
}
