import type { CSSProperties, ReactNode } from 'react';

export function renderBrandGold(
  text: string,
  brand = 'BN.LOC',
  className = 'text-[#B9932C] font-bold',
  baseClassName?: string,
  baseStyle?: CSSProperties
): ReactNode {
  if (!text) return text;
  const token = brand.trim() || 'BN.LOC';
  const pattern = token === 'BN.LOC' ? /(BN\.LOC)/g : new RegExp(`(${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|BN\\.LOC)`, 'g');
  const parts = text.split(pattern);
  if (parts.length === 1) {
    return baseClassName || baseStyle ? (
      <span className={baseClassName} style={baseStyle}>
        {text}
      </span>
    ) : (
      text
    );
  }
  return (
    <>
      {parts.map((part, idx) =>
        part === token || part === 'BN.LOC' ? (
          <span key={idx} dir="ltr" className={`inline-block ${className}`}>
            {part}
          </span>
        ) : (
          <span key={idx} className={baseClassName} style={baseStyle}>
            {part}
          </span>
        )
      )}
    </>
  );
}
