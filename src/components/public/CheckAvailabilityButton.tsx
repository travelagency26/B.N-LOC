import type { ButtonHTMLAttributes } from 'react';
import './CheckAvailabilityButton.scss';

export interface CheckAvailabilityButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label?: string;
}

export function CheckAvailabilityButton({
  label = 'Check Availability',
  className = '',
  type = 'submit',
  ...rest
}: CheckAvailabilityButtonProps) {
  const isCompact = label.length > 20;

  return (
    <button
      type={type}
      className={`btn-cta ${isCompact ? 'btn-cta--compact' : ''} ${className}`.trim()}
      {...rest}
    >
      <span data-name="hover">{label}</span>
      <span className="block" aria-hidden="true">
        <span />
      </span>
    </button>
  );
}
