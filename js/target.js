// ════════════════════════════════════════════════════════════
//  TARGET STREAK TERCAPAI
//  Muncul sesudah layar streak (streak.js), hanya di hari targetnya tercapai.
//  Isinya: bintang pencapaian, garis yang memanjang ke target berikutnya, dan gambar untuk dibagikan.
// ════════════════════════════════════════════════════════════
let _targetReached = 0; // target yang layarnya belum ditampilkan

// Makin jauh targetnya, makin banyak ukirannya. Warnanya ditulis di SVG karena juga dipakai untuk gambar yang dibagikan.
function targetStar(n) {
  const level = STREAK_TARGETS.indexOf(n);
  const star = (scale, turn, attr) => `<g transform="rotate(${turn} 12 12) translate(${12 - 12 * scale} ${12 - 12 * scale}) scale(${scale})"><polygon points="${STAR_POINTS}" pathLength="100" ${attr}/></g>`;
  const ring = (count, r, turn, draw) => Array.from({ length: count }, (_, i) => `<g transform="rotate(${360 / count * (i + turn)} 12 12) translate(12 ${12 - r})">${draw}</g>`).join('');
  const line = 'class="carve" fill="none" stroke="#E9BC5A" stroke-width=".34" stroke-linejoin="round"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 30 30">${
    level > 2 ? `<g class="big-star back">${star(1.02, 22.5, 'fill="#B87A12"')}</g>` : ''}<g class="big-star">${star(1, 0, 'fill="#06281B"')}${level > 0 ? star(.86, 0, line) : ''}${level > 1 ? star(.75, 22.5, line) : ''}<circle cx="12" cy="12" r="5.7" fill="#0C4A31" stroke="#E9BC5A" stroke-width=".3"/></g>${
    level > 3 ? `<g class="spark">${ring(8, 7.8, 0, '<circle r=".45" fill="#FFD978"/>')}</g>` : ''}${
    level > 4 ? `<g class="spark">${ring(16, 13.4, .5, `<g transform="scale(.075) translate(-12 -12)"><polygon points="${STAR_POINTS}" fill="#fff"/></g>`)}</g>` : ''}</svg>`;
}

// Garis target: terisi sampai target sekarang, lalu memanjang ke target berikutnya
function targetRoad(n) {
  const next = nextTarget(n);
  const star = (t, cls = '', i = 0) => `<span class="road-star ${cls}" style="--i:${i}" aria-hidden="true">${STAR_SVG}<b>${t}</b></span>`;
  if (!next) return `<div class="road all">${STREAK_TARGETS.map((t, i) => star(t, '', i)).join('')}<p>Semua target tercapai</p></div>`;
  return `<div class="road" style="--p:${(n / next * 100).toFixed(1)}%"><div class="road-line"><u class="road-more"></u><u class="road-done"></u>${star(n, 'now')}${star(next, 'next')}</div><p>Lanjut ke ${next} hari, ${next - n} hari lagi</p></div>`;
}

function openTargetDone() {
  const n = _targetReached, el = document.getElementById('target-done'), before = document.getElementById('streak-done');
  _targetReached = 0;
  const confetti = Array.from({ length: 30 }, (_, i) =>
    `<i class="confetti" aria-hidden="true" style="left:${(i * 37) % 100}%;background:${['#0C4A31', '#fff', '#2D9E6B', '#D98A2B'][i % 4]};--r:${(i % 2 ? 1 : -1) * (300 + i * 20)}deg;animation-delay:${.8 + (i % 9) * .13}s"></i>`).join('');
  el.innerHTML = `<div class="target-in">${confetti}<div class="target-body"><div class="target-art" aria-hidden="true"><div class="target-rays"></div>${targetStar(n)}<b class="digits-${String(n).length}">${n}</b></div>
    <h2 class="rise-3" role="status"><small>MasyaAllah</small>Target ${n} hari tercapai</h2>${targetRoad(n)}</div>
    <div class="done-actions rise-4"><button class="btn-primary" onclick="closeStreakScreens()">Lanjut</button><button class="btn-secondary" onclick="openTargetShare(${n})">${strokeIcon('M12 15V4M8 7.5l4-4 4 4M5 12v7h14v-7', 20)}Bagikan</button></div></div>`;
  // Layar streaknya tetap terlihat di belakang selama layar ini terbuka dari arah lentera
  const behind = before.classList.contains('open');
  openStreakScreen(el);
  if (behind) {
    before.classList.add('leaving');
    before.inert = true;
    setTimeout(() => { before.classList.remove('leaving'); before.inert = false; }, 1000);
  }
  el.scrollTop = 0;
  playFinishSound(true);
  el.querySelector('.btn-primary').focus({ preventScroll: true });
}

// ── Bagikan ──
async function targetImage(n) {
  const size = 1080, canvas = document.createElement('canvas'), c = canvas.getContext('2d'), mid = size / 2, y = 450;
  canvas.width = canvas.height = size;
  const star = new Image(840, 840);
  star.src = 'data:image/svg+xml,' + encodeURIComponent(targetStar(n).replace('<svg ', '<svg width="840" height="840" '));
  await Promise.all([star.decode(), document.fonts.load('800 100px "Plus Jakarta Sans"')]);
  c.fillStyle = '#FFD15C';
  c.fillRect(0, 0, size, size);
  const light = c.createRadialGradient(mid, y, 100, mid, y, 800);
  light.addColorStop(0, 'rgba(255,245,210,.6)');
  light.addColorStop(1, 'rgba(255,245,210,0)');
  c.fillStyle = light;
  for (let i = 0; i < 16; i++) {
    c.beginPath();
    c.moveTo(mid, y);
    c.arc(mid, y, 900, i * Math.PI / 8, (i + .5) * Math.PI / 8);
    c.fill();
  }
  c.drawImage(star, mid - 420, y - 420, 840, 840);
  const text = (words, at, font, color) => { c.font = `${font}px "Plus Jakarta Sans", sans-serif`; c.fillStyle = color; c.fillText(words, mid, at); };
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  text(n, y + 8, `800 ${n > 99 ? 136 : 180}`, '#FFD978');
  text(`Target ${n} hari tercapai`, 902, '800 72', '#06281B');
  text('SmartMurojaah', 990, '700 40', '#4A3200');
  return new Promise((done, fail) => canvas.toBlob(blob => blob ? done(blob) : fail(new Error('gambar kosong')), 'image/png'));
}
async function openTargetShare(n) {
  const text = `Alhamdulillah, ${n} hari berturut-turut murojaah di SmartMurojaah. Yuk, jaga hafalan bareng: https://smartmurojaahquran.vercel.app`;
  // Gambarnya disiapkan dulu: membagikan harus langsung saat tombolnya ditekan
  const blob = await targetImage(n).catch(() => null);
  if (_sheet || !document.getElementById('target-done').classList.contains('open')) return; // ditekan dua kali, atau layarnya sudah ditutup
  const file = blob && new File([blob], `target-${n}-hari.png`, { type: 'image/png' }), url = blob ? URL.createObjectURL(blob) : '';
  let canSend = false;
  try { canSend = !!file && !!navigator.canShare?.({ files: [file] }); } catch (e) {}
  const wa = `<a class="btn-${canSend ? 'secondary' : 'primary'}" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Kirim lewat WhatsApp</a>`;
  openPickSheet({
    title: 'Bagikan',
    body: url ? `<div class="target-share"><img src="${url}" alt="Bintang target ${n} hari"></div>` : '',
    footer: (canSend ? '<button class="btn-primary" data-send>Bagikan gambar</button>' : '') + wa,
    onClick: async d => {
      if (!('send' in d)) return;
      try { await navigator.share({ files: [file], text }); }
      catch (e) { if (e.name !== 'AbortError') showToast('Gambarnya belum bisa dibagikan. Coba lewat WhatsApp.'); }
    },
    onClose: () => URL.revokeObjectURL(url),
  });
}
