import { useEffect, useRef, useState } from 'react';

interface TypewriterProps {
  text: string;
}

export function Typewriter({ text }: TypewriterProps) {
  const chars = Array.from(text);
  const [count, setCount] = useState(0);
  const firstRunRef = useRef(true);

  useEffect(() => {
    setCount(0);
    const delay = firstRunRef.current ? 600 : 0;
    firstRunRef.current = false;

    let index = 0;
    let timerId: number;

    const tick = () => {
      index += 1;
      setCount(index);
      if (index < chars.length) {
        timerId = window.setTimeout(tick, 40);
      }
    };

    timerId = window.setTimeout(tick, delay);
    return () => window.clearTimeout(timerId);
  }, [text]);

  const typed = chars.slice(0, count).join('');
  const rest = chars.slice(count).join('');

  return (
    <span className="typewriter" aria-label={text}>
      <span className="typed" aria-hidden="true">{typed}</span>
      <span className="caret" aria-hidden="true" />
      <span className="ghost" aria-hidden="true">{rest}</span>
    </span>
  );
}
