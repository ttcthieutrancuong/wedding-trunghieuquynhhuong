import { useLayoutEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import invitation from './data/invitation.json';

type Side = 'groom' | 'bride';

/** Tham số route `/:side` -> thiệp. `/nha-trai` và `/nha-gai` là link chính, còn lại là alias. */
const sideByParam: Record<string, Side> = {
  'nha-trai': 'groom',
  chure: 'groom',
  groom: 'groom',
  'nha-gai': 'bride',
  codau: 'bride',
  bride: 'bride',
};

function SideChooser() {
  const choices: { side: Side; path: string; title: string; note: string }[] = [
    { side: 'groom', path: '/nha-trai', title: 'Thiệp nhà trai', note: `${invitation.events.groomFamily.time} · ${invitation.events.groomFamily.date}` },
    { side: 'bride', path: '/nha-gai', title: 'Thiệp nhà gái', note: `${invitation.events.brideFamily.time} · ${invitation.events.brideFamily.date}` },
  ];
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-[#f8f7f4] px-6 py-10 text-center text-[#52613e]">
      <div>
        <p className="mb-2 text-xs uppercase tracking-[0.3em] text-[#77805f]">Thiệp cưới</p>
        <h1 className="text-3xl leading-snug">
          {invitation.shortBride} <span className="text-[#9aa57c]">&amp;</span> {invitation.shortGroom}
        </h1>
      </div>
      <div className="flex w-full max-w-xs flex-col gap-3">
        {choices.map(choice => (
          <Link
            key={choice.side}
            to={choice.path}
            className="rounded-2xl border border-[#c9cfb2] bg-white/70 px-5 py-4 shadow-sm transition active:scale-[0.98]"
          >
            <span className="block text-lg">{choice.title}</span>
            <span className="block text-sm text-[#77805f]">{choice.note}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}

function Invitation() {
  const { side: param = '' } = useParams();
  const side = sideByParam[param];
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

  useLayoutEffect(() => {
    if (!side) return;
    document.title = side === 'groom'
      ? `${invitation.shortGroom} & ${invitation.shortBride} Wedding Day`
      : `${invitation.shortBride} & ${invitation.shortGroom} Wedding Day`;
  }, [side]);

  if (!side) return <Navigate to="/" replace />;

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
        src={`/invitation-${side}.html`}
        title={`Thiệp cưới ${invitation.bride} và ${invitation.groom}`}
        allow="autoplay; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SideChooser />} />
      <Route path="/:side" element={<Invitation />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
