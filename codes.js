// فهم كود الصنف: عائلة + مقاس (3 أرقام) + لون، ولون تاني لو مكس. مثال: "AVS     300 B -G"
(function () {
  const FAM = {
    AVS: ['#f8cbe6', '#000'], CHUSR: ['#00f5b8', '#000'], DIVUS: ['#ffcdd2', '#7f0000'],
    P2S: ['#757575', '#000'], P3S: ['#ffc107', '#000'], WVSS: ['#039be5', '#000'], CIVUS: ['#ffcdd2', '#7f0000'],
  };
  const COLOR = {
    B: ['#000000', '#fff'], BG: ['#d7ccc8', '#000'], BR: ['#5d4037', '#fff'], FG: ['#1b5e20', '#fff'], G: ['#0a8f28', '#fff'],
    GR: ['#616161', '#fff'], L: ['#0040ff', '#fff'], LG: ['#64dd17', '#000'], O: ['#ff6d00', '#000'], P: ['#ff80ab', '#000'],
    R: ['#d50000', '#fff'], SB: ['#4fc3f7', '#000'], V: ['#7b1fa2', '#fff'], W: ['#ffffff', '#000'], Y: ['#ffeb3b', '#000'],
  };
  const UNKNOWN = ['#9e9e9e', '#000'];
  const RE = new RegExp('^(' + Object.keys(FAM).join('|') + ')(.*)$');

  // بيرجّع null لو العائلة مش معروفة. لو باقي الكود مش مفهوم بيرجّع العائلة بس.
  function parse(code) {
    const m = RE.exec(String(code ?? '').replace(/\s+/g, '').toUpperCase());
    if (!m) return null;
    const r = /^(\d{3})([A-Z]+)(?:-([A-Z]+))?$/.exec(m[2]);
    return { fam: m[1], size: r ? r[1] : '', c1: r ? r[2] : '', c2: r?.[3] || '' };
  }
  const fam = f => FAM[f] || UNKNOWN;
  const color = c => COLOR[c] || UNKNOWN;
  // لون واحد، أو نصين لو مكس
  const paint = (c1, c2) => c2 ? `linear-gradient(90deg,${color(c1)[0]} 50%,${color(c2)[0]} 50%)` : color(c1)[0];

  // علامة صغيرة: شريط بلون العائلة وجنبه لون السلك
  function swatch(code) {
    const p = parse(code);
    if (!p || !p.c1) return '';
    return `<i class="sw" dir="ltr" aria-hidden="true"><i style="background:${fam(p.fam)[0]}"></i><i style="background:${paint(p.c1, p.c2)}"></i></i>`;
  }

  window.Codes = { families: Object.keys(FAM), parse, fam, color, paint, swatch };
})();
