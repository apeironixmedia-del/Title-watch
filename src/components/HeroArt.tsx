/** Before/after illustration of a plot seen from above: bush on the left, cleared, sand-filled and fenced on the right. */
export function HeroArt() {
  const trees = [
    [30, 40, 16], [70, 28, 12], [120, 52, 18], [40, 110, 14], [95, 120, 20], [150, 95, 13], [190, 40, 15], [230, 70, 18],
    [255, 140, 14], [60, 200, 18], [130, 190, 15], [210, 210, 19], [250, 250, 13], [30, 280, 16], [100, 270, 14], [170, 290, 17],
    [230, 320, 15], [70, 340, 13], [140, 350, 18], [200, 370, 12],
  ];
  const panel = (after: boolean) => (
    <g>
      <rect width="290" height="400" fill="#24412b" />
      <path d="M0 300 Q60 290 120 310 T290 300 V400 H0Z" fill="#2c4d31" />
      {/* road */}
      <path d="M-5 70 L295 95" stroke="#cdb48a" strokeWidth="14" />
      {/* neighbours */}
      <rect x="18" y="104" width="56" height="44" fill="#9a8f80" transform="rotate(5 46 126)" />
      <rect x="22" y="109" width="46" height="34" fill="#b9472a" transform="rotate(5 46 126)" />
      <rect x="214" y="110" width="58" height="46" fill="#9a8f80" transform="rotate(5 243 133)" />
      <rect x="219" y="116" width="48" height="34" fill="#5e6f7a" transform="rotate(5 243 133)" />
      {trees.map(([x, y, r], i) => {
        const inside = x > 80 && x < 210 && y > 150 && y < 330;
        if (after && inside) return null;
        return <circle key={i} cx={x} cy={y} r={r} fill={i % 3 ? "#3e6b3f" : "#335c36"} />;
      })}
      {after && (
        <>
          <path d="M86 162 L206 172 L198 326 L80 318Z" fill="#d9c49a" />
          <path d="M86 162 L206 172 L198 326 L80 318Z" fill="none" stroke="#e9e3d6" strokeWidth="3" />
          {[0, 1, 2, 3].map((i) => <rect key={i} x={110 + i * 18} y={230} width="12" height="8" fill="#8d8a84" />)}
          {[0, 1, 2].map((i) => <rect key={i} x={118 + i * 18} y={246} width="12" height="8" fill="#8d8a84" />)}
          <path d="M140 172 L148 104" stroke="#d9c49a" strokeWidth="6" />
        </>
      )}
      <path d="M86 162 L206 172 L198 326 L80 318Z" fill="none" stroke="#ff6a2b" strokeWidth="3" strokeDasharray="9 6" />
    </g>
  );
  return (
    <svg viewBox="0 0 600 440" role="img" aria-labelledby="heroart-t" style={{ width: "100%", height: "auto", display: "block", borderRadius: 14 }}>
      <title id="heroart-t">Satellite view of the same plot at two dates: covered in bush, then cleared, sand-filled and fenced.</title>
      <rect width="600" height="440" fill="#0d1411" />
      <g transform="translate(0 0)">{panel(false)}</g>
      <g transform="translate(310 0)">{panel(true)}</g>
      <g fontFamily="Archivo, Arial, sans-serif" fontSize="15" fontWeight="700">
        <rect x="10" y="10" width="96" height="28" rx="6" fill="#0d1411" opacity=".85" />
        <text x="20" y="29" fill="#efe8dc">Before</text>
        <rect x="320" y="10" width="86" height="28" rx="6" fill="#0d1411" opacity=".85" />
        <text x="330" y="29" fill="#efe8dc">After</text>
        <rect x="320" y="356" width="270" height="34" rx="8" fill="#b3261e" />
        <text x="334" y="378" fill="#fff">Alert: cleared, sand-filled, fenced</text>
      </g>
      <text x="0" y="430" fontFamily="Libre Franklin, Arial, sans-serif" fontSize="13" fill="#a9a294">Dashed line: your boundary, drawn from the survey plan</text>
    </svg>
  );
}
