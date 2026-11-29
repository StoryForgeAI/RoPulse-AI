/** Decorative ambient background shared by every route. */
export function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <span className="ambientGlow ambientGlowBlue" />
      <span className="ambientGlow ambientGlowCyan" />
      <span className="ambientGlow ambientGlowEmerald" />
      <span className="ambientGrid" />
    </div>
  );
}
