import { useLayoutEffect, useState } from 'react';
import invitation from './data/invitation.json';

export default function App() {
  const [viewport, setViewport] = useState(() => {
    const scale = Math.min(window.innerWidth / 420, 1);
    return { scale, height: window.innerHeight / scale };
  });

  useLayoutEffect(() => {
    let frame = 0;
    const updateViewport = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const scale = Math.min(window.innerWidth / 420, 1);
        setViewport({ scale, height: window.innerHeight / scale });
      });
    };

    window.addEventListener('resize', updateViewport);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  return (
    <main className="relative h-dvh w-full min-w-0 overflow-hidden bg-[#f8f7f4]">
      <iframe
        className="absolute top-0 block border-0 bg-[#f8f7f4]"
        style={{
          left: '50%',
          width: 420,
          height: viewport.height,
          transform: `translateX(-50%) scale(${viewport.scale})`,
          transformOrigin: 'top center',
        }}
        src="/invitation.html"
        title={`Thiệp cưới ${invitation.bride} và ${invitation.groom}`}
        allow="autoplay; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </main>
  );
}
