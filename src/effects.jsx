export function GlassSurface({ children, className, width, height, borderRadius }) {
  return <div className={`glass-surface glass-surface--native ${className}`} style={{ width, height, borderRadius }}>
    <div className="glass-surface__content">{children}</div>
  </div>;
}

export function Scalar({ value }) {
  return <strong className={`scalar${value.length > 9 ? " long" : ""}`}>{value}</strong>;
}
